export interface Cluster<P> { id: string; lat: number; lng: number; items: P[] }

const project = (lat: number, lng: number, zoom: number) => {
  const size = 512 * 2 ** zoom;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
};

/** Joins pins that would overlap on screen, so 100 people in one building stay readable. */
export function cluster<P extends { lat: number; lng: number }>(points: P[], zoom: number, id: (p: P) => string, gap = 46): Cluster<P>[] {
  const out: (Cluster<P> & { x: number; y: number })[] = [];
  for (const p of points) {
    const at = project(p.lat, p.lng, zoom);
    const near = out.find((c) => Math.hypot(c.x - at.x, c.y - at.y) < gap);
    if (near) near.items.push(p);
    else out.push({ id: id(p), lat: p.lat, lng: p.lng, items: [p], ...at });
  }
  return out;
}
