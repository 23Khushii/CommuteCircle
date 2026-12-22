import test from 'node:test'
import assert from 'node:assert/strict'
import { km, matches, split, localISO } from '../shared/trips.js'
import { validRide, change } from '../server/rides.js'

const ride = {
  from: 'Kothrud Depot',
  to: 'Hinjawadi Phase 1',
  departure: '2030-01-02T03:00:00Z',
  type: 'Carpool',
  women: false,
}
const f = { time: '08:30', day: '2030-01-02', radius: 3, from: 'Vanaz Metro' }
test('Haversine distances are symmetric and nearby stops are within 1 km', () => {
  const d = km(ride.from, f.from)
  assert.ok(d > 0.6 && d < 1)
  assert.equal(d, km(f.from, ride.from))
  assert.equal(km(f.from, f.from), 0)
})
test('IST crosses days and preserves a 60 minute boundary', () => {
  assert.equal(localISO('2030-01-01T20:00:00Z'), '2030-01-02T01:30')
  assert.equal(matches(ride, { ...f, time: '09:30' }).delta, 60)
  assert.equal(matches(ride, { ...f, time: '09:31' }), null)
})
test('filters enforce both endpoints, calendar date, women-only and vehicle type', () => {
  assert.ok(matches(ride, f))
  for (const patch of [
    { to: 'Katraj' },
    { radius: 0 },
    { day: '2030-01-03' },
    { women: true },
    { type: 'Shared cab' },
  ])
    assert.equal(matches(ride, { ...f, ...patch }), null)
})
test('exact stops rank ahead of nearby ones at the same time', () => {
  assert.ok(matches({ ...ride, from: f.from }, f).cost < matches(ride, f).cost)
})
test('no missing paise at any capacity', () => {
  assert.deepEqual(split(10000, 3), [3334, 3333, 3333])
  for (let i = 1; i <= 6; i++)
    for (let n = 101; n < 1000; n++) {
      const a = split(n, i)
      assert.equal(
        a.reduce((s, v) => s + v, 0),
        n,
      )
      assert.ok(Math.max(...a) - Math.min(...a) <= 1)
    }
})
test('reject bad trips, seat counts, fare and past dates', () => {
  const r = {
    ...ride,
    seats: 2,
    fare: 30100,
    meeting: 'Metro',
    departure: new Date(Date.now() + 3600000).toISOString(),
  }
  for (const patch of [
    { to: r.from },
    { from: 'X' },
    { seats: 0 },
    { seats: 1.5 },
    { fare: -1 },
    { departure: '2000-01-01' },
    { women: true },
  ])
    assert.throws(() => validRide({ ...r, ...patch }, { woman: false }))
})
test('departure closes requests, completion closes all further actions', () => {
  const r = { host: 'x', state: 'open', departure: new Date(0), requests: [{ state: 'pending' }] }
  assert.throws(() => change(r, { id: 'y' }, 'request'))
  change(r, { id: 'x' }, 'complete')
  assert.equal(r.requests[0].state, 'expired')
  assert.throws(() => change(r, { id: 'x' }, 'cancel'))
})
