import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { once } from 'node:events'
import { makeApp } from '../server/app.js'
import { Member, Ride } from '../server/db.js'
import { seed } from '../server/demo.js'

test('HTTP and MongoDB workflows', { skip: !process.env.TEST_MONGODB_URI }, async (t) => {
  const dbName = 'test_cc_' + randomUUID().replaceAll('-', '')
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName })
  t.after(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  await Promise.all([Member.init(), Ride.init()])
  await seed()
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
    assert.deepEqual(mine.requests, [])
    assert.equal((await act(r, a, 'withdraw')).body.joined, 0)
    assert.equal((await act(r, b, 'request')).status, 200)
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
  await t.test('approved email domains, one-time code, no demo access in email mode', async () => {
    let code
    const mail = await serve({
      domains: ['example.org'],
      sendCode: async (_, v) => {
        code = v
      },
    })
    const email = 'a@example.org'
    assert.equal((await mail('demo', { email })).status, 401)
    assert.equal((await mail('code', { email: 'a@bad.example.org' })).status, 400)
    assert.equal((await mail('code', { email })).status, 200)
    assert.equal((await mail('verify', { email, code: 'invalid' })).status, 401)
    const { cookie } = await mail('verify', { email, code, name: 'Sam' })
    assert.ok(cookie)
    assert.equal((await mail('trips', undefined, cookie)).body.me.community, 'example.org')
    assert.equal((await mail('verify', { email, code })).status, 401)
  })
})
