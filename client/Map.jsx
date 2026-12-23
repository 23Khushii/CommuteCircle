import { watchTiles } from './tiles.js'
import React, { useLayoutEffect, useState, useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { MapPin, Layers, LocateFixed } from 'lucide-react'
import { hubs, km } from '../shared/trips.js'

// Local illustration, aligned to the stops using Leaflet's projected coordinates.
// Background lines are decorative; only the switchable street layer shows roads.
function background() {
  let roads = ''
  for (let i = 0; i < 40; i++) {
    const y = i * 26 + 6
    roads += '<path d="M0 ' + y + ' l240 30 140 -50 270 50 180 -75 260 45" />'
    roads += '<path d="M' + y + ' 0 l-38 200 60 120 -85 270 70 140 -50 310" />'
  }
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="#eaeae1"/><g fill="#cfe1c4"><path d="M0 340l180 36 72 130-42 60-210 95Z M1000 0H725l-45 115 40 77 280 38Z M630 780l90-65 280 82v203H640Z M415 390l-50 80 52 46 70-105Z M80 80l160-40 30 130-100 100Z"/></g><g stroke="#fff" opacity=".68" fill="none" stroke-width="3">' +
    roads +
    '</g><path d="M300 0 Q520 280 490 500T710 590 T1010 680" fill="none" stroke="#b4d9e7" stroke-width="19"/><path d="M0 570 Q300 680 620 490L1000 350M170 0L290 300 180 780 420 1000 M0 360L330 300 500 450 920 520 1000 470 M430 0L640 1000 M0 810L380 700 890 730 1000 620" fill="none" stroke="white" stroke-width="10"/></svg>'
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}
const art = background()
export default function StopMap({ from, to, onPick, context, connect = true }) {
  const box = useRef(),
    picker = useRef(),
    map = useRef(),
    route = useRef([]),
    markers = useRef(new Map()),
    [street, layer] = useState(() => globalThis.navigator?.onLine !== false),
    [place, choose] = useState('')
  const [failed, fail] = useState(false)
  function dismiss() {
    markers.current.get(place)?.getElement()?.focus({ preventScroll: true })
    choose('')
  }
  useLayoutEffect(() => {
    if (place) picker.current?.focus({ preventScroll: true })
  }, [place])
  const focus = () => {
    const pts = route.current
    const { x, y } = map.current.getSize()
    const px = Math.min(76, x * 0.28)
    if (pts.length === 2)
      map.current.fitBounds(pts, {
        paddingTopLeft: [px, Math.min(114, y * 0.31)],
        paddingBottomRight: [px, Math.min(104, y * 0.3)],
        maxZoom: 14,
        animate: false,
      })
    else map.current.setView(pts[0] || [18.546, 73.83], pts.length ? 12 : 11, { animate: false })
  }
  useLayoutEffect(() => {
    const m = (map.current = L.map(box.current, {
      zoomControl: false,
      scrollWheelZoom: false,
      minZoom: 10,
      maxZoom: 16,
      zoomSnap: 0.25,
      maxBounds: [
        [18.27, 73.52],
        [18.82, 74.13],
      ],
    }))
    L.control.zoom({ position: 'bottomright' }).addTo(m)
    const obs = new ResizeObserver(() => {
      m.invalidateSize()
      focus()
    })
    obs.observe(box.current)
    return () => {
      markers.current.clear()
      obs.disconnect()
      m.remove()
    }
  }, [])
  useEffect(() => {
    const m = map.current
    if (!street) {
      const image = L.imageOverlay(art, [[18.26, 73.51], [18.83, 74.14]]).addTo(m)
      return () => { image.remove() }
    }
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      referrerPolicy: 'origin',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    })
    function usable() {
      const bounds = m.getContainer().getBoundingClientRect()
      return Array.from(tiles.getContainer().querySelectorAll('img')).some((img) => {
        const rect = img.getBoundingClientRect()
        return img.naturalWidth && rect.right > bounds.left && rect.left < bounds.right &&
          rect.bottom > bounds.top && rect.top < bounds.bottom
      })
    }
    const stop = watchTiles(tiles, usable, () => {
      tiles.remove()
      fail(true)
      layer(false)
    })
    tiles.addTo(m)
    return () => { stop(); tiles.remove() }
  }, [street])
  useLayoutEffect(() => {
    choose('')
  }, [context, from, to])
  useLayoutEffect(() => {
    route.current = [...new Set([hubs[from], hubs[to]].filter(Boolean))]
    focus()
  }, [from, to])
  useLayoutEffect(() => {
    const m = map.current
    const group = L.layerGroup().addTo(m)
    if (connect && from && to && from !== to) {
      const line = [hubs[from], hubs[to]]
      L.polyline(line, { weight: 8, color: '#fff', interactive: false }).addTo(group)
      L.polyline(line, { weight: 5, color: '#08765f', dashArray: '9 7', interactive: false }).addTo(
        group,
      )
    }
    Object.entries(hubs).forEach(([name, point]) => {
      const active = name === from || name === to
      const above = active && hubs[from] && hubs[to] &&
        (point[0] > hubs[name === to ? from : to][0] ||
          (hubs[from][0] === hubs[to][0] && name === from))
      const label = active ? (name === from ? 'A' : 'B') : ''
      const role = label + (above ? 'top' : 'bottom')
      let marker = markers.current.get(name)
      if (marker?.stopRole === role) return
      const icon = L.divIcon({
        className: 'pin ' + (active ? 'big' : ''),
        html: label,
        iconSize: active ? [30, 30] : [12, 12],
      })
      if (!marker) {
        marker = L.marker(point, { icon, title: name, alt: name }).addTo(m)
        markers.current.set(name, marker)
        marker.on('click', () => choose(name))
        marker.on('keydown', ({ originalEvent: event }) => {
          if (event.key === ' ' || event.key === 'Enter') {
            L.DomEvent.stop(event)
            choose(name)
          }
        })
      } else {
        marker.unbindTooltip()
        marker.setIcon(icon)
      }
      marker.getElement().setAttribute('aria-label',
        (label === 'A' ? 'A pickup ' : label === 'B' ? 'B destination ' : '') + name)
      marker.stopRole = role
      marker.setZIndexOffset(active ? 500 : 0)
      marker.bindTooltip(name, {
        permanent: active,
        direction: above ? 'top' : 'bottom',
        offset: [0, active ? (above ? -16 : 16) : 0],
      })
    })
    return () => { group.remove() }
  }, [from, to, connect])
  return (
    <section className="mapBox" tabIndex={-1} aria-label="Pune stop map"
      onKeyDown={(event) => {
        if (place && event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          dismiss()
        }
      }}>
      <div className="map" ref={box} aria-label="Map of Pune pickup areas" />
      <span role="status" className="sr-only">{failed && 'Street tiles unavailable. Showing diagram. '}{from && 'A pickup ' + from} {to && 'B destination ' + to}</span>
      <div className="tools">
        <button
          type="button"
          aria-label="Street map / Diagram"
          aria-pressed={street}
          onClick={() => {
            fail(false)
            layer(!street)
          }}
        >
          <Layers /> {street ? 'Diagram' : 'Street map'}
        </button>
        <button type="button" aria-label="Recenter" onClick={focus}>
          <LocateFixed />
        </button>
      </div>
      {place ? (
        <div className="mapPick">
          <b>{place}</b>
          <button ref={picker}
            type="button"
            onClick={() => {
              onPick('from', place)
              dismiss()
            }}
          >
            From
          </button>
          <button
            type="button"
            onClick={() => {
              onPick('to', place)
              dismiss()
            }}
          >
            To
          </button>
          <button type="button" aria-label="Close stop picker" onClick={dismiss}>
            ×
          </button>
        </div>
      ) : (
        <div className="legend" role="status">
          <MapPin />
          {failed ? 'Tiles unavailable · ' : ''}
          {street ? 'External OpenStreetMap'  : 'Pune diagram'} ·{' '}
          {connect && from && to ? km(from, to).toFixed(1) + ' km straight line' : 'Select a stop'}
        </div>
      )}
    </section>
  )
}
