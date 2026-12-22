import React, { useState, useEffect, useRef } from 'react'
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
export default function StopMap({ from, to, onPick }) {
  const box = useRef(),
    map = useRef(),
    [street, layer] = useState(false),
    [place, choose] = useState('')
  const [failed, fail] = useState(false)
  const focus = () => {
    const pts = [hubs[from], hubs[to]].filter(Boolean)
    if (pts.length === 2)
      map.current.fitBounds(pts, {
        paddingTopLeft: [74, 118],
        paddingBottomRight: [70, 95],
        maxZoom: 14,
        animate: false,
      })
    else map.current.setView(pts[0] || [18.546, 73.83], pts.length ? 12 : 11, { animate: false })
  }
  useEffect(() => {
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
    focus()
    return () => {
      obs.disconnect()
      m.remove()
    }
  }, [])
  useEffect(() => {
    const m = map.current,
      group = L.layerGroup().addTo(m)
    if (street) {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      })
        .on('tileerror', () => {
          fail(true)
          layer(false)
        })
        .addTo(group)
    } else
      L.imageOverlay(art, [
        [18.26, 73.51],
        [18.83, 74.14],
      ]).addTo(group)
    if (from && to) {
      const line = [hubs[from], hubs[to]]
      L.polyline(line, { weight: 8, color: '#fff', interactive: false }).addTo(group)
      L.polyline(line, { weight: 5, color: '#08765f', dashArray: '9 7', interactive: false }).addTo(
        group,
      )
    }
    Object.entries(hubs).forEach(([name, point]) => {
      const active = name === from || name === to
      const icon = L.divIcon({
        className: 'pin ' + (active ? 'big' : ''),
        html: active ? (name === from ? 'A' : 'B') : '',
        iconSize: active ? [30, 30] : [12, 12],
      })
      const marker = L.marker(point, {
        icon,
        title: name,
        alt: name,
        zIndexOffset: active ? 500 : 0,
      }).addTo(group)
      const above = active && hubs[from] && hubs[to] && point[0] > hubs[name === to ? from : to][0]
      marker.bindTooltip(name, {
        permanent: active,
        direction: above ? 'top' : 'bottom',
        offset: [0, active ? (above ? -16 : 16) : 0],
      })
      marker.on('click', () => choose(name))
    })
    focus()
    return () => group.remove()
  }, [from, to, street])
  return (
    <section className="mapBox">
      <div className="map" ref={box} aria-label="Map of Pune pickup areas" />
      <div className="tools">
        <button
          type="button"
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
          <button
            type="button"
            onClick={() => {
              onPick('from', place)
              choose('')
            }}
          >
            From
          </button>
          <button
            type="button"
            onClick={() => {
              onPick('to', place)
              choose('')
            }}
          >
            To
          </button>
          <button type="button" onClick={() => choose('')}>
            ×
          </button>
        </div>
      ) : (
        <div className="legend">
          <MapPin />
          {failed ? 'Tiles unavailable · ' : ''}
          {street ? 'Pune' : 'Pune diagram'} ·{' '}
          {from && to ? km(from, to).toFixed(1) + ' km straight line' : 'Select a stop'}
        </div>
      )}
    </section>
  )
}
