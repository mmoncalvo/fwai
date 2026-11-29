import { BookOpen, Gauge, MessagesSquare, Radio, SlidersHorizontal, Watch, type LucideIcon } from 'lucide-react'

export interface MenuItem {
  to: string
  label: string
  icon: LucideIcon
  group: 'General' | 'Experto'
  end?: boolean
}

export const MENU: MenuItem[] = [
  { to: '/admin', label: 'Resumen', icon: Gauge, group: 'General', end: true },
  { to: '/admin/stock', label: 'Stock', icon: Watch, group: 'General' },
  { to: '/admin/conversations', label: 'Conversaciones', icon: MessagesSquare, group: 'General' },
  { to: '/admin/sources', label: 'Fuentes y canales', icon: Radio, group: 'Experto' },
  { to: '/admin/knowledge', label: 'Conocimiento', icon: BookOpen, group: 'Experto' },
  { to: '/admin/expert', label: 'Criterios', icon: SlidersHorizontal, group: 'Experto' },
]

export const MENU_GROUPS: MenuItem['group'][] = ['General', 'Experto']

export function isActive(pathname: string, to: string, end?: boolean) {
  return end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`)
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}
