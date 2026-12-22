import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import Account from './Account'
import Board from './Board'
import './style.css'

async function api(url, body) {
  const res = await fetch(
    '/api' + url,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Commute': '1' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const v = await res.json()
  if (!res.ok) throw Object.assign(new Error(v.error), { status: res.status })
  return v
}
function App() {
  const [config, configure] = useState(),
    [data, show] = useState(),
    [busy, lock] = useState(false),
    [msg, notify] = useState('')
  const seq = useRef(0)
  async function load() {
    const id = ++seq.current
    try {
      const d = await api('/trips')
      if (seq.current === id) show(d)
    } catch (e) {
      if (id !== seq.current) return
      if (e.status === 401) show(null)
      else notify(e.message)
    }
  }
  useEffect(() => {
    api('/config')
      .then((c) => {
        configure(c)
        if (c.hasSession) load()
        else show(null)
      })
      .catch(() => notify('Could not reach the server. Reload to retry.'))
  }, [])
  useEffect(() => {
    if (data) {
      const timer = setTimeout(load, 20000)
      return () => clearTimeout(timer)
    }
  }, [data])
  async function run(url, body, done, message) {
    if (busy) return
    lock(true)
    notify('')
    try {
      const value = await api(url, body)
      done?.(value)
      if (url !== '/code' && url !== '/logout' && !value.profileRequired) await load()
      if (message) notify(message)
    } catch (e) {
      if (e.status === 409 || e.status === 401) await load()
      notify(e.message)
    } finally {
      lock(false)
    }
  }
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => notify(''), 5000)
      return () => clearTimeout(t)
    }
  }, [msg])
  const props = { config, run, busy }
  return (
    <>
      {config && data !== undefined ? (
        data ? (
          <Board {...props} data={data} reload={load} />
        ) : (
          <Account {...props} />
        )
      ) : (
        <p>Loading CommuteCircle…</p>
      )}
      {msg && <Notice msg={msg} />}
    </>
  )
}
function Notice({ msg }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showPopover?.()
  }, [msg])
  return (
    <div ref={ref} popover="manual" role="status" className="notice">
      {msg}
    </div>
  )
}
createRoot(document.getElementById('root')).render(<App />)
