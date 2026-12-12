import { useEffect } from 'react'
import { Redirect, Tabs } from 'expo-router'
import { availablePortals, type Role } from '@slms/shared'
import { client, useClient } from '../lib/store'
import BookOpen from 'lucide-react-native/icons/book-open'
import CalendarDays from 'lucide-react-native/icons/calendar-days'
import ChartNoAxesColumn from 'lucide-react-native/icons/chart-no-axes-column'
import ClipboardCheck from 'lucide-react-native/icons/clipboard-check'
import FileText from 'lucide-react-native/icons/file-text'
import House from 'lucide-react-native/icons/house'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { font, useColors } from '../lib/theme'

const pages = {
  index: ['Home', House], calendar: ['Calendar', CalendarDays], register: ['Register', ClipboardCheck],
  marks: ['Marks', ChartNoAxesColumn], homework: ['Homework', BookOpen], applications: ['Apply', FileText],
} as const

/** One portal's tabs. Opens the portal (and its school) and sends signed-out people back to the start. */
export function RoleTabs({ role, names }: { role: Role; names: (keyof typeof pages)[] }) {
  const c = useColors(), { bottom } = useSafeAreaInsets()
  const { status, me, session } = useClient()
  const allowed = !!me && availablePortals(me).some((p) => p.role === role)
  useEffect(() => {
    if (!allowed) return
    void (async () => {
      const schoolId = role === 'parent' ? undefined : (session?.role === role && session.schoolId) || (await client.lastSchool(role)) || me!.memberships.find((m) => m.role === role)?.schoolId
      await client.open({ role, schoolId })
    })()
  }, [allowed, role]) // eslint-disable-line react-hooks/exhaustive-deps
  if (status === 'signed-out' || (status === 'signed-in' && !allowed)) return <Redirect href="/" />
  return (
    <Tabs screenOptions={{ headerShown: false, tabBarActiveTintColor: c.jacarandaText, tabBarInactiveTintColor: c.muted, tabBarLabelStyle: { fontFamily: font.semibold, fontSize: 12, lineHeight: 16 }, tabBarStyle: { height: 62 + bottom, paddingTop: 5, backgroundColor: c.surface, borderTopColor: c.line }, sceneStyle: { backgroundColor: c.bg } }}>
      {names.map((name) => {
        const [title, Icon] = pages[name]
        return <Tabs.Screen key={name} name={name} options={{ title, tabBarIcon: ({ color }) => <Icon color={color as string} size={23} /> }} />
      })}
    </Tabs>
  )
}
