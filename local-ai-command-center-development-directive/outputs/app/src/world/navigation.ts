export interface Point {
  x: number;
  z: number;
}
export type Walkable = (x: number, z: number) => boolean;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
function clearSegment(from: Point, to: Point, walkable: Walkable) {
  const steps = Math.max(1, Math.ceil(distance(from, to) / 0.3));
  for (let i = 1; i <= steps; i++)
    if (!walkable(from.x + ((to.x - from.x) * i) / steps, from.z + ((to.z - from.z) * i) / steps))
      return false;
  return true;
}
// A* on a walkable one-unit grid, followed by line-of-sight waypoint simplification.
export function route(from: Point, to: Point, walkable: Walkable): Point[] {
  if (!walkable(to.x, to.z)) return [];
  if (clearSegment(from, to, walkable)) return [to];
  const nearest = (p: Point) => {
    const candidates: Point[] = [];
    for (let x = Math.round(p.x) - 1; x <= Math.round(p.x) + 1; x++)
      for (let z = Math.round(p.z) - 1; z <= Math.round(p.z) + 1; z++)
        if (walkable(x, z) && clearSegment(p, { x, z }, walkable)) candidates.push({ x, z });
    return candidates.sort((a, b) => distance(a, p) - distance(b, p))[0];
  };
  const start = nearest(from),
    end = nearest(to);
  if (!start || !end) return [];
  const key = (p: Point) => `${p.x},${p.z}`;
  const open = [{ point: start, cost: 0, score: distance(start, end), path: [start] }];
  const best = new Map([[key(start), 0]]);
  while (open.length) {
    open.sort((a, b) => b.score - a.score);
    const current = open.pop()!;
    if (key(current.point) === key(end)) {
      const raw = [...current.path, to],
        result: Point[] = [];
      let anchor = from;
      while (raw.length) {
        let index = raw.length - 1;
        while (index > 0 && !clearSegment(anchor, raw[index], walkable)) index--;
        anchor = raw[index];
        result.push(anchor);
        raw.splice(0, index + 1);
      }
      return result;
    }
    for (const dx of [-1, 0, 1])
      for (const dz of [-1, 0, 1]) {
        if (!dx && !dz) continue;
        const point = { x: current.point.x + dx, z: current.point.z + dz },
          cost = current.cost + Math.hypot(dx, dz);
        if (
          cost >= (best.get(key(point)) ?? Infinity) ||
          !clearSegment(current.point, point, walkable)
        )
          continue;
        best.set(key(point), cost);
        open.push({
          point,
          cost,
          score: cost + distance(point, end),
          path: [...current.path, point],
        });
      }
  }
  return [];
}
