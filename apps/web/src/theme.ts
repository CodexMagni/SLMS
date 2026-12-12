import { palettes } from '@slms/shared'

export type Mode = 'dark' | 'light'
const KEY = 'slms-theme'

export function currentMode(): Mode {
  return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'
}

export function applyMode(mode: Mode) {
  const root = document.documentElement
  root.dataset.theme = mode
  for (const [name, value] of Object.entries(palettes[mode])) root.style.setProperty(`--${name}`, value)
  localStorage.setItem(KEY, mode)
}
