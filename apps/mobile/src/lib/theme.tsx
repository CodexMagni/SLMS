import { createContext, useContext, useState, type ReactNode } from 'react'
import { palettes, type DayType, type Palette } from '@slms/shared'

type Mode = 'dark' | 'light'
const ThemeContext = createContext<{ mode: Mode; toggle: () => void }>({ mode: 'dark', toggle: () => {} })

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>('dark')
  return <ThemeContext.Provider value={{ mode, toggle: () => setMode(mode === 'dark' ? 'light' : 'dark') }}>{children}</ThemeContext.Provider>
}
export const useMode = () => useContext(ThemeContext)
export const useColors = (): Palette => palettes[useContext(ThemeContext).mode]

export const font = { medium: 'Urbanist_500Medium', semibold: 'Urbanist_600SemiBold', bold: 'Urbanist_700Bold' }

export function dayColors(c: Palette, type: DayType): { bg: string; fg: string; border?: string } {
  switch (type) {
    case 'school': return { bg: c.raised, fg: c.text }
    case 'break': return { bg: c.jacarandaSoft, fg: c.jacarandaText }
    case 'public': return { bg: c.ember, fg: c.onEmber }
    case 'special': return { bg: c.emberSoft, fg: c.emberText }
    case 'admin': return { bg: 'transparent', fg: c.text, border: c.control }
    default: return { bg: 'transparent', fg: c.muted }
  }
}
