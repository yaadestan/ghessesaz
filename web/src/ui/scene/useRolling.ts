import { onScopeDispose, ref, watch } from 'vue'

const FULL_TURN = 360
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

/** Follows `target` along the road by rolling: whole turns, as many as the distance takes, so that it always lands upright. */
export function useRolling(target: () => number, turnLength: () => number, start: number) {
  const at = ref(start)
  const angle = ref(0)
  let frame = 0

  watch(target, (to) => {
    cancelAnimationFrame(frame)
    if (calm.matches) return void (at.value = to)
    const from = at.value
    const fromAngle = angle.value
    const distance = to - from
    const turns = Math.sign(distance) * Math.max(1, Math.round(Math.abs(distance) / turnLength()))
    const toAngle = (Math.round(fromAngle / FULL_TURN) - turns) * FULL_TURN
    const duration = Math.min(1600, 500 + Math.abs(distance) * 2600)
    const startedAt = performance.now()
    const step = (now: number) => {
      const share = ease(Math.min(1, (now - startedAt) / duration))
      at.value = from + distance * share
      angle.value = fromAngle + (toAngle - fromAngle) * share
      if (share < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }, { immediate: true })

  onScopeDispose(() => cancelAnimationFrame(frame))
  return { at, angle }
}
