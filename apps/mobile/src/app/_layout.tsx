import { Urbanist_500Medium, Urbanist_600SemiBold, Urbanist_700Bold, useFonts } from '@expo-google-fonts/urbanist'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { ModeProvider, useColors, useMode } from '../lib/theme'

function Navigation() {
  const c = useColors(), { mode } = useMode()
  const base = mode === 'dark' ? DarkTheme : DefaultTheme
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, background: c.bg, card: c.surface, text: c.text, border: c.line, primary: c.jacaranda } }}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }} />
    </ThemeProvider>
  )
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ Urbanist_500Medium, Urbanist_600SemiBold, Urbanist_700Bold })
  if (!loaded && !error) return null
  return <ModeProvider><Navigation /></ModeProvider>
}
