import 'maplibre-gl/dist/maplibre-gl.css';
import { Map as WebMap, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { color } from '@/lib/theme';
import { MAP_STYLE, type MapProps, type Pin } from './map-types';

setWorkerUrl(new URL('/maplibre-gl-worker.mjs', window.location.origin).href);

export function MapView({ start, target, pins, me, onMove, onPin }: MapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<WebMap | null>(null);
  const [failed, setFailed] = useState(false);
  const move = useRef(onMove);
  move.current = onMove;

  useEffect(() => {
    let m: WebMap;
    try {
      m = new WebMap({ container: box.current!, style: MAP_STYLE, center: [start.lng, start.lat], zoom: start.zoom, attributionControl: { compact: true } });
    } catch {
      setFailed(true); // The browser has no WebGL. The list still works.
      return;
    }
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const tell = (e?: { originalEvent?: unknown }) => {
      const b = m.getBounds();
      const wrap = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;
      const world = b.getEast() - b.getWest() >= 360;
      move.current({
        west: world ? -180 : wrap(b.getWest()), east: world ? 180 : wrap(b.getEast()),
        south: Math.max(-90, b.getSouth()), north: Math.min(90, b.getNorth()),
      }, m.getZoom(), !!e?.originalEvent);
    };
    m.on('moveend', tell);
    const size = new ResizeObserver(() => m.resize());
    size.observe(box.current!);
    tell();
    setMap(m);
    return () => {
      size.disconnect();
      m.remove();
    };
    // The start position only matters once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (target) map?.flyTo({ center: [target.lng, target.lat], zoom: target.zoom, duration: 700 });
  }, [map, target]);

  return (
    <div style={{ position: 'absolute', inset: 0, background: '#E4E8F0' }}>
      <div ref={box} style={{ position: 'absolute', inset: 0 }} />
      {failed && <p style={{ position: 'absolute', inset: 0, margin: 24, color: color.muted, fontFamily: 'Figtree_500Medium' }}>This browser cannot show the map. You can still use the list.</p>}
      {map && me && (
        <WebPin map={map} pin={{ id: 'me', ...me, label: 'You are here', node: <div style={{ width: 12, height: 12, borderRadius: 9, background: color.ink, border: '3px solid #fff', boxShadow: '0 0 0 1px ' + color.line }} /> }} />
      )}
      {map && pins.map((p) => <WebPin key={p.id} map={map} pin={p} onPress={() => onPin(p.id)} />)}
    </div>
  );
}

function WebPin({ map, pin, onPress }: { map: WebMap; pin: Pin; onPress?(): void }) {
  const [el] = useState(() => document.createElement('div'));
  const marker = useRef<Marker | null>(null);
  useEffect(() => {
    marker.current = new Marker({ element: el }).setLngLat([pin.lng, pin.lat]).addTo(map);
    return () => { marker.current?.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, el]);
  useEffect(() => { marker.current?.setLngLat([pin.lng, pin.lat]); }, [pin.lat, pin.lng]);
  return createPortal(
    onPress ? (
      <button type="button" aria-label={pin.label} onClick={(e) => { e.stopPropagation(); onPress(); }}
        style={{ all: 'unset', cursor: 'pointer', display: 'block', borderRadius: 999, outline: 'revert' }}>
        {pin.node}
      </button>
    ) : <div role="img" aria-label={pin.label}>{pin.node}</div>,
    el,
  );
}
