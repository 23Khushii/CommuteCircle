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
