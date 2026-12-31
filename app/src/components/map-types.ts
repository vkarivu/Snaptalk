import type { ReactElement } from 'react';
import type { Bounds } from '@/lib/types';

export interface Pin { id: string; lat: number; lng: number; label: string; node: ReactElement }
export interface MapProps {
  start: { lat: number; lng: number; zoom: number };
  /** Change the object to move the map there. */
  target: { lat: number; lng: number; zoom: number } | null;
  pins: Pin[];
  me: { lat: number; lng: number } | null;
  /** Height of the status bar when the map lies under it. */
  top?: number;
  onMove(bounds: Bounds, zoom: number): void;
  onPin(id: string): void;
}
/** Free map based on OpenStreetMap, with no key. Swap it with EXPO_PUBLIC_MAP_STYLE. */
export const MAP_STYLE = process.env.EXPO_PUBLIC_MAP_STYLE ?? 'https://tiles.openfreemap.org/styles/positron';
