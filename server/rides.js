import { places, free, confirmed, split } from '../shared/trips.js'
export function ensure(value, message, status = 400) {
  if (!value) throw Object.assign(new Error(message), { http: status })
}
export function validRide(data, user) {
  const { from, to, type, seats, fare, women, meeting } = data
  ensure(places.includes(from) && places.includes(to) && from !== to, 'Choose two different Pune stops.')
  ensure(['Carpool', 'Shared cab'].includes(type), 'Choose a ride type.')
  ensure(Number.isInteger(seats) && seats >= 1 && seats <= 5, 'Offer 1 to 5 passenger seats.')
  ensure(
    Number.isInteger(fare) && fare >= 100 && fare <= 1000000,
    'Enter a total cost between ₹1 and ₹10,000.',
  )
  ensure(
    typeof women === 'boolean' && (!women || user.woman),
    'Only self-identified women may host women-only rides.',
    403,
  )
  ensure(
    typeof meeting === 'string' && meeting.trim().length >= 3 && meeting.length <= 100,
    'Provide a public meeting point (3–100 characters).',
  )
  const departure = new Date(data.departure)
  ensure(
    typeof data.departure === 'string' &&
      departure > Date.now() &&
      departure - Date.now() <= 30 * 86400000,
    'Choose a departure in the next 30 days.',
  )
  return {
    from,
    to,
    type,
    seats,
    fare,
    women,
    meeting: meeting.trim(),
    departure,
    host: user.id,
    name: user.name,
    community: user.community,
  }
}
export function change(ride, actor, action, target) {
  const owner = actor.id === ride.host
  ensure(ride.state === 'open', 'This ride is already closed.', 409)
  const started = ride.departure <= Date.now()
  if (action === 'cancel' || action === 'complete') {
    ensure(owner, 'Only the host can close this ride.', 403)
    ensure(action === 'cancel' || started, 'Wait until departure to complete a ride.', 409)
    ride.state = action === 'cancel' ? 'cancelled' : 'completed'
    for (const q of ride.requests) if (q.state === 'pending') q.state = 'expired'
    return
  }
  ensure(!started, 'Departure time has passed.', 409)
  if (action === 'request') {
    ensure(!owner, 'You host this ride.')
    ensure(free(ride) > 0, 'No seats left.', 409)
    const prev = ride.requests.find((q) => q.member === actor.id)
    ensure(!prev || prev.state === 'withdrawn', 'You already requested this ride.', 409)
    if (prev) prev.state = 'pending'
    else ride.requests.push({ member: actor.id, name: actor.name, state: 'pending' })
    return
  }
  if (action === 'withdraw') {
    const q = ride.requests.find((q) => q.member === actor.id)
    ensure(q && ['pending', 'accepted'].includes(q.state), 'No active request.', 409)
    q.state = 'withdrawn'
    return
  }
  ensure(['accept', 'decline'].includes(action), 'Unknown action.')
  ensure(owner, 'Only the host can review requests.', 403)
  const q = ride.requests.find((q) => q.member === target && q.state === 'pending')
  ensure(q, 'Request is no longer pending.', 409)
  if (action === 'accept') ensure(free(ride) > 0, 'No seats left.', 409)
  q.state = action === 'accept' ? 'accepted' : 'declined'
}
export function present(r, user) {
  const owner = r.host === user.id
  const mine = r.requests.find((q) => q.member === user.id)?.state
  const people = [r.host, ...confirmed(r).map((q) => q.member)]
  const i = people.indexOf(user.id)
  const share = i < 0 || r.state === 'cancelled' ? null : split(r.fare, people.length)[i]
  const { from, to, type, seats, fare, women, name, departure, state } = r
  return {
    id: r.id,
    from,
    to,
    type,
    seats,
    fare,
    women,
    name,
    departure,
    state,
    owner,
    mine,
    share,
    joined: people.length - 1,
    meeting: i >= 0 && state !== 'cancelled' ? r.meeting : undefined,
    requests: owner ? r.requests.map(({ member, name, state }) => ({ member, name, state })) : [],
  }
}
