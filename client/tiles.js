export function watchTiles(layer, usable, fallback, schedule = setTimeout, cancel = clearTimeout) {
  let active = true, errors = false
  const events = {
    loading() { errors = false },
    tileerror() { errors = true },
    load() {
      if (!active) return
      if (usable()) cancel(timer)
      else if (errors) abandon()
    },
  }
  const timer = schedule(() => {
    if (active && !usable()) abandon()
  }, 10000)
  function stop() {
    active = false
    cancel(timer)
    layer.off(events)
  }
  function abandon() {
    stop()
    fallback()
  }
  layer.on(events)
  return stop
}
