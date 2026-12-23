import React, { useState, useEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import Account from './Account'
import Board from './Board'
import './style.css'

import { session } from './reliability.js'

function App() {
  const [state, setState] = useState({})
  const { config, data, busy, msg, error } = state
  const [app] = useState(() => session((patch) => setState((prev) => ({ ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) }))))
  const { run, load } = app
  useEffect(() => {
    app.start()
    return app.stop
  }, [app])
  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => setState((prev) => ({ ...prev, msg: '' })), 5000)
      return () => clearTimeout(t)
    }
  }, [msg])
  const props = { config, run, busy }
  return (
    <>
      {error && !data && <div role="alert">{error} <button onClick={load}>Retry</button></div>}
      {config && data !== undefined ? (
        data ? (
          <Board {...props} sync={state} review={app.review} data={data} reload={load} />
        ) : (
          <Account {...props} />
        )
      ) : (
        !error && <p role="status">Loading CommuteCircle…</p>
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
