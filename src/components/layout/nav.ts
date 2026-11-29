import { Home, type LucideIcon } from 'lucide-react'

export interface MenuItem {
  to: string
  label: string
  icon: LucideIcon
  group: 'General'
  end?: boolean
}

export const MENU: MenuItem[] = [{ to: '/', label: 'Inicio', icon: Home, group: 'General', end: true }]

export const MENU_GROUPS: MenuItem['group'][] = ['General']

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
