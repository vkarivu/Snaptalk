import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { color, font } from '@/lib/theme';

/** Examples of what people post. No company, team or artist names: app stores can read those as a partnership.
 * Specific, so it is clear who would join. Short enough for one line on a small phone. */
const HINTS = [
  'Coding job interview, in the lobby',
  'H1B visa interview, 10 AM slot',
  'Flight to Chicago delayed 2 hours',
  'Concert tonight, Gate C queue',
  'CS 101 first day, Room 204',
  'Jury duty, waiting in Room 3',
  'DMV road test at 11:30',
  'Basketball game, Section 112',
  'Tech conference keynote, Hall B',
  'Train 507 stuck before the station',
  'Gas line, 20 min wait',
  'Phone launch line, second block',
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
