import { Camera, Map as NativeMap, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { color } from '@/lib/theme';
import { MAP_STYLE, type MapProps } from './map-types';

export function MapView({ start, target, pins, me, top = 0, onMove, onPin }: MapProps) {
  const camera = useRef<CameraRef>(null);
  // The iPhone map leaves room for the status bar by itself.
  const edge = 8 + (Platform.OS === 'ios' ? 0 : top);
  useEffect(() => {
    if (target) camera.current?.flyTo({ center: [target.lng, target.lat], zoom: target.zoom, duration: 700 });
  }, [target]);
  return (
    <NativeMap
      style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} attribution logoPosition={{ top: edge, left: 8 }} compassPosition={{ top: edge, right: 8 }}
      onRegionDidChange={(e) => {
        const { bounds: [west, south, east, north], zoom } = e.nativeEvent;
        onMove({ west, south, east, north }, zoom);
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
  );
}
const s = StyleSheet.create({
  me: { width: 18, height: 18, borderRadius: 9, backgroundColor: color.ink, borderWidth: 3, borderColor: '#fff' },
});
