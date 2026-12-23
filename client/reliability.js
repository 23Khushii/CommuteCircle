export async function request(path, body, controller, fetcher = fetch, deadline = 15000) {
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), deadline)
  try {
    const res = await fetcher('/api' + path, {
      signal: controller.signal,
      ...(body && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Commute': '1' },
        body: JSON.stringify(body),
      }),
    })
    const value = await res.json().catch(() => null)
    if (!res.ok) throw Object.assign(new Error(value?.error || 'Request failed'), { status: res.status })
    if (!value || typeof value !== 'object') throw new Error('Invalid server response')
    return value
  } finally {
    clearTimeout(timer)
  }
}

export function session(update, {
  api = request, events = window, schedule = setTimeout, cancel = clearTimeout,
} = {}) {
  let configured = false, signedIn = false, stopped = false
  let pending = '', uncertain = false
  function block(reason, unknown = false) {
    pending = reason
    uncertain = unknown
    update({ blocked: Boolean(reason || unknown), uncertain: unknown, canReview: unknown && !reason })
  }
  function review() {
    if (uncertain && !pending) block('')
  }
  let read, write, timer, failures = 0
  function invalidate() {
    cancel(timer)
    read?.controller.abort()
    read = undefined
  }
  function expire() {
    invalidate()
    block('')
    signedIn = false
    failures = 0
    events.removeEventListener('online', load)
    update({ data: null, error: '', msg: '' })
  }
  function login() {
    signedIn = true
    events.addEventListener('online', load)
  }
  function poll() {
    cancel(timer)
    if (signedIn && !stopped && events.navigator?.onLine !== false)
      timer = schedule(() => events.navigator?.onLine !== false && load(), 20000 * 2 ** failures)
  }
  function load() {
    if (stopped || write || (configured && !signedIn)) return
    if (read) return read.promise
    cancel(timer)
    const active = { controller: new AbortController() }
    read = active
    active.promise = refresh(active)
    return active.promise
  }
  async function refresh(active) {
    try {
      if (!configured) {
        const config = await api('/config', undefined, active.controller)
        if (read !== active) return
        if (typeof config.hasSession !== 'boolean') throw new Error('Invalid configuration')
        configured = true
        update({ config })
        if (!config.hasSession) return expire()
        login()
      }
      const data = await api('/trips', undefined, active.controller)
      if (read !== active) return
      if (!data.me || !Array.isArray(data.rides)) throw new Error('Invalid trips')
      failures = 0
      block('', uncertain)
      update({ data, error: '' })
    } catch (error) {
      if (read !== active) return
      if (signedIn && error.status === 401) return expire()
      failures = Math.min(2, failures + 1)
      update({ error: pending ? pending + ' Refresh failed.' : configured ? 'Could not refresh rides.' : 'Could not load configuration.' })
    } finally {
      if (read === active) {
        read = undefined
        poll()
      }
    }
  }
  async function run(path, body, done, message) {
    const ride = path.startsWith('/trips')
    if (stopped || write || (ride && (!signedIn || pending || uncertain))) return
    invalidate()
    const active = new AbortController()
    write = active
    update({ busy: true, msg: '' })
    let sync = false
    try {
      const value = await api(path, body, active)
      if (write !== active) return
      if (ride) {
        if (!value?.id || !value.from || !value.to || !value.name || !value.departure ||
            !value.type || !value.state || !Number.isFinite(value.fare) || !value.seats ||
            !Array.isArray(value.requests) ||
            (path !== '/trips' && path !== '/trips/' + value.id))
          throw new Error('Incomplete ride response')
        block(path === '/trips' ? 'Ride published.' : 'Ride updated.')
        update(({ data }) => {
          const rides = data.rides.slice()
          const index = rides.findIndex((r) => r.id === value.id)
          if (index < 0) rides.unshift(value)
          else rides[index] = value
          return { data: { ...data, rides }, error: '' }
        })
      }
      if (path === '/logout') expire()
      else if (path !== '/code' && !value.profileRequired) {
        if (!signedIn) {
          login()
          update({ data: undefined, error: '' })
        }
        sync = true
      }
      done?.(value)
      if (message) update({ msg: message })
    } catch (error) {
      if (write !== active) return
      if (signedIn && error.status === 401) return expire()
      sync = signedIn && error.status === 409
      if (ride && (!error.status || error.status >= 500 || error.status === 408)) {
        if (['withdraw', 'cancel', 'complete'].includes(body.action)) {
          update(({ data }) => {
            const rides = data.rides.map((ride) => {
              if (path !== '/trips/' + ride.id) return ride
              const { meeting, ...redacted } = ride
              return redacted
            })
            return { data: { ...data, rides } }
          })
        }
        block('Couldn’t confirm the change.', true)
        sync = true
      } else {
        if (sync) block('Data changed.')
        update({ msg: error.message })
      }
    } finally {
      if (write === active) {
        write = undefined
        update({ busy: false })
        if (sync) await load()
        else poll()
      }
    }
  }
  return {
    start: load, load, run, review,
    stop() {
      stopped = true
      invalidate()
      write?.abort()
      write = undefined
      events.removeEventListener('online', load)
    },
  }
}
