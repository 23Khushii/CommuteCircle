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
import { matches } from '../shared/trips.js'
import { Stop, Offer, Summary, Details, cash, active, available, state } from './Rides'
const defaults = { from: '', to: '', day: '', time: '', type: '', women: false, radius: 3 }
function Modal({ children, close, title }) {
  const ref = useRef()
  useEffect(() => {
    ref.current.showModal()
  }, [])
  return (
    <dialog ref={ref} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export default function Board({ data, config, run, busy, reload }) {
  const { me, rides } = data
  const [mine, tab] = useState(false),
    [f, filter] = useState(defaults),
    [dialog, open] = useState(''),
    [selected, select] = useState(''),
    [more, toggle] = useState(false)
  const set = (k, v) => {
    filter({ ...f, [k]: v })
    select('')
  }
  const results = rides
    .filter((r) => active(r) && !r.owner && available(r) > 0 && (!r.mine || r.mine === 'withdrawn'))
    .map((r) => ({ ...r, match: matches(r, f) }))
    .filter((r) => r.match)
    .sort((a, b) => a.match.cost - b.match.cost)
  const trips = rides
    .filter((r) => r.owner || r.mine)
    .sort(
      (a, b) =>
        Number(active(b)) - Number(active(a)) || Date.parse(a.departure) - Date.parse(b.departure),
    )
  const list = mine ? trips : results
  const pick = list.find((r) => r.id === selected) || list[0]
  const current = rides.find((r) => r.id === dialog)
  const count = trips
    .filter((r) => r.owner && active(r))
    .reduce((s, r) => s + r.requests.filter((q) => q.state === 'pending').length, 0)
  const saved = trips.reduce(
    (s, r) => s + (r.state === 'completed' && r.share !== null ? r.fare - r.share : 0),
    0,
  )
  const navigate = (isMine) => {
    tab(isMine)
    select('')
  }
  const close = () => open('')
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
            <button className={!mine ? 'active' : ''} onClick={() => navigate(false)}>
              <Compass />
              Find a ride
            </button>
            <button className={mine ? 'active' : ''} onClick={() => navigate(true)}>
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
              onClick={() => filter({ ...f, from: f.to, to: f.from })}
            >
              <ArrowLeftRight />
            </button>
            <Stop id="to" value={f.to} set={set} />
            <label>
              <span>
                <CalendarDays />
                Travel date
              </span>
              <input type="date" value={f.day} onChange={(e) => set('day', e.target.value)} />
            </label>
            <label>
              <span>
                <Clock3 />
                Time (IST ±1 hr)
              </span>
              <input type="time" value={f.time} onChange={(e) => set('time', e.target.value)} />
            </label>
            <button className="primary" onClick={() => toggle(!more)} aria-expanded={more}>
              <SlidersHorizontal /> Filters {f.radius !== 3 || f.women ? '•' : ''}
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
                {me.woman && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={f.women}
                      onChange={(e) => set('women', e.target.checked)}
                    />{' '}
                    Women only (self-declared)
                  </label>
                )}
                <small>Ranked by straight-line distance to both stops and departure time.</small>
              </div>
            )}
          </section>
        )}
        <div className="row listbar">
          {mine ? (
            <h3>Hosting &amp; riding</h3>
          ) : (
            <div className="pills">
              {['', 'Carpool', 'Shared cab'].map((t) => (
                <button key={t} className={f.type === t ? 'chosen' : ''} onClick={() => set('type', t)}>
                  {t || 'All rides'}
                  {t === f.type && <b>{list.length}</b>}
                </button>
              ))}
            </div>
          )}
          {!mine && JSON.stringify(f) !== JSON.stringify(defaults) && (
            <button onClick={() => filter(defaults)}>Reset</button>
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
                  onClick={() => open(r.id)}
                  onFocus={() => select(r.id)}
                  onMouseEnter={() => {
                    if (!dialog) select(r.id)
                  }}
                >
                  <Summary r={r} />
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
                      document.querySelector('.mapBox').scrollIntoView({ block: 'nearest' })
                    }}
                  >
                    <MapPin />
                    Map
                  </button>
                  {mine && (
                    <span className="badge">
                      {state(r)}{' '}
                      {r.owner && active(r)
                        ? ' · ' + r.requests.filter((q) => q.state === 'pending').length + ' pending'
                        : ''}
                    </span>
                  )}
                  <button onClick={() => open(r.id)}>
                    Details <ChevronRight />
                  </button>
                </div>
              </article>
            ))}
            {!list.length && (
              <div className="empty">
                <CarFront />
                <h3>{mine ? 'No rides yet' : 'No matching rides'}</h3>
                <p>{mine ? 'Offer a ride or request a seat.' : 'Try other stops or a wider radius.'}</p>
                <button
                  className="primary"
                  onClick={() => {
                    navigate(false)
                    filter(defaults)
                  }}
                >
                  {mine ? 'Find a ride' : 'Clear filters'}
                </button>
              </div>
            )}
          </div>
          <StopMap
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
          <Details r={current} act={action} busy={busy} />
        </Modal>
      )}
      {dialog === 'me' && (
        <Modal title="My account" close={close}>
          <h3>{me.name}</h3>
          <p>
            {me.community} · {config.demo ? 'Demo profile' : 'Email verified'}
          </p>
          <button className="primary" onClick={() => run('/logout', {}, () => location.reload())}>
            <LogOut />
            {config.demo ? 'Switch commuter' : 'Sign out'}
          </button>
        </Modal>
      )}
    </>
  )
}
