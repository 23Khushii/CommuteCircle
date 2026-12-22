import React, { useState } from 'react'
import { ArrowRight, ShieldCheck, ArrowUpRight } from 'lucide-react'
export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 44 44" width="39" height="39" aria-hidden="true">
        <rect width="44" height="44" rx="15" fill="#c4f660" />
        <path
          d="M32 15a12 12 0 1 0 1 13M28 19a7 7 0 1 0 0 7"
          fill="none"
          stroke="#103a35"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <circle cx="34" cy="21.6" r="2.5" fill="#103a35" />
      </svg>
      CommuteCircle
    </div>
  )
}
export const initials = (name) =>
  name
    .split(/ +/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
export function Avatar({ name }) {
  return <span className={'face tone' + (name.charCodeAt(0) % 4)}>{initials(name)}</span>
}
export default function Account({ config, run, busy }) {
  const [email, setEmail] = useState(''),
    [stage, setStage] = useState('email'),
    [profileToken, setProfileToken] = useState('')
  function commuter(m) {
    return (
      <button key={m.email} disabled={busy} onClick={() => run('/demo', { email: m.email })}>
        <Avatar name={m.name} />
        <div>{m.name}<small>{m.community}</small></div>
        <ArrowUpRight />
      </button>
    )
  }
  function reset() {
    setProfileToken('')
    setStage('email')
  }
  function submit(e) {
    e.preventDefault()
    const fields = Object.fromEntries(new FormData(e.currentTarget))
    if (stage === 'email') {
      run('/code', { email }, () => setStage('code'))
    } else if (stage === 'code') {
      run('/verify', { email, code: fields.code }, (result) => {
        if (result.profileRequired) {
          setProfileToken(result.profileToken)
          setStage('profile')
        }
      })
    } else {
      run('/profile', { profileToken, name: fields.name, woman: fields.woman === 'on' }, reset)
    }
  }
  return (
    <main className="login">
      <section className="intro">
        <Brand />
        <div>
          <span className="kicker">PUNE &nbsp; / &nbsp; COMMUNITY RIDES</span>
          <h1>
            Same way?
            <br />
            <em>Share the ride.</em>
          </h1>
          <p>Find people from your workplace or college to carpool with or split a cab across Pune.</p>
        </div>
        <svg className="illustration" viewBox="0 0 600 214" aria-hidden="true">
          <path
            d="M-5 165 Q85 57 185 140T360 107 T620 51"
            fill="none"
            stroke="#32675a"
            strokeWidth="54"
          />
          <path
            d="M-5 165 Q85 57 185 140T360 107 T620 51"
            fill="none"
            stroke="#b1cfbc"
            strokeWidth="2"
            strokeDasharray="14 12"
          />
          <g transform="translate(130 83) rotate(27)">
            <rect width="85" height="41" fill="#c4f660" rx="15" />
            <rect x="16" y="4" width="50" height="33" rx="10" fill="#143731" />
            <rect x="26" y="4" width="30" height="33" rx="4" fill="#c4f660" />
          </g>
          <circle cx="35" cy="130" r="12" stroke="#c4f660" strokeWidth="6" fill="#123f36" />
          <path d="M501 43Q450 -13 501 0Q550 -13 501 43" fill="#c4f660" />
          <circle cx="501" cy="10" r="7" fill="#123f36" />
        </svg>
      </section>
      <section className="entry">
        {config.demo ? (
          <>
            <span className="kicker">LOCAL DEMO</span>
            <h2>Choose a commuter</h2>
            <p>
              Try both sides of a trip. Request Isha’s ride as Anaya, then switch to Isha to approve it.
            </p>
            <div className="people">{config.demoMembers.filter((m) => !m.additional).map(commuter)}</div>
            <details className="morePeople">
              <summary>Additional demo hosts</summary>
              <div className="people">{config.demoMembers.filter((m) => m.additional).map(commuter)}</div>
            </details>
            <small>Fictional profiles · No email verification in demo mode</small>
          </>
        ) : (
          <form key={stage} onSubmit={submit}>
            <ShieldCheck size={36} />
            {stage === 'email' && (
              <>
                <h2>Join your circle</h2>
                <p>Use your work or college email. Approved domains include {config.domains.join(', ')}</p>
                <label>
                  Email address
                  <input type="email" required disabled={busy} value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
              </>
            )}
            {stage === 'code' && (
              <>
                <h2>Check your email</h2>
                <p>Enter the 6-digit code sent to {email}</p>
                <label>
                  Sign-in code
                  <input
                    name="code"
                    required
                    pattern="[0-9]{6}"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                  />
                </label>
              </>
            )}
            {stage === 'profile' && (
              <>
                <h2>Complete your profile</h2>
                <p>Email verified. You have five minutes to finish signing up.</p>
                <label>
                  Display name
                  <input required name="name" autoComplete="name" />
                </label>
                <label className="check">
                  <input type="checkbox" name="woman" /> I identify as a woman and want access to
                  women-only rides.
                </label>
              </>
            )}
            <button className="primary" disabled={busy}>
              {stage === 'email' ? 'Email me a code' : 'Continue'} <ArrowRight />
            </button>
            {stage !== 'email' && (
              <button type="button" disabled={busy} onClick={reset}>
                Start over
              </button>
            )}
            <small>Email confirms mailbox access only. Identity and gender are self-declared.</small>
          </form>
        )}
      </section>
    </main>
  )
}
