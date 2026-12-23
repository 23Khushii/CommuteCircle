import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { once } from 'node:events'
import { makeApp } from '../server/app.js'
import { Member, Ride } from '../server/db.js'
import { discover, localISO } from '../shared/trips.js'
import { seed } from '../server/demo.js'

test('HTTP and MongoDB workflows', { skip: !process.env.TEST_MONGODB_URI }, async (t) => {
  const dbName = 'test_cc_' + randomUUID().replaceAll('-', '')
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName })
  t.after(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  await Promise.all([Member.init(), Ride.init()])
  const start = Date.now()
  await seed(start)
  const secret = randomUUID()
  const serve = async (opts) => {
    const server = makeApp({ secret, ...opts }).listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    return async (path, body, cookie = '') => {
      const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'X-Commute': '1', 'Content-Type': 'application/json', cookie },
        body: JSON.stringify(body),
      })
      return {
        status: res.status,
        body: await res.json(),
        cookie: res.headers.get('set-cookie')?.split(';')[0],
      }
    }
  }
  const req = await serve({ demo: true })
  const sign = async (name) =>
    (
      await req('demo', {
        email: name + '@' + (['sam', 'nisha'].includes(name) ? 'campus' : 'studio') + '.test',
      })
    ).cookie
  const [host, a, b, c] = await Promise.all(['isha', 'anaya', 'kabir', 'sam'].map(sign))
  const trip = {
    type: 'Carpool',
    from: 'Baner',
    to: 'Kharadi',
    seats: 1,
    women: false,
    meeting: 'Gate 3',
    fare: 20001,
    departure: new Date(Date.now() + 7200000).toISOString(),
  }
  const create = async (over = {}) => (await req('trips', { ...trip, ...over }, host)).body
  const act = (r, who, action, target) => req('trips/' + r.id, { action, target }, who)
  const list = async (who) => (await req('trips', undefined, who)).body.rides
  await t.test('selectable demo hosts, hourly Anaya coverage and scoped results', async () => {
    const { demoMembers } = (await req('config')).body
    assert.equal(demoMembers.filter((m) => !m.additional).length, 8)
    const studio = await list(a)
    const college = await list(c)
    const unrestricted = await list(b)
    assert.ok(college.length && studio.some((r) => r.women))
    assert.ok(unrestricted.every((r) => !r.women))
    assert.ok(college.every((r) => !studio.some((s) => s.id === r.id)))
    for (const m of demoMembers) {
      const login = await req('demo', { email: m.email })
      assert.ok(login.cookie)
      if (m.additional) assert.ok((await list(login.cookie)).some((r) => r.owner))
    }
    for (let offset = 1; offset <= 3; offset++) {
      const day = localISO(start + offset * 86400000).slice(0, 10)
      const daily = studio.filter((r) => localISO(r.departure).startsWith(day))
      for (let hour = 6; hour <= 23; hour++) {
        const time = String(hour).padStart(2, '0') + ':00'
        assert.ok(discover(daily, { day, time, flexibility: 0 }, start).results.length, day + time)
      }
      assert.ok(daily.some((r) => r.name === 'Isha Patil' && r.fare === 32000 &&
        r.seats === 3 && localISO(r.departure).endsWith('08:30')))
    }
  })
  await t.test('reseed preserves bookings, closures, history and user rides across rollover', async () => {
    const day = localISO(start + 86400000).slice(0, 10)
    const get = (time) => Ride.findOne({ seed: day + '-' + time })
    const booked = await get('08:30')
    for (const who of [a, b]) assert.equal((await act(booked, who, 'request')).status, 200)
    const first = (await get('08:30')).requests[0]
    assert.equal((await act(booked, host, 'accept', first.member)).status, 200)
    assert.equal((await act(await get('18:30'), host, 'cancel')).status, 200)
    // Recreate the previous timetable's Isha-hosted slot in the isolated test database.
    const legacy = await get('10:00')
    legacy.host = booked.host
    legacy.name = booked.name
    await legacy.save()
    const neha = await sign('neha')
    for (const who of [a, await sign('mira'), neha])
      assert.equal((await act(legacy, who, 'request')).status, 200)
    const [accepted, declined, withdrawn] = (await get('10:00')).requests
    assert.equal((await act(legacy, host, 'accept', accepted.member)).status, 200)
    assert.equal((await act(legacy, host, 'decline', declined.member)).status, 200)
    assert.equal((await act(legacy, neha, 'withdraw')).status, 200)

    const history = await get('07:00')
    history.departure = new Date(start - 60000)
    history.state = 'completed'
    await history.save()
    await create()
    const snapshot = () => Ride.find().sort({ _id: 1 }).lean()
    const before = await snapshot()
    await seed(start)
    assert.deepEqual(await snapshot(), before)
    await seed(start + 86400000)
    await seed(start + 86400000)
    assert.equal(await Ride.countDocuments({ seed: legacy.seed }), 1)
    const retained = await get('10:00')
    assert.equal(retained.host, booked.host)
    assert.equal(retained.name, 'Isha Patil')
    assert.deepEqual(
      retained.requests.map((q) => [q.member, q.state]),
      [[accepted.member, 'accepted'], [declined.member, 'declined'], [withdrawn.member, 'withdrawn']],
    )
    assert.equal(await Ride.countDocuments(), before.length + 30)
    assert.deepEqual(await Ride.find({ _id: { $in: before.map((r) => r._id) } }).sort({ _id: 1 }).lean(), before)
  })
  await t.test('session and tenant rules', async () => {
    assert.equal((await req('trips')).status, 401)
    assert.equal((await req('trips', undefined, a + 'x')).status, 401)
    const r = await create()
    assert.equal((await act(r, c, 'request')).status, 404)
    assert.ok(!(await list(c)).some((x) => x.id === r.id))
    assert.equal((await act(r, a, 'cancel')).status, 403)
  })
  await t.test('women-only rules enforced on server', async () => {
    const r = await create({ women: true })
    assert.equal((await act(r, b, 'request')).status, 404)
    assert.equal((await req('trips', { ...trip, women: true }, b)).status, 403)
    assert.equal((await act(r, a, 'request')).status, 200)
  })
  await t.test('invalid departures return 400 without inserting a ride', async () => {
    const before = await Ride.countDocuments()
    for (const departure of [null, 1, [trip.departure], {}, { toString: null },
      trip.departure.replace('T', ' '), trip.departure.slice(0, -1)]) {
      const response = await req('trips', { ...trip, departure }, host)
      assert.equal(response.status, 400)
    }
    assert.equal(await Ride.countDocuments(), before)
  })
  await t.test('meeting point private until approval, withdrawal restores capacity', async () => {
    const r = await create()
    assert.equal((await act(r, host, 'request')).status, 400)
    assert.equal((await act(r, a, 'request')).body.meeting, undefined)
    assert.equal((await act(r, a, 'request')).status, 409)
    const member = (await list(host)).find((x) => x.id === r.id).requests[0].member
    assert.equal((await act(r, b, 'accept', member)).status, 403)
    assert.equal((await act(r, host, 'accept', member)).body.share, 10001)
    const mine = (await list(a)).find((x) => x.id === r.id)
    assert.equal(mine.meeting, 'Gate 3')
    assert.equal(mine.share, 10000)
    assert.equal(mine.previewShare, null)
    assert.deepEqual(mine.requests, [])
    assert.equal((await act(r, a, 'withdraw')).body.joined, 0)
    assert.equal((await act(r, b, 'request')).status, 200)
  })
  await t.test('departure preserves meeting access until completion and expires pending views', async () => {
    const r = await create()
    for (const who of [a, b]) await act(r, who, 'request')
    const view = async who => (await list(who)).find(x => x.id === r.id)
    await act(r, host, 'accept', (await view(host)).requests[0].member)
    await Ride.updateOne({ _id: r.id }, { departure: new Date(Date.now() - 1000) })
    assert.equal((await view(a)).meeting, 'Gate 3')
    assert.equal((await view(b)).mine, 'expired')
    assert.equal((await view(host)).requests[1].state, 'expired')
    assert.equal((await Ride.findById(r.id)).requests[1].state, 'pending')
    assert.equal((await act(r, b, 'withdraw')).status, 409)
    const closed = await act(r, host, 'complete')
    assert.equal(closed.status, 200)
    assert.equal(closed.body.meeting, undefined)
    assert.equal((await view(a)).meeting, undefined)
  })
  await t.test('two concurrent approvals cannot take one remaining seat', async () => {
    const r = await create()
    for (const who of [a, b]) await act(r, who, 'request')
    const members = (await list(host)).find((x) => x.id === r.id).requests
    const results = await Promise.all(members.map((q) => act(r, host, 'accept', q.member)))
    assert.deepEqual(results.map((x) => x.status).sort(), [200, 409])
    assert.equal((await list(host)).find((x) => x.id === r.id).joined, 1)
  })
  await t.test('decline, cancellation, premature completion', async () => {
    const r = await create({ type: 'Shared cab' })
    await act(r, a, 'request')
    const member = (await list(host)).find((x) => x.id === r.id).requests[0].member
    assert.equal((await act(r, host, 'decline', member)).body.requests[0].state, 'declined')
    assert.equal((await act(r, host, 'complete')).status, 409)
    assert.equal((await act(r, host, 'cancel')).status, 200)
    assert.equal((await act(r, b, 'request')).status, 409)
  })
  // Fresh app per scenario isolates the real rate limiters and mock inbox.
  async function auth(id) {
    const email = id + '@example.org'
    const inbox = new Map()
    const mail = await serve({
      domains: ['example.org'],
      sendCode: async (to, code) => inbox.set(to, code),
    })
    const request = () => mail('code', { email })
    const verify = () => mail('verify', { email, code: inbox.get(email) })
    const profile = (profileToken, name, extra = {}) =>
      mail('profile', { profileToken, name, woman: false, ...extra })
    return { email, mail, request, verify, profile }
  }
  await t.test('uniform code response and existing member sign-in', async () => {
    const { email, mail, request, verify } = await auth('existing')
    assert.deepEqual((await mail('config')).body.demoMembers, [])
    await Member.create({ email, name: 'Sam', community: 'example.org', woman: true })
    assert.equal((await mail('demo', { email })).status, 401)
    assert.equal((await mail('code', { email: 'a@bad.example.org' })).status, 400)
    const existing = await request()
    assert.deepEqual(existing, await mail('code', { email: 'new@example.org' }))
    assert.deepEqual(existing, { status: 200, body: { ok: true }, cookie: undefined })
    const login = await verify()
    assert.ok(login.cookie)
    assert.deepEqual((await mail('trips', undefined, login.cookie)).body.me,
      { name: 'Sam', community: 'example.org', woman: true })
    assert.equal((await verify()).status, 401)
  })
  await t.test('invalid profile can be corrected without another OTP', async () => {
    const { email, mail, request, verify, profile } = await auth('correction')
    await request()
    const result = await verify()
    const token = result.body.profileToken
    assert.equal(result.body.profileRequired, true)
    assert.ok(token)
    assert.equal(result.cookie, undefined)
    assert.equal((await mail('trips')).status, 401)
    assert.equal((await verify()).status, 401)
    const invalid = ['--', '...', "''", '   ', '\u0301\u0301', '123', 'Alex12', 42, ['Sam'], 'A', 'A'.repeat(41)]
    for (const name of invalid) assert.equal((await profile(token, name)).status, 400)
    assert.equal((await profile(token, 'Sam', { woman: 'true' })).status, 400)
    assert.equal(await Member.exists({ email }), null)
    const login = await profile(token, '  Jose\u0301   Garci\u0301a ', {
      email: 'other@example.org', community: 'other', woman: true,
    })
    assert.ok(login.cookie)
    assert.deepEqual((await mail('trips', undefined, login.cookie)).body.me,
      { name: 'Jos\u00e9 Garc\u00eda', community: 'example.org', woman: true })
    assert.ok(await Member.exists({ email }))
    assert.equal((await profile(token, 'Sam')).status, 401)
  })
  await t.test('international names and length boundaries', async () => {
    const names = ['李明', 'खुशी साहू', 'محمد علي', "O'Connor", 'O’Connor', 'Anne-Marie', 'A'.repeat(40)]
    for (const [i, name] of names.entries()) {
      const { request, verify, profile } = await auth('name' + i)
      await request()
      assert.ok((await profile((await verify()).body.profileToken, name)).cookie)
    }
  })
  await t.test('concurrent verification and profile completion each succeed once', async () => {
    const { email, request, verify, profile } = await auth('race')
    await request()
    const race = async (submit) => {
      const results = await Promise.all([submit(), submit()])
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 401])
      return results.find((r) => r.status === 200)
    }
    const token = (await race(verify)).body.profileToken
    assert.ok((await race(() => profile(token, 'Sam'))).cookie)
    assert.equal(await Member.countDocuments({ email }), 1)
  })
  await t.test('resend cooldown, five attempts and ten-minute expiry', async (ctx) => {
    const { email, mail, request, verify } = await auth('limits')
    let now = Date.now()
    ctx.mock.method(Date, 'now', () => now)
    await request()
    assert.equal((await request()).status, 429)
    for (let i = 0; i < 5; i++)
      assert.equal((await mail('verify', { email, code: 'invalid' })).status, 401)
    assert.equal((await verify()).status, 401)
    now += 61000
    assert.equal((await request()).status, 200)
    now += 600000
    assert.equal((await verify()).status, 401)
  })
  await t.test('fresh five-minute profile lifetime and replacement invalidation', async (ctx) => {
    const { request, verify, profile } = await auth('lifetime')
    let now = Date.now()
    ctx.mock.method(Date, 'now', () => now)
    await request()
    now += 599000
    const first = (await verify()).body.profileToken
    now += 299999
    assert.equal((await profile(first, '--')).status, 400)
    now++
    assert.equal((await profile(first, 'Sam')).status, 401)
    await request()
    const second = (await verify()).body.profileToken
    assert.ok(second)
    now += 61000
    assert.equal((await request()).status, 200)
    assert.equal((await profile(second, 'Sam')).status, 401)
    assert.ok((await profile((await verify()).body.profileToken, 'Sam')).cookie)
  })
})
