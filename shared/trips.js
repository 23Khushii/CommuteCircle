// Approximate public meeting areas in Pune. No home addresses or live tracking.
export const hubs = {
  'Kothrud Depot': [18.507, 73.798],
  'Vanaz Metro': [18.509, 73.805],
  'Karve Nagar': [18.49, 73.821],
  'Deccan Gymkhana': [18.516, 73.842],
  Shivajinagar: [18.531, 73.849],
  'Pune Station': [18.529, 73.874],
  Aundh: [18.56, 73.808],
  Baner: [18.56, 73.787],
  Balewadi: [18.576, 73.775],
  Wakad: [18.599, 73.764],
  'Hinjawadi Phase 1': [18.586, 73.739],
  'Hinjawadi Phase 2': [18.598, 73.719],
  Pashan: [18.541, 73.794],
  'Viman Nagar': [18.567, 73.914],
  Kharadi: [18.552, 73.943],
  'Koregaon Park': [18.537, 73.894],
  Hadapsar: [18.5, 73.93],
  Magarpatta: [18.515, 73.927],
  Swargate: [18.502, 73.864],
  Katraj: [18.453, 73.856],
  Pimpri: [18.628, 73.804],
  Yerawada: [18.552, 73.879],
}
export const places = Object.keys(hubs).sort()
export function km(a, b) {
  const rad = Math.PI / 180
  const [x, y] = hubs[a],
    [u, v] = hubs[b]
  const h =
    Math.sin(((x - u) * rad) / 2) ** 2 +
    Math.cos(x * rad) * Math.cos(u * rad) * Math.sin(((y - v) * rad) / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}
export function departureBounds(now) {
  return { min: (Math.floor(now / 60000) + 1) * 60000, max: Number(now) + 30 * 86400000 }
}
export function parseDeparture(value, now) {
  if (typeof value !== 'string') return null
  const iso = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/
  const match = iso.exec(value)
  if (!match) return null
  // Compare the calendar day before the offset can shift it into another day.
  const day = new Date(match[1])
  if (!Number.isFinite(+day) || day.toISOString().slice(0, 10) !== match[1]) return null
  const departure = new Date(value)
  const { min, max } = departureBounds(now)
  return departure >= min && departure <= max ? departure : null
}
export function localISO(date) {
  return new Date(+new Date(date) + 330 * 60000).toISOString().slice(0, 16)
}
export const confirmed = (ride) => ride.requests.filter((q) => q.state === 'accepted')
export const free = (ride) => ride.seats - (ride.joined ?? confirmed(ride).length)
export function lifecycle(ride, now) {
  if (ride.state !== 'open') return ride.state
  return +new Date(ride.departure) > now ? 'upcoming' : 'departed'
}
export function effectiveState(ride, state, now) {
  return state === 'pending' && lifecycle(ride, now) !== 'upcoming' ? 'expired' : state
}
export function pendingCount(ride, now) {
  return ride.requests.filter(q => effectiveState(ride, q.state, now) === 'pending').length
}
export function canRequest(ride, now) {
  return lifecycle(ride, now) === 'upcoming' && !ride.owner && free(ride) > 0 &&
    (!ride.mine || ride.mine === 'withdrawn')
}
// Split in paise. The first participants cover any one-paise remainders.
export function split(total, n) {
  return Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0))
}
export function estimatedSavings(trips) {
  return trips.reduce(
    (s, r) => s + (r.state === 'completed' && r.share !== null ? r.fare - r.share : 0),
    0,
  )
}
function minutes(time) {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

export function matches(ride, filter, limit = filter.flexibility ?? 60) {
  const { from, to, day, time, type, women, radius } = filter
  const iso = localISO(ride.departure)
  if ((day && !iso.startsWith(day)) || (type && type !== ride.type) || (women && !ride.women))
    return null
  const pickup = from ? km(from, ride.from) : 0
  const drop = to ? km(to, ride.to) : 0
  if (pickup > radius || drop > radius) return null
  const clock = iso.slice(11)
  const gap = time ? Math.abs(minutes(clock) - minutes(time)) : 0
  // A dated search stays on that IST date. Undated searches wrap at midnight.
  const delta = day ? gap : Math.min(gap, 1440 - gap)
  if (delta > limit) return null
  const nearby = (from && from !== ride.from) || (to && to !== ride.to)
  const route = from || to ? (nearby ? 'Nearby route match' : 'Exact route match') : null
  // One km of endpoint difference ranks like ten minutes of time difference.
  return { pickup, drop, delta, clock, route, cost: pickup + drop + delta / 10 }
}

// Input is already scoped by the server. Only the time threshold differs for alternatives.
export function discover(rides, filter, now = Date.now()) {
  const results = []
  let alternative = null
  for (const ride of rides) {
    if (!canRequest(ride, now)) continue
    const match = matches(ride, filter, Infinity)
    if (!match) continue
    const item = { ...ride, match }
    if (match.delta <= (filter.flexibility ?? 60)) results.push(item)
    else if (!alternative || compareAlternatives(item, alternative) < 0) alternative = item
  }
  results.sort((a, b) => a.match.cost - b.match.cost || Date.parse(a.departure) - Date.parse(b.departure))
  return { results, alternative: results.length ? null : alternative }
}

function compareAlternatives(a, b) {
  return a.match.delta - b.match.delta || a.match.cost - b.match.cost ||
    Date.parse(a.departure) - Date.parse(b.departure)
}
