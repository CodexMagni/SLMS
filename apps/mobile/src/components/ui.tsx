import type { ReactNode } from 'react'
import { Pressable, ScrollView, Text, TextInput, View, type TextInputProps, type TextProps, type ViewProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { statusLabels, statusTone, type ApplicationStatus } from '@slms/shared'
import { client, useClient } from '../lib/store'
import { font, useColors } from '../lib/theme'

const sizes = { small: 14, body: 16, heading: 19, title: 30, figure: 28 }
type TxtProps = TextProps & { size?: keyof typeof sizes; weight?: keyof typeof font; color?: string }
export function Txt({ size = 'body', weight = 'medium', color, style, ...props }: TxtProps) {
  const c = useColors()
  return <Text {...props} style={[{ fontFamily: font[weight], fontSize: sizes[size], lineHeight: Math.round(sizes[size] * 1.35), color: color ?? c.text }, style]} />
}
export const Muted = (props: TxtProps) => <Txt {...props} color={useColors().muted} />

/** A scrolling page with its title. `edges` is for pages outside the tab bar. */
export function Screen({ title, note, back, actions, children, edges = false }: { title: string; note?: string; back?: ReactNode; actions?: ReactNode; children: ReactNode; edges?: boolean }) {
  const c = useColors(), insets = useSafeAreaInsets()
  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, paddingBottom: (edges ? insets.bottom : 0) + 32, gap: 16, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
        {back ? <View style={{ marginLeft: -10 }}>{back}</View> : null}
        <View style={{ flex: 1 }}>
          <Txt size="title" weight="semibold" accessibilityRole="header">{title}</Txt>
          {note ? <Muted>{note}</Muted> : null}
        </View>
        {actions}
      </View>
      <Problem />
      {children}
    </ScrollView>
  )
}

export function Card({ style, ...props }: ViewProps) {
  const c = useColors()
  return <View {...props} style={[{ backgroundColor: c.surface, borderColor: c.line, borderWidth: 1, borderRadius: 20, padding: 16 }, style]} />
}

export function Button({ label, onPress, kind = 'primary', disabled, grow }: { label: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; grow?: boolean }) {
  const c = useColors()
  const look = disabled ? { bg: c.raised, fg: c.muted, border: c.raised }
    : { primary: { bg: c.ember, fg: c.onEmber, border: c.ember }, secondary: { bg: 'transparent', fg: c.text, border: c.control }, danger: { bg: 'transparent', fg: c.bad, border: c.bad } }[kind]
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 50, paddingHorizontal: 20, borderRadius: 25, borderWidth: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: look.bg, borderColor: look.border, opacity: pressed ? 0.75 : 1, flex: grow ? 1 : undefined })}>
      <Txt weight="semibold" color={look.fg}>{label}</Txt>
    </Pressable>
  )
}

export function IconButton({ label, onPress, children }: { label: string; onPress: () => void; children: ReactNode }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>{children}</Pressable>
}

export type Tone = 'info' | 'good' | 'warn' | 'bad' | 'plain' | 'ember'
export function useTone(tone: Tone) {
  const c = useColors()
  return { info: [c.jacarandaSoft, c.jacarandaText], good: [c.goodSoft, c.good], warn: [c.warnSoft, c.warn], bad: [c.badSoft, c.bad], plain: [c.raised, c.text], ember: [c.emberSoft, c.emberText] }[tone] as [string, string]
}
export function Badge({ tone = 'plain', children }: { tone?: Tone; children: string }) {
  const [bg, fg] = useTone(tone)
  return <View style={{ backgroundColor: bg, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' }}><Txt size="small" weight="semibold" color={fg}>{children}</Txt></View>
}
export const StatusBadge = ({ status }: { status: ApplicationStatus }) => <Badge tone={statusTone[status]}>{statusLabels[status]}</Badge>

/** Single-choice pills, used for views, years, grades and attendance. */
export function Choice<T extends string | number>({ label, options, value, onChange, tone = 'info', fill }: { label: string; options: { value: T; label: string; tone?: Tone }[]; value: T | undefined; onChange: (v: T) => void; tone?: Tone; fill?: boolean }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: fill ? 'nowrap' : 'wrap', gap: fill ? 6 : 8 }}>
      {options.map((o) => <Pill key={o.value} label={o.label} tone={o.tone ?? tone} fill={fill} on={o.value === value} onPress={() => onChange(o.value)} />)}
    </View>
  )
}
function Pill({ label, on, tone, fill, onPress }: { label: string; on: boolean; tone: Tone; fill?: boolean; onPress: () => void }) {
  const c = useColors(), [bg, fg] = useTone(tone)
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={onPress}
      style={{ minHeight: 44, minWidth: 44, flex: fill ? 1 : undefined, paddingHorizontal: fill ? 2 : 14, borderRadius: 22, borderWidth: 1, borderColor: on ? fg : c.line, backgroundColor: on ? bg : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      <Txt weight="semibold" color={on ? fg : c.muted}>{label}</Txt>
    </Pressable>
  )
}

export function Field({ label, error, hint, style, ...props }: TextInputProps & { label: string; error?: string; hint?: string }) {
  const c = useColors()
  return (
    <View style={{ gap: 6 }}>
      <Txt weight="semibold">{label}</Txt>
      <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...props}
        style={[{ minHeight: 50, borderWidth: 1, borderColor: error ? c.bad : c.control, borderRadius: 14, paddingHorizontal: 14, backgroundColor: c.bg, color: c.text, fontFamily: font.medium, fontSize: 16 }, style]} />
      {error || hint ? <Txt size="small" color={error ? c.bad : c.muted}>{error ?? hint}</Txt> : null}
    </View>
  )
}

export function Row({ children, first = false }: { children: ReactNode; first?: boolean }) {
  const c = useColors()
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderColor: c.line }}>{children}</View>
}
export const Empty = ({ children }: { children: string }) => <Muted style={{ textAlign: 'center', paddingVertical: 20 }}>{children}</Muted>

/** The last problem from the server, until it is dismissed, and a note while a portal loads. */
function Problem() {
  const c = useColors(), { error, loading } = useClient()
  if (loading) return <Muted>Loading…</Muted>
  if (!error) return null
  return (
    <Pressable accessibilityRole="alert" accessibilityHint="Dismiss" onPress={client.clearError} style={{ backgroundColor: c.badSoft, borderRadius: 14, padding: 14 }}>
      <Txt color={c.bad}>{error}</Txt><Txt size="small" color={c.bad} weight="semibold">Tap to dismiss</Txt>
    </Pressable>
  )
}
