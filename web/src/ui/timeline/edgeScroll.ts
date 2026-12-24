const EDGE = 56 // pixels beside an end in which the view starts to move
const SLOWEST = 200 // pixels a second
const FASTEST = 2400

/** How fast a view goes on, in pixels a second, when something is dragged to one of its ends; faster the further it is pulled. */
export function edgeSpeed(at: number, from: number, to: number): number {
  const edge = Math.min(EDGE, (to - from) / 4)
  const past = at > to - edge ? at - (to - edge) : at < from + edge ? at - (from + edge) : 0
  return past && Math.sign(past) * (SLOWEST + (FASTEST - SLOWEST) * Math.min(1, Math.abs(past) / (2 * edge)) ** 2)
}

/** Scrolls while something is held at an end of a view, also when the pointer rests there. `area` gives the part of the screen where the time is drawn. */
export function edgeScroll(view: () => HTMLElement, area: () => readonly [from: number, to: number]) {
  let frame = 0
  let last = 0
  let held: { x: number; again: () => void } | undefined
  function step(now: number) {
    const speed = held ? edgeSpeed(held.x, ...area()) : 0
    if (!held || !speed) return void (frame = 0)
    const box = view()
    const before = box.scrollLeft
    // At least a pixel, as a view may only stand on whole ones.
    const way = (speed * Math.min(50, last ? now - last : 16)) / 1000
    box.scrollLeft += Math.sign(way) * Math.max(1, Math.abs(way))
    last = now
    if (box.scrollLeft !== before) held.again()
    frame = requestAnimationFrame(step)
  }
  return {
    /** Tells where the pointer is; `again` is called whenever the view moved under it. */
    hold(x: number, again: () => void) {
      held = { x, again }
      if (frame) return
      last = 0
      frame = requestAnimationFrame(step)
    },
    release() {
      held = undefined
      cancelAnimationFrame(frame)
      frame = 0
    },
  }
}
