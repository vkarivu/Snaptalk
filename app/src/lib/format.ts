import { useEffect, useState } from 'react';

export const distance = (m: number) =>
  m < 100 ? 'here' : m < 1000 ? `${Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(m < 10_000 ? 1 : 0)} km`;

export function timeLeft(expiresAt: string, now: number): string {
  const min = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 60_000));
  if (min < 60) return `${min} min left`;
  return `${Math.floor(min / 60)} h left`;
}
export const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);

/** A clock that ticks every 20 seconds, so countdowns move and expired messages leave the screen. */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
