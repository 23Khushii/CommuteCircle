import React, { useState } from 'react'
import { ArrowRight, MapPin, Users, Clock3 } from 'lucide-react'
import { Avatar } from './Account'
import StopMap from './Map'
import { localISO, places, split } from '../shared/trips.js'
const cash = (p) => '₹' + (p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const when = (t) =>
  new Date(t).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
const available = (r) => r.seats - r.joined
const active = (r) => r.state === 'open' && Date.parse(r.departure) > Date.now()
const state = (r) =>
  r.state !== 'open' ? r.state : !active(r) ? 'departed' : r.owner ? 'Hosting' : r.mine || 'Open'
function Stop({ id, value, set, required = false }) {
  return (
    <label>
      <span>
        <MapPin />
        {id === 'from' ? 'Leaving from' : 'Going to'}
      </span>
      <select required={required} value={value} onChange={(e) => set(id, e.target.value)}>
        <option value="">{required ? 'Choose stop' : 'Anywhere in Pune'}</option>
        {places.map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
    </label>
  )
}
function Offer({ me, save, busy }) {
  const [data, update] = useState({ from: '', to: '', type: 'Carpool' })
  const [map, showMap] = useState(false)
  const set = (k, v) => update({ ...data, [k]: v })
  function submit(e) {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget))
    save({
      ...data,
      departure: new Date(form.departure + ':00+05:30').toISOString(),
      seats: +form.seats,
      fare: Math.round(Number(form.fare) * 100),
      women: !!form.women,
      meeting: form.meeting,
    })
  }
  return (
    <form onSubmit={submit}>
      <div className="seg">
        {['Carpool', 'Shared cab'].map((t) => (
          <button
            type="button"
            key={t}
            className={data.type === t ? 'on' : ''}
            onClick={() => set('type', t)}
          >
            {t}
          </button>
        ))}
      </div>
      <small>
        {data.type === 'Carpool'
          ? 'Drive your own vehicle and share the cost.'
          : 'Coordinate a cab with others. Book the cab separately.'}
      </small>
      <div className="pair">
        {['from', 'to'].map((k) => (
          <Stop key={k} id={k} value={data[k]} set={set} required />
        ))}
      </div>
      <button type="button" className="mapToggle" onClick={() => showMap(!map)}>
        <MapPin />
        {map ? 'Hide stop map' : 'Choose stops on the map'}
      </button>
      {map && <StopMap from={data.from} to={data.to} onPick={set} />}
      <label>
        Meeting point · confirmed riders only
        <input
          name="meeting"
          placeholder="Public landmark or gate"
          required
          minLength={3}
          maxLength={100}
        />
      </label>
      <label>
        Departure (IST)
        <input
          type="datetime-local"
          name="departure"
          defaultValue={localISO(Date.now() + 86400000).slice(0, 11) + '08:30'}
          required
          min={localISO(Date.now())}
        />
      </label>
      <div className="pair">
        <label>
          Available seats
          <input name="seats" type="number" min="1" max="5" required defaultValue="2" />
        </label>
        <label>
          Total trip cost (₹)
          <input name="fare" type="number" min="1" max="10000" step=".01" required placeholder="300" />
        </label>
      </div>
      {me.woman && (
        <label className="check">
          <input type="checkbox" name="women" /> Women only (self-declared)
        </label>
      )}
      <small>Split equally with confirmed riders, including you. No payments are collected.</small>
      <button className="primary" disabled={busy}>
        Publish ride <ArrowRight />
      </button>
    </form>
  )
}
function Summary({ r }) {
  return (
    <>
      <div className="row">
        <div className="person">
          <Avatar name={r.name} />
          <div>
            <b>{r.name}</b>
            <small>
              {r.type}
              {r.women ? ' · Women only' : ''}
            </small>
          </div>
        </div>
        <div className="price">
          {cash(r.share ?? Math.ceil(r.fare / (r.seats + 1)))}
          <small>{r.share != null ? 'your share' : 'approx. if full'}</small>
        </div>
      </div>
      <div className="path">
        <span>{r.from}</span>
        <ArrowRight />
        <span>{r.to}</span>
      </div>
      <div className="meta">
        <span>
          <Clock3 />
          {when(r.departure)}
        </span>
        <span>
          <Users />
          {available(r)} of {r.seats} free
        </span>
      </div>
    </>
  )
}
function Details({ r, act, busy }) {
  const respond = (action, who) => () => act(action, who)
  const canJoin = !r.owner && (!r.mine || r.mine === 'withdrawn') && active(r) && available(r) > 0
  const pending = r.requests.filter((q) => q.state === 'pending')
  const yes = r.requests.filter((q) => q.state === 'accepted')
  return (
    <div className="detail">
      <Summary r={r} />
      <p className="badge">{state(r)}</p>
      {r.meeting && (
        <p>
          <b>Meet at </b>
          {r.meeting}
        </p>
      )}
      <div className="bill">
        <div className="row">
          <span>Total trip cost</span>
          <b>{cash(r.fare)}</b>
        </div>
        {r.state !== 'cancelled' && (
          <div className="row">
            <span>
              {r.share !== null
                ? 'Your current share'
                : canJoin
                  ? 'Your share if accepted now'
                  : 'Current host share'}
            </span>
            <b>
              {cash(
                r.share ??
                  (canJoin ? split(r.fare, r.joined + 2).at(-1) : split(r.fare, r.joined + 1)[0]),
              )}
            </b>
          </div>
        )}
      </div>
      <small>
        Shares change with confirmed seats. Meet in a public place. No booking, payment or identity
        checks are performed here.{r.women ? ' Women-only access is self-declared.' : ''}
      </small>
      {r.owner && r.state !== 'cancelled' && (
        <>
          <h3>Confirmed riders ({yes.length})</h3>
          {yes.map((q, i) => (
            <div key={q.member} className="row">
              {q.name} <b>{cash(split(r.fare, yes.length + 1)[i + 1])}</b>
            </div>
          ))}
          {active(r) &&
            pending.map((q) => (
              <div className="row request" key={q.member}>
                {q.name}
                <div>
                  <button disabled={busy} onClick={respond('decline', q.member)}>
                    Decline
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !available(r)}
                    onClick={respond('accept', q.member)}
                  >
                    Accept
                  </button>
                </div>
              </div>
            ))}
          {r.state === 'open' && (
            <div className="row">
              <button
                className="danger"
                disabled={busy}
                onClick={() => confirm('Cancel this ride for everyone?') && act('cancel')}
              >
                Cancel ride
              </button>
              {!active(r) && (
                <button className="primary" disabled={busy} onClick={respond('complete')}>
                  Mark complete
                </button>
              )}
            </div>
          )}
        </>
      )}
      {canJoin && (
        <button className="primary" disabled={busy} onClick={respond('request')}>
          Request a seat <ArrowRight />
        </button>
      )}
      {active(r) && ['accepted', 'pending'].includes(r.mine) && (
        <button
          className="danger"
          disabled={busy}
          onClick={() => confirm('Withdraw from this ride?') && act('withdraw')}
        >
          Withdraw request
        </button>
      )}
    </div>
  )
}

export { Stop, Offer, Summary, Details, cash, active, available, state }
