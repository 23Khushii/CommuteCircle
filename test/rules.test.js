import test from 'node:test'
import assert from 'node:assert/strict'
import { buildDemoSchedule, demoMembers } from '../server/demo.js'
import { discover, km, matches, split, localISO } from '../shared/trips.js'
import { validRide, change, present } from '../server/rides.js'
import { canRequest, pendingCount, estimatedSavings } from '../shared/trips.js'

test('savings count only completed participation across mixed history, in paise', () => {
  function view(state, role, fare = 101) {
    const owner = role === 'host'
    return present({
      host: owner ? 'me' : 'other', state, fare, seats: 2, departure: new Date(2000),
      requests: [{ member: owner ? 'other' : 'me', state: owner ? 'accepted' : role }],
    }, { id: 'me' }, 1000)
  }
  const history = [
    view('completed', 'host'), // 50 paise saved
    view('completed', 'accepted', 203), // 102 paise saved
    view('cancelled', 'host'),
    view('cancelled', 'accepted'),
    view('completed', 'withdrawn'),
    view('completed', 'declined'),
    view('completed', 'expired'),
    view('open', 'pending'),
    view('open', 'host'),
    view('open', 'accepted'),
  ]
  assert.equal(estimatedSavings(history), 152)
})

test('departure expires pending views without changing stored requests', () => {
  const r = { host: 'h', state: 'open', departure: new Date(1001), meeting: 'Gate',
    seats: 2, fare: 101, requests: ['accepted', 'pending', 'withdrawn', 'declined']
      .map(state => ({ member: state, state })) }
  for (const now of [1000, 1001, 1002]) {
    const view = id => present(r, { id }, now)
    const early = now < 1001
    assert.equal(pendingCount(view('h'), now), Number(early))
    assert.equal(view('pending').mine, early ? 'pending' : 'expired')
    assert.equal(view('h').requests[1].state, view('pending').mine)
    assert.equal(canRequest(view('new'), now), early)
    assert.equal(canRequest(view('withdrawn'), now), early)
    for (const id of ['h', 'accepted', 'pending', 'declined']) assert.equal(canRequest(view(id), now), false)
    for (const id of ['h', 'accepted']) assert.equal(view(id).meeting, 'Gate')
    for (const id of ['pending', 'withdrawn', 'declined', 'new']) assert.equal(view(id).meeting, undefined)
  }
  assert.equal(r.requests[1].state, 'pending')
  for (const state of ['cancelled', 'completed']) {
    for (const id of ['h', 'accepted', 'pending', 'withdrawn', 'declined', 'new']) {
      const v = present({ ...r, state }, { id }, 1000)
      assert.equal(v.meeting, undefined)
      assert.equal(canRequest(v, 1000), false)
      if (id === 'pending') assert.equal(v.mine, 'expired')
    }
  }
})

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

test('returning rider keeps the original remainder position', () => {
  const r = { host: 'h', departure: new Date(2000), state: 'open', seats: 2, fare: 101,
    requests: [{ member: 'a', state: 'withdrawn' }, { member: 'b', state: 'accepted' }] }
  const view = id => present(r, { id }, 1000)
  assert.equal(view('a').previewShare, 34)
  assert.equal(view('new').previewShare, 33)
  change(r, { id: 'a' }, 'request', undefined, 1000)
  assert.equal(view('a').previewShare, 34)
  change(r, { id: 'h' }, 'accept', 'a', 1000)
  assert.equal(view('new').previewShare, null)
  change(r, { id: 'h' }, 'complete', undefined, 2000)
  assert.deepEqual(['h', 'a', 'b'].map(id => view(id).share), [34, 34, 33])
  assert.equal(view('new').share, null)
  assert.equal(view('new').previewShare, null)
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
test('departure limits cross IST midnight and validate leap days before conversion', () => {
  const now = Date.parse('2028-02-28T18:29:10.123Z')
  const min = Date.parse('2028-02-29T00:00:00+05:30')
  const max = now + 30 * 86400000
  const parse = departure => validRide({ ...ride, meeting: 'Gate', seats: 1, fare: 101, departure }, {}, now)
  for (const t of [min, min + 1, max - 1, max])
    assert.equal(+parse(new Date(t).toISOString()).departure, t)
  assert.equal(+parse('2028-02-29T00:00+05:30').departure, min)
  for (const value of [new Date(min - 1).toISOString(), new Date(max + 1).toISOString(),
    '2028-02-30T00:00Z', '2028-02-29T24:00Z', '2028-02-29T00:60Z',
    '2028-02-29 01:00Z', '2028-02-29T01:00', '2028-02-29T01:00+24:00',
    null, [], 123, {}, { toString: null }])
    assert.throws(() => parse(value), { http: 400 })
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
