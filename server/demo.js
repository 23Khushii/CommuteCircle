import { Member, Ride } from './db.js'
export const demoMembers = [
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
export async function seed() {
  const users = await Promise.all(
    demoMembers.map((m) =>
      Member.findOneAndUpdate(
        { email: m.email },
        { $setOnInsert: m },
        { upsert: true, returnDocument: 'after' },
      ),
    ),
  )
  const tomorrow = new Date(Date.now() + 86400000 + 19800000).toISOString().slice(0, 10)
  const examples = [
    [1, 'Kothrud Depot', 'Hinjawadi Phase 1', '08:30', 3, 320, false, false],
    [2, 'Baner', 'Kharadi', '08:45', 2, 450, true, false],
    [4, 'Vanaz Metro', 'Hinjawadi Phase 2', '09:00', 2, 360, true, true],
    [3, 'Aundh', 'Viman Nagar', '09:15', 3, 280, false, false],
    [1, 'Shivajinagar', 'Magarpatta', '10:00', 2, 330, true, true],
    [5, 'Kothrud Depot', 'Hinjawadi Phase 1', '11:00', 1, 210, false, false],
    [7, 'Katraj', 'Deccan Gymkhana', '08:15', 2, 240, false, false],
    [6, 'Pune Station', 'Kothrud Depot', '09:30', 3, 300, true, false],
  ]
  for (const [i, from, to, t, seats, rs, cab, women] of examples) {
    const host = users[i],
      seed = tomorrow + '-' + t
    await Ride.updateOne(
      { seed },
      {
        $setOnInsert: {
          seed,
          host: host.id,
          name: host.name,
          community: host.community,
          from,
          to,
          departure: new Date(tomorrow + 'T' + t + ':00+05:30'),
          seats,
          fare: rs * 100,
          type: cab ? 'Shared cab' : 'Carpool',
          women,
          meeting: 'Main entrance at ' + from,
          requests: [],
          state: 'open',
        },
      },
      { upsert: true },
    )
  }
}
