import { Camera, Map as NativeMap, Marker, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { color } from '@/lib/theme';
import { MAP_STYLE, type MapProps } from './map-types';

export function MapView({ start, target, pins, me, onMove, onPin }: MapProps) {
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const resized = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Asking for the area before the native map exists crashes the whole Android app, and no catch can stop that.
  const ready = useRef(false);
  const move = useRef(onMove);
  move.current = onMove;
  useEffect(() => () => clearTimeout(resized.current), []);
  // The phone maps may not report a move when only their size changes, but a taller map shows a larger area.
  const onLayout = () => {
    clearTimeout(resized.current);
    resized.current = setTimeout(async () => {
      // Until the first report below there is nothing to correct: that report already uses the current size.
      if (!ready.current || !map.current) return;
      try {
        const [[west, south, east, north], zoom] = await Promise.all([map.current.getBounds(), map.current.getZoom()]);
        move.current({ west, south, east, north }, zoom, false);
      } catch {
        // The map is gone, for example because the person left this screen.
      }
    }, 250);
  };
  // Android silently ignores a move that comes before the map style has loaded, so keep it until then.
  // An iPhone can move as soon as the camera exists, and so still works when the map pictures cannot be loaded.
  const styled = useRef(false);
  const waiting = useRef<MapProps['target']>(null);
  const fly = (to: NonNullable<MapProps['target']>) =>
    camera.current?.flyTo({ center: [to.lng, to.lat], zoom: to.zoom, duration: 700 });
  useEffect(() => {
    if (!target) return;
    if (styled.current || (Platform.OS === 'ios' && camera.current)) fly(target);
    else waiting.current = target;
  }, [target]);
  // Both phone maps add the status bar height to these positions by themselves.
  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout}>
      <NativeMap
        ref={map}
        style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} attribution logoPosition={{ top: 8, left: 8 }} compassPosition={{ top: 8, right: 8 }}
        onDidFinishLoadingStyle={() => {
          styled.current = true;
          if (waiting.current) fly(waiting.current);
          waiting.current = null;
        }}
        onRegionDidChange={(e) => {
          ready.current = true;
          const { bounds: [west, south, east, north], zoom, userInteraction } = e.nativeEvent;
          onMove({ west, south, east, north }, zoom, userInteraction);
        }}
      >
        <Camera ref={camera} initialViewState={{ center: [start.lng, start.lat], zoom: start.zoom }} />
        {me && (
          <Marker id="me" lngLat={[me.lng, me.lat]}>
            <View accessibilityLabel="You are here" style={s.me} />
          </Marker>
        )}
        {pins.map((p) => (
          <Marker key={p.id} id={p.id} lngLat={[p.lng, p.lat]} onPress={() => onPin(p.id)}>
            <View accessible accessibilityRole="button" accessibilityLabel={p.label}>{p.node}</View>
          </Marker>
        ))}
      </NativeMap>
    </View>
  );
}
const s = StyleSheet.create({
  me: { width: 18, height: 18, borderRadius: 9, backgroundColor: color.ink, borderWidth: 3, borderColor: '#fff' },
});
