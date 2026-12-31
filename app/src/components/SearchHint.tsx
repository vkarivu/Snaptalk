import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet } from 'react-native';
import { color, font } from '@/lib/theme';

/** Examples of what people post. Short enough for one line on a small phone. */
const HINTS = [
  'Waiting for my visa interview',
  'Flight delayed, who else?',
  'In the concert queue',
  'First day at college',
  'Hospital waiting room',
  'Watching the match tonight',
  'Stuck in traffic here',
  'Job interview at 3',
  'Train is late again',
  'Here for the conference',
  'Morning run in the park',
  'Food festival today',
];
const HOLD = 2600;
const FADE = 350;

/** Stands in for the search box's placeholder: a message appears, fades away, and the next one takes its place. */
export function SearchHint() {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * HINTS.length));
  const [still, setStill] = useState(false);
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setStill, () => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);
  useEffect(() => {
    const next = () => setIndex((i) => (i + 1) % HINTS.length);
    const fade = (toValue: number) => Animated.timing(opacity, { toValue, duration: FADE, useNativeDriver: Platform.OS !== 'web' });
    if (still) opacity.setValue(1);
    else fade(1).start();
    const timer = setTimeout(() => {
      if (still) next();
      else fade(0).start(({ finished }) => { if (finished) next(); });
    }, FADE + HOLD);
    return () => { clearTimeout(timer); opacity.stopAnimation(); };
  }, [index, still, opacity]);

  // Hidden from screen readers, because the search box already has a fixed label.
  return (
    <Animated.Text aria-hidden numberOfLines={1} style={[s.hint, { opacity }]}>{HINTS[index]}</Animated.Text>
  );
}
const s = StyleSheet.create({
  hint: { position: 'absolute', left: 0, right: 0, fontFamily: font.body, fontSize: 16, lineHeight: 22, color: color.muted, pointerEvents: 'none' },
});
