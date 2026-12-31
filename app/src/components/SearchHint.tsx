import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { color, font } from '@/lib/theme';

/** Examples of what people post: specific, so it is clear who would join. Short enough for one line on a small phone. */
const HINTS = [
  'Amazon SDE interview today, virtual',
  'H1B visa interview, 10 AM slot',
  'UA 482 to Chicago delayed 2 hours',
  'Coldplay concert, Gate C queue',
  'CS 101 first day, Room 204',
  'Google onsite interview, lunch break',
  'DMV road test at 11:30',
  'Lakers vs Warriors, Section 112',
  'AWS re:Invent keynote, Hall B',
  'Caltrain 507 stuck at Palo Alto',
  'Costco gas line, 20 min wait',
  'iPhone launch line, Apple Store',
];
const HOLD = 2600;
const FADE = 350;

/** Stands in for the search box's placeholder: a message appears, fades away, and the next one takes its place. */
export function SearchHint() {
  const [index, setIndex] = useState(() => Math.floor(Math.random() * HINTS.length));
  const [still, setStill] = useState(false);
  const small = useWindowDimensions().width < 360;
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
    <Animated.Text aria-hidden numberOfLines={1} style={[s.hint, small && { fontSize: 14 }, { opacity }]}>{HINTS[index]}</Animated.Text>
  );
}
const s = StyleSheet.create({
  hint: { position: 'absolute', left: 0, right: 0, fontFamily: font.body, fontSize: 16, lineHeight: 22, color: color.muted, pointerEvents: 'none' },
});
