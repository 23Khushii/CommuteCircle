import test from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { present } from '../server/rides.js'
import { localISO, departureBounds } from '../shared/trips.js'

test('ride cards, details and offer bounds render consistently across roles', async t => {
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    // Leaflet needs a browser. The offer form starts with its map closed.
    plugins: [{
      name: 'omit-browser-map',
      enforce: 'pre',
      resolveId(id) { if (id === './Map') return '\0virtual:map' },
      load(id) { if (id === '\0virtual:map') return 'export default () => null' },
    }],
  })
  t.after(() => vite.close())
  const { Summary, Details, Offer } = await vite.ssrLoadModule('/client/Rides.jsx')
  const render = (component, props) => renderToStaticMarkup(createElement(component, props))
  const before = Date.now()
  const form = render(Offer, { me: {} })
  for (const key of ['min', 'max'])
    assert.ok([before, Date.now()].some(now => form.includes(key + '="' + localISO(departureBounds(now)[key]) + '"')))

  const requests = ['accepted', 'pending', 'withdrawn', 'declined']
    .map(state => ({ member: state, name: state + ' user', state }))
  for (const phase of ['upcoming', 'departed', 'cancelled', 'completed']) {
    const upcoming = phase === 'upcoming'
    const open = upcoming || phase === 'departed'
    const ride = { host: 'host', name: 'Host', seats: 2, fare: 101, meeting: 'Gate 3',
      departure: new Date(1000), state: open ? 'open' : phase, requests }
    const now = upcoming ? 999 : 1000
    for (const id of ['host', 'new', ...requests.map(q => q.member)]) {
      const r = present(ride, { id }, now)
      const card = render(Summary, { r, now })
      const detail = render(Details, { r, now })
      const participant = r.owner || id === 'accepted'
      assert.ok(detail.includes(card))
      assert.ok(detail.includes(phase))
      assert.equal(detail.includes('Gate 3'), open && participant)
      assert.equal(card.includes('Your '), participant && phase !== 'cancelled')
      assert.equal(card.includes('Estimate'), upcoming && ['pending', 'withdrawn', 'new'].includes(id))
      assert.equal(detail.includes('Request a seat'), upcoming && ['new', 'withdrawn'].includes(id))
      assert.equal(detail.includes('Withdraw request'), upcoming && ['accepted', 'pending'].includes(id))
      assert.equal(detail.includes('Mark complete'), r.owner && phase === 'departed')
      assert.equal(detail.includes('Cancel ride'), r.owner && open)
      assert.equal(detail.includes('>Accept<'), r.owner && upcoming)
      if (r.owner) for (const q of requests) assert.ok(detail.includes(q.name))
      if (r.mine) assert.ok(detail.includes(id === 'pending' && !upcoming ? 'expired' : id))
    }
  }
})
