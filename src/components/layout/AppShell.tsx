import { Outlet } from 'react-router-dom'
import TopNav from './TopNav'

export default function AppShell() {
  return (
    <div className="fbs-shell relative flex h-dvh flex-col overflow-hidden">
      <TopNav />
      <div className="relative min-h-0 flex-1">
        <Outlet />
      </div>
    </div>
  )
}
