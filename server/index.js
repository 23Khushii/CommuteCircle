import 'dotenv/config'
import mongoose from 'mongoose'
import { randomBytes } from 'node:crypto'
import nodemailer from 'nodemailer'
import { makeApp } from './app.js'
import { seed } from './demo.js'
import { Member, Ride } from './db.js'

const demo = process.argv.includes('--demo')
const env = process.env
const port = Number(env.PORT || 5100)
const domains = (env.COMMUNITY_DOMAINS || '')
  .toLowerCase()
  .split(',')
  .map((x) => x.trim())
  .filter(Boolean)
const secret = demo ? randomBytes(32).toString('hex') : env.JWT_SECRET
if (!demo && (!domains.length || !env.SMTP_URL || !env.MAIL_FROM || !secret || secret.length < 32)) {
  console.error('Configure .env for email sign-in or use npm run demo for the separate local demo.')
  process.exit(1)
}
const smtp = demo ? null : nodemailer.createTransport(env.SMTP_URL)
const sendCode = (to, code) =>
  smtp.sendMail({
    from: env.MAIL_FROM,
    to,
    subject: 'CommuteCircle sign-in code',
    text: 'Your sign-in code is ' + code + '. It expires in 10 minutes. Do not share it.',
  })
try {
  const uri = demo
    ? 'mongodb://127.0.0.1:27019/commutecircle_demo'
    : env.MONGODB_URI || 'mongodb://127.0.0.1:27019/commutecircle'
  if (!demo && /\/commutecircle_demo(?:\?|$)/.test(uri)) throw Error('Reserved database')
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000, autoIndex: true })
  await Promise.all([Member.init(), Ride.init()])
  if (demo) await seed()
  const app = makeApp({ demo, secret, domains, sendCode })
  app
    .listen(port, '127.0.0.1', () =>
      console.log('CommuteCircle ' + (demo ? '(local demo)' : '') + ' http://127.0.0.1:' + port),
    )
    .on('error', () => {
      console.error('Port unavailable. Check PORT.')
      process.exit(1)
    })
} catch (e) {
  console.error('Startup failed (' + e.name + '). Check MongoDB and configuration.')
  process.exit(1)
}
