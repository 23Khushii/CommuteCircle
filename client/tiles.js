export function watchTiles(layer, usable, fallback, schedule = setTimeout, cancel = clearTimeout) {
  let active = true, timer, cycle
  const events = { loading: begin, remove: stop }
  function clearCycle() {
    if (!cycle) return
    cancel(timer)
    layer.off(cycle)
    cycle = undefined
  }
  function begin() {
    if (!active) return
    clearCycle()
    let errors = false
    const tiles = new WeakSet()
    const current = {
      tileloadstart({ tile }) { tiles.add(tile) },
      tileerror(event) {
        if (!event?.tile || tiles.has(event.tile)) errors = true
      },
      load() {
        if (cycle !== current || layer.isLoading?.()) return
        if (usable()) clearCycle()
        else if (errors) abandon()
      },
    }
    cycle = current
    layer.on(current)
    timer = schedule(() => {
      if (cycle === current && !usable()) abandon()
    }, 10000)
  }
  function stop() {
    if (!active) return
    active = false
    clearCycle()
    layer.off(events)
  }
  function abandon() {
    stop()
    fallback()
  }
  layer.on(events)
  begin()
  return stop
}
