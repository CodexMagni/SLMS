import { useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { BookOpen, Building2, CalendarDays, ChartNoAxesColumn, CircleAlert, ClipboardCheck, FileText, HeartHandshake, LayoutDashboard, LogOut, Moon, RefreshCw, Settings, Sun, UserRound, Users, X, type LucideIcon } from 'lucide-react'
import { availablePortals, roleLabels, type Role } from '@slms/shared'
import { Logo } from './components/Logo'
import { Avatar } from './components/ui'
import { Account } from './pages/Account'
import { AdminDashboard, Admissions, Learners, Schools } from './pages/admin'
import { ApplicationDetail, Applications, NewApplication } from './pages/applications'
import { CalendarPage } from './pages/CalendarPage'
import { FamilyDashboard, FamilyHomework, FamilyMarks } from './pages/family'
import { RegisterSchool } from './pages/RegisterSchool'
import { Setup } from './pages/setup'
import { SignIn, Start } from './pages/SignIn'
import { EarlySupport } from './pages/support'
import { Marks, Register, TeacherDashboard, TeacherHomework } from './pages/teacher'
import { client, useClient } from './store'
import { applyMode, currentMode } from './theme'

/** A page without a label is reachable but stays out of the menu. */
interface Page { path: string; label?: string; icon?: LucideIcon; element: ReactNode }
const dashboard = (element: ReactNode): Page => ({ path: '', label: 'Dashboard', icon: LayoutDashboard, element })
const calendar = (canEdit = false): Page => ({ path: 'calendar', label: 'Calendar', icon: CalendarDays, element: <CalendarPage canEdit={canEdit} /> })
const marks = (element: ReactNode): Page => ({ path: 'marks', label: 'Marks', icon: ChartNoAxesColumn, element })
const homework = (element: ReactNode): Page => ({ path: 'homework', label: 'Homework', icon: BookOpen, element })
const support: Page = { path: 'support', label: 'Early Support', icon: HeartHandshake, element: <EarlySupport /> }

const portals: Record<Role, Page[]> = {
  parent: [
    dashboard(<FamilyDashboard role="parent" />), calendar(), marks(<FamilyMarks role="parent" />), homework(<FamilyHomework role="parent" />),
    { path: 'applications', label: 'Applications', icon: FileText, element: <Applications /> },
    { path: 'applications/new', element: <NewApplication /> },
    { path: 'applications/:id', element: <ApplicationDetail /> },
  ],
  learner: [dashboard(<FamilyDashboard role="learner" />), calendar(), marks(<FamilyMarks role="learner" />), homework(<FamilyHomework role="learner" />)],
  teacher: [
    dashboard(<TeacherDashboard />), calendar(),
    { path: 'register', label: 'Register', icon: ClipboardCheck, element: <Register /> },
    marks(<Marks />), homework(<TeacherHomework />), support,
  ],
  admin: [
    dashboard(<AdminDashboard />), calendar(true),
    { path: 'admissions', label: 'Admissions', icon: FileText, element: <Admissions /> },
    { path: 'learners', label: 'Learners', icon: Users, element: <Learners /> },
    support,
    { path: 'setup', label: 'School setup', icon: Settings, element: <Setup /> },
  ],
  platform: [{ path: '', label: 'Schools', icon: Building2, element: <Schools /> }],
}

function ThemeButton() {
  const [mode, setMode] = useState(currentMode)
  const next = mode === 'dark' ? 'light' : 'dark'
  return (
    <button type="button" className="nav-tool" aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`} onClick={() => { applyMode(next); setMode(next) }}>
      {mode === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  )
}

/** The last problem from the server, until it is closed. */
export function ErrorBanner() {
  const { error } = useClient()
  if (!error) return null
  return (
    <p role="alert" className="mb-5 flex items-center gap-3 rounded-xl bg-bad-soft px-4 py-3 text-bad">
      <CircleAlert size={20} aria-hidden className="shrink-0" /><span className="flex-1">{error}</span>
      <button type="button" aria-label="Dismiss" onClick={client.clearError} className="grid size-8 place-items-center rounded-full hover:bg-surface"><X size={18} /></button>
    </p>
  )
}

function Portal({ role, children }: { role: Role; children: ReactNode }) {
  const { pathname } = useLocation()
  const { status, me, session, loading } = useClient()
  const schools = me?.memberships.filter((m) => m.role === role) ?? []
  const allowed = me ? availablePortals(me).some((p) => p.role === role) : false

  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  useEffect(() => {
    if (!me || !allowed) return
    void (async () => {
      const schoolId = role === 'parent' || role === 'platform' ? undefined : (session?.role === role && session.schoolId) || (await client.lastSchool(role)) || schools[0]?.schoolId
      await client.open({ role, schoolId })
    })()
  }, [me, role, allowed]) // eslint-disable-line react-hooks/exhaustive-deps

  if (status === 'starting') return <main className="grid min-h-dvh place-content-center text-muted">Loading…</main>
  if (status === 'signed-out') return <Navigate to="/" replace />
  if (!allowed) return <Navigate to="/" replace />
  const school = schools.find((s) => s.schoolId === session?.schoolId)

  return (
    <div className="lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-20 focus:rounded-full focus:bg-ember focus:px-4 focus:py-2 focus:text-on-ember">Skip to content</a>
      <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-3 p-4 lg:block lg:p-6">
          <Link to={`/${role}`}><Logo /></Link>
          {schools.length > 1 ? (
            <select aria-label="School" className="field mt-0 h-9 w-auto text-sm lg:mt-3 lg:w-full" value={session?.schoolId ?? ''} onChange={(e) => void client.open({ role, schoolId: e.target.value })}>
              {schools.map((s) => <option key={s.schoolId} value={s.schoolId}>{s.schoolName}</option>)}
            </select>
          ) : <p className="text-right text-sm text-muted lg:mt-2 lg:text-left">{school?.schoolName ?? roleLabels[role]}</p>}
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:px-4">
          {portals[role].map(({ path, label, icon: Icon }) => label && Icon && (
            <NavLink key={path} to={path ? `/${role}/${path}` : `/${role}`} end={!path}
              className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3.5 py-2.5 font-semibold whitespace-nowrap transition ${isActive ? 'bg-linear-to-r from-jacaranda-soft to-transparent text-text' : 'text-muted hover:text-text'}`}>
              {({ isActive }) => <><Icon size={19} aria-hidden className={isActive ? 'text-jacaranda-text' : ''} />{label}</>}
            </NavLink>
          ))}
        </nav>
        <div className="hidden items-center gap-3 border-t border-line p-4 lg:flex">
          <Avatar name={me!.name} size="size-9" />
          <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{me!.name}</p><p className="text-sm text-muted">{roleLabels[role]}</p></div>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="flex justify-end gap-1 px-4 pt-3 lg:px-8">
          <button type="button" className="nav-tool" aria-label="Refresh" title="Refresh" onClick={() => void client.refresh()}><RefreshCw size={18} /></button>
          <ThemeButton />
          <Link to="/" className="nav-tool" aria-label="Switch portal" title="Switch portal"><LayoutDashboard size={18} /></Link>
          <Link to="/account" className="nav-tool" aria-label="Your account" title="Your account"><UserRound size={18} /></Link>
          <button type="button" className="nav-tool" aria-label="Sign out" title="Sign out" onClick={() => void client.signOut()}><LogOut size={18} /></button>
        </div>
        <main id="main" className="mx-auto max-w-7xl px-4 pb-16 lg:px-8">
          <ErrorBanner />
          {loading || session?.role !== role ? <p className="py-20 text-center text-muted">Loading…</p> : children}
        </main>
      </div>
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Start />} />
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/account" element={<Account />} />
      <Route path="/register-school" element={<RegisterSchool />} />
      {(Object.keys(portals) as Role[]).flatMap((role) => portals[role].map((p) => (
        <Route key={`${role}/${p.path}`} path={`/${role}/${p.path}`} element={<Portal role={role}>{p.element}</Portal>} />
      )))}
      <Route path="*" element={<main className="grid min-h-dvh place-content-center gap-4 text-center"><h1>That page doesn't exist</h1><Link to="/" className="text-ember-text underline">Go to the start</Link></main>} />
    </Routes>
  )
}
