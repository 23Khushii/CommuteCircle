import React, { useState, useEffect, useRef } from 'react'
import {
  ArrowLeftRight,
  Clock3,
  Plus,
  X,
  Compass,
  CarFront,
  MapPin,
  Route,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  CalendarDays,
  Wallet,
  ChevronRight,
} from 'lucide-react'
import { Brand, Avatar } from './Account'
import StopMap from './Map'
import { discover, pendingCount, estimatedSavings } from '../shared/trips.js'
import { Stop, Offer, Summary, Details, cash, active, state } from './Rides'
const defaults = { from: '', to: '', day: '', time: '', flexibility: 60, type: '', women: false, radius: 3 }
const windows = { 0: 'Exact time', 15: '±15 minutes', 30: '±30 minutes', 60: '±1 hour', 120: '±2 hours' }
function Modal({ children, close, title }) {
  const ref = useRef()
  useEffect(() => {
    const modal = ref.current
    const opener = document.activeElement
    modal.showModal()
    return () => {
      modal.close()
      const target = opener?.isConnected && opener !== document.body && !opener.disabled
        ? opener : document.querySelector('.refresh')
      target?.focus()
    }
  }, [])
  return (
    <dialog aria-labelledby="dialog-heading" ref={ref} onCancel={close}>
      <div className="row">
        <h2 id="dialog-heading">{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function Board({ data, config, run, busy: saving, reload, sync = {}, review }) {
  const busy = saving || sync.blocked
  const now = Date.now()
  const { me, rides } = data
  const [mine, tab] = useState(false),
    [f, filter] = useState(defaults),
    [dialog, open] = useState(''),
    [selected, select] = useState(''),
    [more, toggle] = useState(false)
  const set = (k, v) => {
    const next = { ...f, [k]: v }
    if (k === 'time' && !v) next.flexibility = defaults.flexibility
    filter(next)
    select('')
  }
  const { results, alternative } = mine ? { results: [] } : discover(rides, f, now)
  const advancedCount = Number(f.radius !== defaults.radius)
  const reset = () => {
    filter(defaults)
    select('')
    toggle(false)
  }
  const trips = rides
    .filter((r) => r.owner || r.mine)
    .sort(
      (a, b) =>
        Number(active(b, now)) - Number(active(a, now)) || Date.parse(a.departure) - Date.parse(b.departure),
    )
  const list = mine ? trips : results
  const pick = list.find((r) => r.id === selected) || list[0]
  const current = rides.find((r) => r.id === dialog)
  useEffect(() => {
    if (selected && selected !== pick?.id) select('')
    if (dialog && dialog !== 'new' && dialog !== 'me' && !current) open('')
  }, [selected, pick?.id, dialog, current])
  const details = (id) => { select(id); open(id) }
  const count = trips
    .filter((r) => r.owner && active(r, now))
    .reduce((s, r) => s + pendingCount(r, now), 0)
  const saved = estimatedSavings(trips)
  const navigate = (isMine) => {
    tab(isMine)
    select('')
  }
  const close = () => open('')
  const warning = (sync.error || sync.uncertain) && (
    <div role="alert" className="sync-warning">
      {sync.error}
      {sync.error && <button onClick={reload}>Retry refresh</button>}
      {sync.uncertain && (
        <>
          {!sync.error && 'Couldn’t confirm the change. '}Check My rides before trying again.
          {sync.canReview && (
            <button onClick={() => {
              if (mine && !dialog) review()
              else { close(); navigate(true) }
            }}>{mine && !dialog ? 'I checked My rides' : 'Review My rides'}</button>
          )}
        </>
      )}
    </div>
  )
  const action = (action, target) =>
    run(
      '/trips/' + dialog,
      { action, target },
      (r) => {
        navigate(true)
        select(r.id)
        close()
      },
      'Ride updated',
    )
  return (
    <>
      <header>
        <div className="wrap bar">
          <Brand />
          <nav>
            <button aria-pressed={!mine} className={!mine ? 'active' : ''} onClick={() => navigate(false)}>
              <Compass />
              Find a ride
            </button>
            <button aria-pressed={mine} className={mine ? 'active' : ''} onClick={() => navigate(true)}>
              <Route />
              My rides {count > 0 && <i>{count}</i>}
            </button>
          </nav>
          <button className="accent" onClick={() => open('new')}>
            <Plus />
            Offer a ride
          </button>
          <button className="identity" title="Account" aria-label="Account" onClick={() => open('me')}>
            <Avatar name={me.name} />
          </button>
        </div>
      </header>
      <main className="wrap">
        {!dialog && warning}
        <div className="row heading">
          <div>
            <span className="kicker">
              {config.demo ? 'DEMO  /  ' : ''}
              {me.community} &nbsp; · &nbsp; PUNE
            </span>
            <h1>{mine ? 'My rides' : 'Find a ride'}</h1>
          </div>
          <button className="refresh" onClick={reload}>
            <RefreshCw />
            Refresh
          </button>
        </div>
        {mine ? (
          <div className="stats">
            <Wallet /> Estimated savings on completed rides <b>{cash(saved)}</b>
            <small>Compared with paying each full trip cost alone.</small>
          </div>
        ) : (
          <section className="search">
            <Stop id="from" value={f.from} set={set} />
            <button
              className="swap"
              aria-label="Swap stops"
              onClick={() => { filter({ ...f, from: f.to, to: f.from }); select('') }}
            >
              <ArrowLeftRight />
            </button>
            <Stop id="to" value={f.to} set={set} />
            <label className="travelDay">
              <span>
                <CalendarDays />
                Travel date
              </span>
              <input type="date" value={f.day} onChange={(e) => set('day', e.target.value)} />
            </label>
            <label className="travelTime">
              <span>
                <Clock3 />
                Time (IST)
              </span>
              <input type="time" value={f.time} onChange={(e) => set('time', e.target.value)} />
            </label>
            <label className="flexibility">
              <span>Flexibility</span>
              <select
                disabled={!f.time}
                title={f.time ? undefined : 'Select a departure time to enable flexibility'}
                value={f.flexibility}
                onChange={(e) => set('flexibility', Number(e.target.value))}
              >
                {Object.entries(windows).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </label>
            <button className="primary" onClick={() => toggle(!more)} aria-expanded={more}>
              <SlidersHorizontal /> Filters{advancedCount > 0 && ' (' + advancedCount + ')'}
            </button>
            {more && (
              <div className="advanced">
                <label>
                  Nearby stops
                  <select value={f.radius} onChange={(e) => set('radius', +e.target.value)}>
                    {[0, 1, 3, 5, 10].map((n) => (
                      <option key={n} value={n}>
                        {n ? 'Within ' + n + ' km' : 'Exact only'}
                      </option>
                    ))}
                  </select>
                </label>
                <small>Ranked by straight-line distance to both stops and departure time.</small>
              </div>
            )}
          </section>
        )}
        <div className="row listbar">
          {mine ? (
            <h3>Hosting &amp; riding</h3>
          ) : (
            <>
              <div className="pills">
                {['', 'Carpool', 'Shared cab'].map((t) => (
                  <button
                    key={t}
                    aria-pressed={f.type === t}
                    className={f.type === t ? 'chosen' : ''}
                    onClick={() => set('type', t)}
                  >
                    {t || 'All rides'}
                    {t === f.type && <b>{list.length}</b>}
                  </button>
                ))}
              </div>
              {me.woman && (
                <label className="check womenFilter">
                  <input type="checkbox" checked={f.women} onChange={(e) => set('women', e.target.checked)} />
                  Women only (self-declared)
                </label>
              )}
              {JSON.stringify(f) !== JSON.stringify(defaults) && (
                <button onClick={reset}>Reset filters</button>
              )}
            </>
          )}
          <small>
            {mine
              ? 'All times in IST'
              : f.from || f.to || f.time
                ? 'Best matches first'
                : 'Earliest first'}
          </small>
        </div>
        <div className="columns">
          <div className="cards">
            {list.map((r) => (
              <article key={r.id} className={pick === r ? 'selected' : ''}>
                <button
                  className="body"
                  onClick={() => details(r.id)}
                  onFocus={() => select(r.id)}
                  onMouseEnter={() => {
                    if (!dialog) select(r.id)
                  }}
                >
                  {r.match?.route && <span className="routeLabel">{r.match.route}</span>}
                  <Summary now={now} r={r} />
                  {r.match && (f.from || f.to || f.time) && (
                    <small>
                      {[
                        f.from && r.match.pickup.toFixed(1) + ' km from pickup',
                        f.to && r.match.drop.toFixed(1) + ' km from drop',
                        f.time && r.match.delta + ' min difference',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  )}
                </button>
                <div className="row foot">
                  <button
                    onClick={() => {
                      select(r.id)
                      const map = document.querySelector('main .mapBox')
                      map.focus({ preventScroll: true })
                      map.scrollIntoView({ block: 'nearest' })
                    }}
                  >
                    <MapPin />
                    Map
                  </button>
                  {mine && (
                    <span className="badge">
                      {state(r, now)}{' '}
                      {r.owner && active(r, now)
                        ? ' · ' + pendingCount(r, now) + ' pending'
                        : ''}
                    </span>
                  )}
                  <button onClick={() => details(r.id)}>
                    Details <ChevronRight />
                  </button>
                </div>
              </article>
            ))}
            {!list.length && (
              <div className="empty" role="status">
                <CarFront />
                <h3>{mine ? 'No rides yet' : 'No matching rides'}</h3>
                {alternative ? (
                  <>
                    <p>
                      Nearest departure with your other filters{' '}
                      <strong>{new Date(alternative.departure).toLocaleString('en-IN', {
                        timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short',
                        hour: 'numeric', minute: '2-digit',
                      })} IST</strong> · {alternative.match.delta} min difference
                    </p>
                    <button className="primary" onClick={() => set('time', alternative.match.clock)}>
                      View rides at {alternative.match.clock} IST
                    </button>
                    <button onClick={() => set('time', '')}>Clear time filter</button>
                  </>
                ) : (
                  <p>{mine ? 'Offer a ride or request a seat.' : 'No available rides meet these preferences.'}</p>
                )}
                <button className={alternative ? '' : 'primary'} onClick={() => { navigate(false); reset() }}>
                  {mine ? 'Find a ride' : 'Reset all filters'}
                </button>
              </div>
            )}
          </div>
          <StopMap
            context={pick?.id || (mine ? 'mine' : 'search')}
            connect={Boolean(pick)}
            from={pick?.from || (!mine && f.from)}
            to={pick?.to || (!mine && f.to)}
            onPick={(k, v) => {
              navigate(false)
              set(k, v)
            }}
          />
        </div>
      </main>
      {dialog === 'new' && (
        <Modal title="Offer a ride" close={close}>
          {warning}
          <Offer
            me={me}
            busy={busy}
            save={(body) =>
              run(
                '/trips',
                body,
                (r) => {
                  navigate(true)
                  select(r.id)
                  close()
                },
                'Ride published',
              )
            }
          />
        </Modal>
      )}
      {current && (
        <Modal title="Ride details" close={close}>
          {warning}
          <Details now={now} r={current} act={action} busy={busy} />
        </Modal>
      )}
      {dialog === 'me' && (
        <Modal title="My account" close={close}>
          {warning}
          <h3>{me.name}</h3>
          <p>
            {me.community} · {config.demo ? 'Demo profile' : 'Email verified'}
          </p>
          <button className="primary" disabled={saving} onClick={() => run('/logout', {}, () => location.reload())}>
            <LogOut />
            {config.demo ? 'Switch commuter' : 'Sign out'}
          </button>
        </Modal>
      )}
    </>
  )
}
