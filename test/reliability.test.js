import test from 'node:test'
import assert from 'node:assert/strict'
import { session, request } from '../client/reliability.js'

const config = { hasSession: true }
const data = { me: {}, rides: [] }
const fail = (status) => Object.assign(new Error('failed'), { status })
function fixture(...responses) {
  const state = {}, calls = [], timers = new Map(), events = new EventTarget()
  const app = session((patch) => Object.assign(state, typeof patch === 'function' ? patch(state) : patch), {
    events,
    api: async (path) => {
      calls.push(path)
      const result = await responses.shift()
      if (result instanceof Error) throw result
      return result
    },
    schedule(fn, delay) { timers.set(fn, delay); return fn },
    cancel: (fn) => timers.delete(fn),
  })
  return { app, state, calls, timers, events }
}

test('retry only missing reads and clear persistent error after recovery', async () => {
  const { app, state, calls } = fixture(fail(), config, fail(), data)
  await app.start()
  assert.ok(state.error)
  await app.load()
  assert.ok(state.error)
  await app.load()
  assert.deepEqual(calls, ['/config', '/config', '/trips', '/trips'])
  assert.equal(state.data, data)
  assert.equal(state.error, '')
})

test('no cookie, local verification failure, login read retry and protected expiry', async () => {
  const { app, state, calls, timers } = fixture({ hasSession: false }, fail(401), { ok: true }, fail(), data, fail(401))
  await app.start()
  await app.run('/verify', {})
  assert.deepEqual(calls, ['/config', '/verify'])
  assert.equal(state.data, null)
  await app.run('/demo', {})
  assert.equal(state.data, undefined)
  assert.ok(state.error)
  await app.load()
  assert.equal(state.data, data)
  await app.load()
  assert.equal(state.data, null)
  assert.equal(timers.size, 0)
})

test('poll backs off, shares reconnect and manual refresh and cleans up', async () => {
  const { app, calls, timers, events } = fixture(config, data, fail(), fail(), data)
  await app.start()
  for (const delay of [20000, 40000]) {
    assert.deepEqual([...timers.values()], [delay])
    await [...timers.keys()][0]()
  }
  assert.deepEqual([...timers.values()], [80000])
  events.dispatchEvent(new Event('online'))
  await app.load()
  assert.equal(calls.length, 5)
  assert.deepEqual([...timers.values()], [20000])
  app.stop()
  events.dispatchEvent(new Event('online'))
  assert.equal(calls.length, 5)
  assert.equal(timers.size, 0)
})

test('late read cannot restore logged out session', async () => {
  let resolve
  const pending = new Promise((r) => { resolve = r })
  const { app, state, timers } = fixture(config, data, pending, { ok: true })
  await app.start()
  const read = app.load()
  await app.run('/logout', {})
  resolve(data)
  await read
  assert.equal(state.data, null)
  assert.equal(timers.size, 0)
})

test('invalid JSON preserves HTTP failure and request deadline aborts fetch', async () => {
  const call = (fetcher) => request('/trips', undefined, new AbortController(), fetcher, 5)
  await assert.rejects(call(async () => new Response('bad', { status: 401 })), { status: 401 })
  await assert.rejects(call(async () => new Response('bad')))
  await assert.rejects(call((_, { signal }) => new Promise((_, reject) =>
    signal.addEventListener('abort', () => reject(signal.reason)))), { name: 'TimeoutError' })
})

const ride = { id: '1', from: 'Baner', to: 'Aundh', name: 'Host', departure: '2026-12-24T11:00:00Z', state: 'open', type: 'Car', fare: 100, seats: 2, owner: true, requests: [] }
test('acknowledgement replaces private fields, blocks duplicates and retries GET only', async () => {
  const before = { ...data, rides: [{ ...ride, meeting: 'private' }] }
  const { app, state, calls } = fixture(config, before, ride, fail(), data)
  await app.start()
  await Promise.all([app.run('/trips/1', {}), app.run('/trips/1', {})])
  assert.deepEqual(state.data.rides, [ride])
  assert.match(state.error, /Ride updated/)
  await app.run('/trips/1', {})
  await app.load()
  assert.equal(state.blocked, false)
  assert.deepEqual(calls, ['/config', '/trips', '/trips/1', '/trips', '/trips'])
})

test('unknown saves require fresh data and review before another submission', async () => {
  for (const outcome of [fail(), fail(503), { id: '1' }]) {
    const { app, state, calls } = fixture(config, data, outcome, fail(), data, ride, fail())
    await app.start()
    await app.run('/trips', {})
    app.review()
    assert.ok(state.blocked)
    await app.load()
    await app.run('/trips', {})
    assert.equal(calls.length, 5)
    app.review()
    await app.run('/trips', {})
    assert.deepEqual(state.data.rides, [ride])
    assert.match(state.error, /published/)
  }
})

test('conflict refreshes once, validation does not, old 401 cannot win after write', async () => {
  let resolve
  const pending = new Promise((r) => { resolve = r })
  const { app, calls, state } = fixture(config, data, pending, fail(400), fail(409), data)
  await app.start()
  const old = app.load()
  await app.run('/trips', {})
  resolve(fail(401))
  await old
  await app.run('/trips', {})
  assert.equal(state.data, data)
  assert.deepEqual(calls, ['/config', '/trips', '/trips', '/trips', '/trips', '/trips'])
  assert.equal(state.msg, 'failed')
})

test('uncertain withdrawal, cancellation and completion erase only the affected meeting until fresh data', async () => {
  for (const action of ['withdraw', 'cancel', 'complete']) {
    const affected = { ...ride, owner: action !== 'withdraw', meeting: 'private' }
    const other = { ...ride, id: '2', meeting: 'other' }
    const before = { ...data, rides: [affected, other] }
    let finishOld, finishRefresh
    const old = new Promise(resolve => { finishOld = resolve })
    const refresh = new Promise(resolve => { finishRefresh = resolve })
    const fresh = { ...data, rides: [{ ...affected, meeting: 'authorized again' }, other] }
    const { app, calls, state } = fixture(config, before, old, fail(), refresh, fresh)
    await app.start()
    const stale = app.load()
    const saving = app.run('/trips/1', { action })
    finishOld(before)
    await stale
    assert.equal(calls.length, 5)
    assert.ok(state.uncertain && state.blocked)
    assert.equal('meeting' in state.data.rides[0], false)
    assert.equal(state.data.rides[1], other)
    finishRefresh(fail())
    await saving
    assert.match(state.error, /Refresh failed/)
    assert.equal('meeting' in state.data.rides.find(r => r.id === '1'), false)
    await app.load()
    assert.equal(state.data.rides[0].meeting, 'authorized again')
    assert.ok(state.canReview && state.blocked)
    assert.deepEqual(calls, ['/config', '/trips', '/trips', '/trips/1', '/trips', '/trips'])
  }
})

test('passenger acknowledgements require a requests array and never replay the write', async () => {
  for (const requests of [undefined, null, {}]) {
    const passenger = { ...ride, owner: false, mine: 'accepted', meeting: 'private' }
    const invalid = { ...passenger, mine: 'withdrawn', requests }
    const before = { ...data, rides: [passenger] }
    const { app, calls, state } = fixture(config, before, invalid, fail(), data)
    await app.start()
    await app.run('/trips/1', { action: 'withdraw' })
    assert.ok(state.uncertain && state.blocked)
    assert.deepEqual(state.data.rides, [{ ...ride, owner: false, mine: 'accepted' }])
    await app.load()
    assert.equal(state.data, data)
    assert.deepEqual(calls, ['/config', '/trips', '/trips/1', '/trips', '/trips'])
  }
})
