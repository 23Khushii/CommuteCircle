import express from 'express'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import jwt from 'jsonwebtoken'
import { randomBytes, randomInt } from 'node:crypto'
import { Member, Ride } from './db.js'
import { ensure, validRide, change, present } from './rides.js'
import { demoMembers } from './demo.js'

export function makeApp({ demo = false, secret, domains = [], sendCode }) {
  const app = express()
  const writes = rateLimit({
    windowMs: 60000,
    limit: 100,
    message: { error: 'Please wait before making more changes.' },
  })
  const codes = new Map()
  const cookie = { sameSite: 'strict', httpOnly: true, path: '/' }
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('X-Frame-Options', 'DENY')
    if (req.method === 'POST' && (!req.is('application/json') || req.get('X-Commute') !== '1'))
      return res.status(403).json({ error: 'Invalid request.' })
    next()
  })
  app.use(express.json({ limit: '8kb' }), cookieParser())
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.get('/api/config', (req, res) =>
    res.json({ hasSession: !!req.cookies.commute, demo, domains, demoMembers: demo ? demoMembers : [] }),
  )
  const limit = rateLimit({
    windowMs: 600000,
    limit: 40,
    message: { error: 'Too many attempts. Try again later.' },
  })
  const signIn = (res, m) => {
    const token = jwt.sign({ sub: m.id }, secret, { expiresIn: '8h', algorithm: 'HS256' })
    res.cookie('commute', token, { ...cookie, maxAge: 28800000 }).json({ ok: true })
  }
  if (demo) {
    app.post('/api/demo', async (req, res) => {
      const m = demoMembers.find((d) => d.email === req.body.email)
      ensure(m, 'Pick a demo member.')
      signIn(res, await Member.findOne({ email: m.email }))
    })
  } else {
    function address(value) {
      const email = String(value || '')
        .trim()
        .toLowerCase()
      ensure(
        /^[a-z0-9._+-]{1,64}@[a-z0-9.-]+$/.test(email) && domains.includes(email.split('@')[1]),
        'Use an approved college or workplace email.',
      )
      return email
    }
    const profiles = new Map()
    function displayName(value) {
      const name = typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/gu, ' ') : ''
      ensure(
        /\p{L}/u.test(name) && /^[\p{L}\p{M} .'’-]{2,40}$/u.test(name),
        'Enter a name of 2 to 40 characters with at least one letter.',
      )
      return name
    }
    app.post('/api/code', limit, async (req, res) => {
      const email = address(req.body.email)
      const now = Date.now()
      for (const [k, v] of codes) if (v.expires <= now) codes.delete(k)
      for (const [k, v] of profiles) if (v.expires <= now) profiles.delete(k)
      ensure(
        !codes.has(email) || now - codes.get(email).created > 60000,
        'Wait a minute before requesting another code.',
        429,
      )
      const code = String(randomInt(100000, 1000000))
      const entry = { created: now, expires: now + 600000, left: 5 }
      codes.set(email, entry)
      try {
        await sendCode(email, code)
      } catch {
        if (codes.get(email) === entry) codes.delete(email)
        ensure(false, 'Email delivery failed. Check SMTP configuration.', 503)
      }
      if (codes.get(email) === entry) {
        for (const [key, profile] of profiles) if (profile.email === email) profiles.delete(key)
        entry.code = code
      }
      res.json({ ok: true })
    })
    app.post('/api/verify', limit, async (req, res) => {
      const email = address(req.body.email)
      const entry = codes.get(email)
      const now = Date.now()
      ensure(
        entry?.code && entry.expires > now && entry.left-- > 0 && entry.code === req.body.code,
        'Invalid or expired code.',
        401,
      )
      // Consume before yielding, retaining the timestamp for the resend cooldown.
      delete entry.code
      const member = await Member.findOne({ email })
      if (member) return signIn(res, member)
      ensure(codes.get(email) === entry, 'Request a new code.', 401)
      const profileToken = randomBytes(32).toString('hex')
      profiles.set(profileToken, { email, expires: now + 300000 })
      res.json({ profileRequired: true, profileToken })
    })
    app.post('/api/profile', limit, async (req, res) => {
      const { profileToken, woman = false } = req.body
      const profile = profiles.get(profileToken)
      ensure(profile && profile.expires > Date.now(), 'Start over and request a new code.', 401)
      const name = displayName(req.body.name)
      ensure(typeof woman === 'boolean', 'Invalid eligibility declaration.')
      // Input errors are retryable. Only one request can reach the database.
      profiles.delete(profileToken)
      const { email } = profile
      const member = await Member.create({ name, email, community: email.split('@')[1], woman })
      signIn(res, member)
    })
  }
  app.post('/api/logout', (req, res) => res.clearCookie('commute', cookie).json({ ok: true }))
  app.use('/api', async (req, res, next) => {
    let id
    try {
      id = jwt.verify(req.cookies.commute, secret, { algorithms: ['HS256'] }).sub
    } catch {
      ensure(false, 'Sign in to continue.', 401)
    }
    req.member = await Member.findById(id)
    ensure(req.member, 'Please sign in again.', 401)
    next()
  })
  const scope = (m) => ({ community: m.community, ...(!m.woman ? { women: false } : {}) })
  app.get('/api/trips', async (req, res) => {
    const m = req.member
    const now = Date.now()
    const rides = await Ride.find({
      ...scope(m),
      $or: [
        { host: m.id },
        { 'requests.member': m.id },
        { state: 'open', departure: { $gt: new Date(now) } },
      ],
    }).sort({ departure: 1 })
    res.json({
      me: { name: m.name, community: m.community, woman: m.woman },
      rides: rides.map((r) => present(r, m, now)),
    })
  })
  app.post('/api/trips', writes, async (req, res) => {
    const now = Date.now()
    const r = await Ride.create(validRide(req.body, req.member, now))
    res.status(201).json(present(r, req.member, now))
  })
  app.post('/api/trips/:id', writes, async (req, res) => {
    const m = req.member
    ensure(/^[0-9a-f]{24}$/.test(req.params.id), 'Unknown ride.', 404)
    const r = await Ride.findOne({ _id: req.params.id, ...scope(m) })
    ensure(r, 'Unknown ride.', 404)
    const now = Date.now()
    change(r, m, req.body.action, req.body.target, now)
    // Mongoose includes __v in the update predicate. Race losers must refresh.
    await r.save()
    res.json(present(r, m, now))
  })
  app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown endpoint.' }))
  app.use(express.static('client/dist'))
  app.use((err, req, res, next) => {
    if (err.name === 'VersionError' || err.code === 11000)
      return res.status(409).json({ error: 'Data changed. Refresh and try again.' })
    const status = err.http || err.status || 500
    res
      .status(status)
      .json({
        error: err.http
          ? err.message
          : status < 500
            ? 'Invalid request.'
            : 'Server error. Please retry.',
      })
  })
  return app
}
