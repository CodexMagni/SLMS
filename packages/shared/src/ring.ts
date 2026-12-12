/** Geometry for the school-year ring, drawn in a 240 by 240 box. A fraction of 0 is the top. */
export const RING = { center: 120, radius: 92 }

export function ringPoint(fraction: number, radius = RING.radius): [number, number] {
  const a = fraction * 2 * Math.PI - Math.PI / 2
  return [RING.center + radius * Math.cos(a), RING.center + radius * Math.sin(a)]
}

export function ringArc(from: number, to: number) {
  const [x1, y1] = ringPoint(from), [x2, y2] = ringPoint(to)
  return `M${x1} ${y1}A${RING.radius} ${RING.radius} 0 ${to - from > 0.5 ? 1 : 0} 1 ${x2} ${y2}`
}
