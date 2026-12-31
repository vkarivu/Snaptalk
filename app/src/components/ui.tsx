import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator, Image, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { fileUrl } from '@/lib/api';
import { useSession } from '@/lib/session';
import { color, font } from '@/lib/theme';
import type { User } from '@/lib/types';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export const Icon = ({ name, size = 22, tint = color.ink }: { name: IconName; size?: number; tint?: string }) => (
  <Ionicons name={name} size={size} color={tint} />
);

const kinds = {
  title: { fontFamily: font.title, fontSize: 26, lineHeight: 32, color: color.ink },
  heading: { fontFamily: font.strong, fontSize: 18, lineHeight: 24, color: color.ink },
  strong: { fontFamily: font.strong, fontSize: 16, lineHeight: 22, color: color.ink },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 23, color: color.ink },
  small: { fontFamily: font.body, fontSize: 14, lineHeight: 19, color: color.muted },
  error: { fontFamily: font.body, fontSize: 15, lineHeight: 21, color: color.danger },
} as const;
export const T = ({ kind = 'body', style, ...p }: TextProps & { kind?: keyof typeof kinds }) => (
  <Text {...p} style={[kinds[kind], style]} accessibilityRole={kind === 'title' ? 'header' : p.accessibilityRole} />
);

export function Button({ label, onPress, kind = 'primary', icon, busy, disabled, style }: {
  label: string; onPress(): void; kind?: 'primary' | 'plain' | 'danger'; icon?: IconName; busy?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const fg = kind === 'danger' ? color.danger : color.ink;
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [
        s.button, kind === 'primary' ? s.primary : s.plain, (pressed || disabled) && { opacity: disabled ? 0.45 : 0.75 }, style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : (
        <>
          {icon && <Icon name={icon} size={20} tint={fg} />}
          <Text style={{ fontFamily: font.strong, fontSize: 16, color: fg }}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

export const IconButton = ({ name, label, onPress, style }: { name: IconName; label: string; onPress(): void; style?: StyleProp<ViewStyle> }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4}
    style={({ pressed }) => [s.iconButton, pressed && { opacity: 0.6 }, style]}>
    <Icon name={name} />
  </Pressable>
);

export function Field({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T kind="strong">{label}</T>
      <TextInput
        accessibilityLabel={label} placeholderTextColor={color.muted} {...p}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[s.input, focused && s.inputFocused, p.multiline && { minHeight: 96, textAlignVertical: 'top' }]}
      />
      {hint && <T kind="small">{hint}</T>}
    </View>
  );
}

/** A picture with a ring that empties as the person's post runs out of time. */
export function Avatar({ user, size = 44, left }: { user: Pick<User, 'name' | 'avatar'>; size?: number; left?: number }) {
  const [broken, setBroken] = useState<string | null>(null);
  const ring = left !== undefined ? 3.5 : 0;
  const inner = size - (ring ? ring * 2 + 3 : 0);
  const r = (size - ring) / 2;
  const round = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: ring ? color.surface : undefined, alignItems: 'center', justifyContent: 'center' }}>
      {left !== undefined && (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.line} strokeWidth={ring} fill="none" />
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.accent} strokeWidth={ring} fill="none"
            strokeDasharray={`${round * Math.min(1, Math.max(0, left))} ${round}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        </Svg>
      )}
      {user.avatar && broken !== user.avatar ? (
        <Image source={{ uri: fileUrl(user.avatar) }} onError={() => setBroken(user.avatar)} accessibilityIgnoresInvertColors
          style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: color.wash }} />
      ) : (
        <View style={{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: color.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontFamily: font.strong, fontSize: inner * 0.42 }}>
            {(Array.from(user.name.trim())[0] ?? '?').toUpperCase()}
          </Text>
        </View>
      )}
    </View>
  );
}
export function useLeft() {
  const { config } = useSession();
  const life = (config?.lifetimeHours ?? 24) * 3600_000;
  return (expiresAt: string, now: number) => (Date.parse(expiresAt) - now) / life;
}

export function TopBar({ title, sub, left, right, fallback = '/', onBack, modal }: {
  title: string; sub?: string; left?: ReactNode; right?: ReactNode; fallback?: '/' | '/chats' | '/me'; onBack?(): void;
  /** The screen opens as a card, which on an iPhone already starts below the status bar. */
  modal?: boolean;
}) {
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  return (
    <View style={[s.topBar, { paddingTop: modal && Platform.OS === 'ios' ? 16 : top + 8 }]}>
      <IconButton name="chevron-back" label="Back" onPress={() => onBack ? onBack() : (router.canGoBack() ? router.back() : router.replace(fallback))} />
      {left}
      <View style={{ flex: 1 }}>
        <T kind="heading" numberOfLines={1} accessibilityRole="header">{title}</T>
        {sub && <T kind="small" numberOfLines={1}>{sub}</T>}
      </View>
      {right}
    </View>
  );
}

export interface SheetAction { label: string; icon?: IconName; danger?: boolean; onPress(): void }
/** Works the same on phones and in the browser, where the system alert does not exist. */
export function Sheet({ open, title, text, actions, onClose }: {
  open: boolean; title: string; text?: string; actions: SheetAction[]; onClose(): void;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      {/* The background is a sibling, not a parent: VoiceOver cannot reach anything inside a button. */}
      <View style={s.scrim}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
        <View style={[s.sheet, { paddingBottom: bottom + 16 }]}>
          <T kind="heading">{title}</T>
          {text && <T style={{ color: color.muted }}>{text}</T>}
          <View style={{ height: 8 }} />
          {actions.map((a) => (
            <Pressable key={a.label} accessibilityRole="button" accessibilityLabel={a.label} onPress={a.onPress} style={({ pressed }) => [s.sheetRow, pressed && { backgroundColor: color.wash }]}>
              {a.icon && <Icon name={a.icon} tint={a.danger ? color.danger : color.ink} />}
              <T kind="strong" style={a.danger && { color: color.danger }}>{a.label}</T>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={onClose} style={s.sheetRow}><T style={{ color: color.muted }}>Cancel</T></Pressable>
        </View>
      </View>
    </Modal>
  );
}

export const Center = ({ children }: { children: ReactNode }) => <View style={s.center}>{children}</View>;
export const Loading = () => <Center><ActivityIndicator color={color.ink} size="large" /></Center>;

const s = StyleSheet.create({
  button: { minHeight: 48, paddingHorizontal: 20, borderRadius: 14, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: color.accent },
  plain: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  input: {
    fontFamily: font.body, fontSize: 16, color: color.ink, backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.line,
    borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, outlineStyle: 'none' as 'solid',
  },
  inputFocused: { borderColor: color.ink },
  topBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingBottom: 8, backgroundColor: color.surface, borderBottomWidth: 1, borderBottomColor: color.line },
  scrim: { flex: 1, backgroundColor: color.scrim, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, backgroundColor: color.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
  sheetRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 10, paddingHorizontal: 4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
});
