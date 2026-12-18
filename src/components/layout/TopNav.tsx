import { NavLink } from 'react-router-dom'
import { LayoutGrid, ImagePlus, Shirt, PenTool, Layers } from 'lucide-react'
import { ThemeToggle } from '@/components/theme-toggle'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/montar', label: 'Montar folha', short: 'Folha', icon: LayoutGrid },
  { to: '/mockup', label: 'Mockup', short: 'Mockup', icon: Shirt },
  { to: '/studio', label: 'Tratar imagem', short: 'Tratar', icon: ImagePlus },
  { to: '/editor', label: 'Editor gráfico', short: 'Editor', icon: PenTool },
]

export default function TopNav() {
  return (
    <header className="fbs-top-nav relative z-30 flex h-14 shrink-0 items-center justify-between gap-1 border-b px-1 sm:px-3">
      <div className="hidden items-center gap-2 font-bold tracking-tight md:flex">
        <span className="rounded-lg bg-primary p-2 text-primary-foreground"><Layers size={18} /></span>
        FBS Impressão
      </div>
      <nav aria-label="Ferramentas DTF" className="flex flex-1 items-center justify-around gap-0.5 sm:justify-center sm:gap-1">
        {NAV.map(({ to, label, short, icon: Icon }) => (
          <NavLink key={to} to={to} aria-label={label}
            className={({ isActive }) => cn(
              'flex flex-col items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold sm:flex-row sm:gap-2 sm:px-3 sm:py-2 sm:text-sm',
              isActive ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}>
            <Icon size={16} />
            <span className="sm:hidden">{short}</span>
            <span className="hidden sm:inline">{label}</span>
          </NavLink>
        ))}
      </nav>
      <ThemeToggle />
    </header>
  )
}
