/**
 * SLMS colour scheme: "Jacaranda & Ember".
 * Jacaranda (the purple of an October street) carries structure and time.
 * Ember (the orange) is kept for the one thing to act on, and for "today".
 * Both apps read these tokens; nothing else in the code holds a hex value.
 */
export interface Palette {
  bg: string; surface: string; raised: string; line: string; control: string
  text: string; muted: string
  ember: string; onEmber: string; emberSoft: string; emberText: string
  jacaranda: string; jacarandaSoft: string; jacarandaText: string
  good: string; goodSoft: string; warn: string; warnSoft: string; bad: string; badSoft: string
  glow: string
}

export const palettes: Record<'dark' | 'light', Palette> = {
  dark: {
    bg: '#0D0A10', surface: '#16121B', raised: '#211A29', line: '#31283B', control: '#7C6E8A',
    text: '#F5F0F8', muted: '#AEA3B9',
    ember: '#F2702A', onEmber: '#1C0B02', emberSoft: '#3A1D0F', emberText: '#FF9A62',
    jacaranda: '#9A7BE0', jacarandaSoft: '#2C2240', jacarandaText: '#C9B3F7',
    good: '#5CC9A0', goodSoft: '#12302A', warn: '#E9B949', warnSoft: '#352A10', bad: '#FF8A8A', badSoft: '#3D1620',
    glow: '#4A2338',
  },
  light: {
    bg: '#F6F2F8', surface: '#FFFFFF', raised: '#EFE9F3', line: '#DDD3E5', control: '#867794',
    text: '#1D1524', muted: '#64586F',
    ember: '#C2480C', onEmber: '#FFFFFF', emberSoft: '#FCE6DA', emberText: '#A83B06',
    jacaranda: '#6F4CC0', jacarandaSoft: '#E9E1F9', jacarandaText: '#5B3AA8',
    good: '#146B50', goodSoft: '#DDF1E9', warn: '#7A5200', warnSoft: '#FBEFCF', bad: '#B3243B', badSoft: '#FBE1E5',
    glow: '#F3D9CE',
  },
}

/** Accent colours a school may pick for its crest. Text on them is always white. */
export const schoolAccents = ['#6F4CC0', '#B5440F', '#146B50', '#1F5FA8', '#A12B55'] as const

function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}

/** WCAG contrast ratio between two hex colours. */
export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
