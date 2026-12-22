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
export function localISO(date) {
  return new Date(+new Date(date) + 330 * 60000).toISOString().slice(0, 16)
}
export const confirmed = (ride) => ride.requests.filter((q) => q.state === 'accepted')
export const free = (ride) => ride.seats - confirmed(ride).length
// Split in paise. The first participants cover any one-paise remainders.
export function split(total, n) {
  return Array.from({ length: n }, (_, i) => Math.floor(total / n) + (i < total % n ? 1 : 0))
}
export function matches(ride, filter) {
  const { from, to, day, time, type, women, radius } = filter
  const iso = localISO(ride.departure)
  if ((day && !iso.startsWith(day)) || (type && type !== ride.type) || (women && !ride.women))
    return null
  const pickup = from ? km(from, ride.from) : 0
  const drop = to ? km(to, ride.to) : 0
  const delta = time
    ? Math.abs(Date.parse(iso + '+05:30') - Date.parse(iso.slice(0, 10) + 'T' + time + '+05:30')) / 60000
    : 0
  if (pickup > radius || drop > radius || delta > 60) return null
  // One km of endpoint difference ranks like ten minutes of time difference.
  return { pickup, drop, delta, cost: pickup + drop + delta / 10 }
}
