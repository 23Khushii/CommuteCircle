import { Member, Ride } from './db.js'
import { localISO } from '../shared/trips.js'

const primary = [
  'Anaya Shah',
  'Isha Patil',
  'Kabir Singh',
  'Rohan Kale',
  'Mira Rao',
  'Dev Joshi',
  'Nisha Das',
  'Sam Kulkarni',
].map((name, i) => ({
  email: name.split(' ')[0].toLowerCase() + '@' + (i >= 6 ? 'campus.test' : 'studio.test'),
  name,
  woman: [0, 1, 4, 6].includes(i),
  community: i >= 6 ? 'Pune College' : 'Studio Pune',
}))
const additional = ['Neha Joshi', 'Arjun More', 'Sara Ali', 'Priya Jain', 'Vikram Sen', 'Kiran Rao', 'Aditi Roy', 'Tanvi Mehta']
export const demoMembers = [
  ...primary,
  ...additional.map((name) => ({
    name,
    email: name.split(' ')[0].toLowerCase() + '@studio.test',
    community: 'Studio Pune',
    woman: ['Neha', 'Sara', 'Priya', 'Aditi', 'Tanvi'].includes(name.split(' ')[0]),
    additional: true,
  })),
]

// Outbound and return times in IST, host email prefix, stops, seats, rupees, cab, women only.
const timetable = [
  ['06:00', '16:00', 'neha', 'Wakad', 'Hinjawadi Phase 2', 2, 180, false, true],
  ['07:00', '17:00', 'arjun', 'Pimpri', 'Baner', 3, 260, false, false],
  ['08:00', '18:00', 'sara', 'Pashan', 'Kharadi', 2, 440, true, false],
  ['08:15', '16:15', 'sam', 'Katraj', 'Deccan Gymkhana', 2, 240, false, false],
  ['08:30', '18:30', 'isha', 'Kothrud Depot', 'Hinjawadi Phase 1', 3, 320, false, false],
  ['08:45', '18:45', 'kabir', 'Baner', 'Kharadi', 2, 450, true, false],
  ['09:00', '19:00', 'mira', 'Vanaz Metro', 'Hinjawadi Phase 2', 2, 360, true, true],
  ['09:15', '19:15', 'rohan', 'Aundh', 'Viman Nagar', 3, 280, false, false],
  ['09:30', '17:30', 'nisha', 'Pune Station', 'Kothrud Depot', 3, 300, true, false],
  ['10:00', '20:00', 'priya', 'Shivajinagar', 'Magarpatta', 2, 330, true, true],
  ['11:00', '21:00', 'dev', 'Kothrud Depot', 'Hinjawadi Phase 1', 1, 210, false, false],
  ['12:00', '22:00', 'vikram', 'Katraj', 'Hadapsar', 3, 290, false, false],
  ['13:00', '23:00', 'kiran', 'Balewadi', 'Yerawada', 2, 390, true, false],
  ['14:00', '18:15', 'aditi', 'Karve Nagar', 'Swargate', 2, 190, false, true],
  ['15:00', '20:15', 'tanvi', 'Baner', 'Kharadi', 2, 450, true, true],
]

export function buildDemoSchedule(now) {
  const rides = []
  for (let offset = 0; offset <= 3; offset++) {
    const day = localISO(Number(now) + offset * 86400000).slice(0, 10)
    for (const [out, back, key, from, to, seats, rs, cab, women] of timetable) {
      const member = demoMembers.find((m) => m.email.startsWith(key + '@'))
      for (const time of [out, back]) {
        const departure = new Date(day + 'T' + time + ':00+05:30')
        if (departure <= now) continue
        const pickup = time === out ? from : to
        rides.push({
          // One slot per clock time. Preserve legacy date-time keys on upgrades.
          seed: day + '-' + time,
          email: member.email,
          from: pickup,
          to: time === out ? to : from,
          departure,
          seats,
          fare: rs * 100,
          type: cab ? 'Shared cab' : 'Carpool',
          women,
          meeting: 'Main entrance at ' + pickup,
        })
      }
    }
  }
  return rides
}

export async function seed(now = Date.now()) {
  const users = await Promise.all(
    demoMembers.map((m) =>
      Member.findOneAndUpdate(
        { email: m.email },
        { $setOnInsert: m },
        { upsert: true, returnDocument: 'after' },
      ),
    ),
  )
  const hosts = new Map(users.map((m) => [m.email, m]))
  await Ride.bulkWrite(buildDemoSchedule(now).map(({ email, ...ride }) => {
    const host = hosts.get(email)
    return {
      updateOne: {
        filter: { seed: ride.seed },
        update: {
          $setOnInsert: {
            ...ride,
            host: host.id,
            name: host.name,
            community: host.community,
            requests: [],
            state: 'open',
          },
        },
        upsert: true,
      },
    }
  }))
}
