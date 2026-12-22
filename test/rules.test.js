import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDemoSchedule, demoMembers } from '../server/demo.js'
import { discover, km, matches, split, localISO } from '../shared/trips.js'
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
test('every flexibility includes both boundaries and excludes the next minute', () => {
  for (const flexibility of [0, 15, 30, 60, 120]) {
    for (const sign of [-1, 1]) {
      for (const extra of [0, 1]) {
        const time = localISO(Date.parse(ride.departure) + sign * (flexibility + extra) * 60000).slice(11)
        assert.equal(!!matches(ride, { ...f, flexibility, time }), extra === 0)
      }
    }
  }
  assert.ok(matches(ride, { ...f, flexibility: 0, time: '' }))
})

test('only undated searches wrap across IST midnight', () => {
  const night = { ...ride, departure: '2030-01-03T00:10:00+05:30' }
  const filter = { time: '23:50', flexibility: 30 }
  assert.equal(matches(night, filter).delta, 20)
  for (const day of ['2030-01-02', '2030-01-03'])
    assert.equal(matches(night, { ...filter, day }), null)
})

test('route labels reflect only selected endpoints and preserve ranking weights', () => {
  assert.equal(matches(ride, {}).route, null)
  assert.equal(matches(ride, { to: ride.to }).route, 'Exact route match')
  assert.equal(matches(ride, { from: ride.from, to: ride.to }).route, 'Exact route match')
  const nearby = matches(ride, { ...f, to: ride.to, time: '08:45' })
  assert.equal(nearby.route, 'Nearby route match')
  assert.equal(nearby.cost, km(ride.from, f.from) + 1.5)
})

test('alternatives relax only time, prefer nearest then closest route, and disappear on match', () => {
  const base = { ...ride, state: 'open', seats: 2, joined: 0, women: true, type: 'Shared cab' }
  const filter = { ...f, time: '08:00', flexibility: 15, women: true, type: base.type, to: ride.to }
  const blocked = [
    { owner: true }, { mine: 'accepted' }, { mine: 'pending' }, { mine: 'declined' },
    { joined: 2 }, { state: 'cancelled' }, { state: 'completed' }, { type: 'Carpool' },
    { women: false }, { from: 'Katraj' }, { to: 'Baner' }, { departure: '2030-01-03T02:50:00Z' },
  ].map((patch) => ({ ...base, departure: '2030-01-02T02:50:00Z', ...patch }))
  const now = Date.parse('2030-01-02T02:00:00Z')
  assert.deepEqual(discover(blocked, filter, now), { results: [], alternative: null })
  assert.equal(discover([base], filter, Date.parse(base.departure)).alternative, null)
  const exact = { ...base, from: f.from, mine: 'withdrawn' }
  const later = { ...exact, departure: '2030-01-02T03:30:00Z' }
  const rides = [...blocked, base, later, exact]
  const { alternative } = discover(rides, filter, now)
  assert.equal(alternative.from, f.from)
  assert.equal(alternative.match.clock, '08:30')
  const updated = discover(rides, { ...filter, time: alternative.match.clock }, now)
  assert.equal(updated.alternative, null)
  assert.deepEqual(updated.results.map((r) => r.from), [exact.from, base.from])
})

test('demo starts strictly after now and covers three full IST dates across year end', () => {
  const now = Date.parse('2030-12-31T18:30:00+05:30')
  const slots = buildDemoSchedule(now)
  assert.deepEqual(buildDemoSchedule(now), slots)
  assert.equal(new Set(slots.map((r) => r.seed)).size, slots.length)
  assert.ok(slots.every((r) => r.departure > now))
  assert.ok(slots.some((r) => localISO(r.departure) === '2030-12-31T23:00'))
  assert.equal(buildDemoSchedule(now + 5 * 3600000).length, 90)
  for (const day of ['2031-01-01', '2031-01-02', '2031-01-03']) {
    const daily = slots.filter((r) => localISO(r.departure).startsWith(day))
    assert.equal(daily.length, 30)
    const hours = daily.map((r) => Number(localISO(r.departure).slice(11, 13)))
    assert.ok(hours.filter((h) => h >= 8 && h <= 10).length > 3)
    assert.ok(hours.filter((h) => h >= 18 && h <= 21).length > 4)
    for (const r of daily) {
      const host = demoMembers.find((m) => m.email === r.email)
      assert.ok(host && (!r.women || host.woman))
      const trips = daily.filter((q) => q.email === r.email)
      assert.equal(trips.length, 2)
      assert.ok(trips.some((q) => q.from === r.to && q.to === r.from &&
        Math.abs(q.departure - r.departure) >= 4 * 3600000))
    }
  }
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
