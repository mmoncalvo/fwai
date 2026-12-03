import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { isActive, MENU } from './nav'

export interface Crumb {
  label: string
  to?: string
}

type Trail = { path: string; crumbs: Crumb[] } | null
const Ctx = createContext<(t: Trail) => void>(() => {})
const TrailCtx = createContext<Trail>(null)

/** Guarda las migas que fija cada página para que la barra superior las muestre. */
export function BreadcrumbProvider({ children }: { children: ReactNode }) {
  const [trail, setTrail] = useState<Trail>(null)
  return (
    <Ctx.Provider value={setTrail}>
      <TrailCtx.Provider value={trail}>{children}</TrailCtx.Provider>
    </Ctx.Provider>
  )
}

/**
 * Una vista de detalle fija sus migas (sin "Admin", que se agrega solo).
 * Las listas no necesitan llamarlo: se arman desde el menú.
 */
export function useBreadcrumb(crumbs: Crumb[] | null) {
  const set = useContext(Ctx)
  const { pathname, search } = useLocation()
  const key = crumbs ? JSON.stringify(crumbs) : null
  useEffect(() => {
    if (!key) return
    set({ path: pathname + search, crumbs: JSON.parse(key) as Crumb[] })
    return () => set(null)
  }, [key, pathname, search, set])
}

/** Migas de la barra superior del admin: Admin / sección / detalle. */
export function AdminBreadcrumb() {
  const trail = useContext(TrailCtx)
  const { pathname, search } = useLocation()
  const section = MENU.filter((m) => m.to !== '/admin').find((m) => isActive(pathname, m.to, m.end))
  let crumbs: Crumb[]
  if (trail && trail.path === pathname + search) crumbs = trail.crumbs
  else if (section) crumbs = [{ label: section.label, to: section.to }, ...(pathname === section.to ? [] : [{ label: '…' }])]
  else crumbs = [{ label: 'Resumen' }]
  const all: Crumb[] = [{ label: 'Admin', to: '/admin' }, ...crumbs]

  return (
    <Breadcrumb className="min-w-0">
      <BreadcrumbList className="flex-nowrap">
        {all.map((c, i) => {
          const last = i === all.length - 1
          return (
            <Fragment key={i}>
              <BreadcrumbItem className={last ? 'min-w-0' : i === 0 ? 'hidden md:inline-flex' : 'shrink-0'}>
                {last || !c.to ? (
                  <BreadcrumbPage className="truncate">{c.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link to={c.to}>{c.label}</Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {!last && <BreadcrumbSeparator className={i === 0 ? 'hidden md:block' : undefined} />}
            </Fragment>
          )
        })}
      </BreadcrumbList>
    </Breadcrumb>
  )
}
