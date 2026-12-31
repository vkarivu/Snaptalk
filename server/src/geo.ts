import { createHmac } from 'node:crypto';

export interface Point { lat: number; lng: number }

const CELL_DEG = 0.002; // about 220 m

export function distanceMeters(a: Point, b: Point): number {
  const r = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function cell(p: Point) {
  const row = Math.floor(Math.min(89.9, Math.max(-89.9, p.lat)) / CELL_DEG);
  const lat = row * CELL_DEG;
  const width = CELL_DEG / Math.max(0.01, Math.cos(((lat + CELL_DEG / 2) * Math.PI) / 180));
  const col = Math.floor(p.lng / width);
  return { row, col, lat, lng: col * width, width };
}

const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;

/** The middle of the ~220 m square that contains the point. */
export function cellCenter(p: Point): Point {
  const c = cell(p);
  return { lat: c.lat + CELL_DEG / 2, lng: wrap(c.lng + c.width / 2) };
}

/**
 * The pin that other people see: a spot inside the ~220 m square, picked from a secret and not
 * from where the person really stands. The same person in the same square always gets the same
 * spot, so posting again reveals nothing more.
 */
export function approximatePin(p: Point, userId: string, secret: string): Point {
  const c = cell(p);
  const h = createHmac('sha256', secret).update(`${userId}:${c.row}:${c.col}`).digest();
  return {
    lat: c.lat + (h.readUInt32BE(0) / 2 ** 32) * CELL_DEG,
    lng: wrap(c.lng + (h.readUInt32BE(4) / 2 ** 32) * c.width),
  };
}
