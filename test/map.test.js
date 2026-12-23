import test from 'node:test'
import assert from 'node:assert/strict'
import { watchTiles } from '../client/tiles.js'

test('partial tiles survive, total failure and stalls fall back once', () => {
  for (const mode of ['partial', 'failed', 'stalled', 'removed']) {
    let timeout, count = 0, cleared = false
    const listeners = {}
    const layer = {
      on(events) { Object.assign(listeners, events) },
      off(events) { for (const key in events) delete listeners[key] },
    }
    const stop = watchTiles(layer, () => mode === 'partial', () => count++,
      (fn, ms) => { assert.equal(ms, 10000); timeout = fn }, () => { cleared = true })
    const late = listeners.load
    if (mode === 'removed') stop()
    if (mode === 'partial' || mode === 'failed') {
      listeners.tileerror()
      assert.equal(count, 0)
      listeners.load()
    }
    timeout()
    assert.equal(count, Number(mode === 'failed' || mode === 'stalled'))
    stop()
    late()
    assert.equal(count, Number(mode === 'failed' || mode === 'stalled'))
    assert.ok(cleared)
    assert.deepEqual(listeners, {})
  }
})

test('new tile cycles replace deadlines and ignore superseded events and timers', () => {
  const listeners = {}, timers = new Set()
  const layer = {
    on(events) { Object.assign(listeners, events) },
    off(events) { for (const key in events) delete listeners[key] },
  }
  let visible = true, failures = 0
  watchTiles(layer, () => visible, () => failures++, (fn, ms) => {
    assert.equal(ms, 10000)
    assert.equal(timers.size, 0)
    timers.add(fn)
    return fn
  }, fn => timers.delete(fn))
  listeners.loading()
  listeners.load()
  assert.equal(timers.size, 0)
  visible = false
  listeners.loading()
  const [oldTimer] = timers
  const oldLoad = listeners.load
  const tile = {}
  listeners.tileloadstart({ tile })
  listeners.tileerror({ tile })
  listeners.loading()
  const [deadline] = timers
  oldTimer()
  oldLoad()
  listeners.tileerror({ tile })
  listeners.load()
  assert.equal(failures, 0)
  assert.ok(timers.has(deadline))
  deadline()
  deadline()
  assert.equal(failures, 1)
  assert.equal(timers.size, 0)
  assert.deepEqual(listeners, {})
})
