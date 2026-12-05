import { Suspense, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ChevronsUpDown, ExternalLink } from 'lucide-react'
import { Logo, LogoMark } from '@/components/brand/Logo'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Separator } from '@/components/ui/separator'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar'
import ThemeToggle from '@/components/ThemeToggle'
import LoadingRows from '@/components/LoadingRows'
import { initials, isActive, MENU, MENU_GROUPS } from './nav'
import { HeaderUserMenu, UserMenuItems } from './UserMenu'
import { AdminBreadcrumb, BreadcrumbProvider } from './AdminBreadcrumb'
import LiveIndicator from './LiveIndicator'
import { LiveEventsProvider } from '@/context/LiveEventsContext'

function AppSidebar() {
  const { me } = useAuth()
  const { pathname } = useLocation()
  const { state, isMobile, setOpenMobile } = useSidebar()
  const collapsed = state === 'collapsed' && !isMobile
  const name = me?.user.name ?? ''

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center px-3 group-data-[collapsible=icon]:px-2">
        {collapsed ? <LogoMark className="mx-auto size-7" /> : <Logo onDark />}
      </SidebarHeader>

      <SidebarContent>
        {MENU_GROUPS.map((group) => {
          const items = MENU.filter((m) => m.group === group)
          if (items.length === 0) return null
          return (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{group}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map(({ to, label, icon: Icon, end }) => (
                    <SidebarMenuItem key={to}>
                      <SidebarMenuButton asChild isActive={isActive(pathname, to, end)} tooltip={label}>
                        <NavLink to={to} end={end} onClick={() => setOpenMobile(false)}>
                          <Icon aria-hidden="true" />
                          <span>{label}</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )
        })}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" tooltip={name} className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">{initials(name)}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-semibold text-sidebar-accent-foreground">{name}</span>
                    <span className="truncate text-xs">{me?.user.email}</span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4" aria-hidden="true" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-56 rounded-lg" side={isMobile ? 'bottom' : 'right'} align="end" sideOffset={4}>
                <UserMenuItems />
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}

const SIDEBAR_KEY = 'fwai.sidebar'

/** Si el menú quedó minimizado o expandido, se recuerda al recargar o volver a entrar. */
function readSidebarOpen() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) !== 'collapsed'
  } catch {
    return true
  }
}

export default function AppShell() {
  const [sidebarOpen, setSidebarOpen] = useState(readSidebarOpen)
  const onSidebarChange = (open: boolean) => {
    setSidebarOpen(open)
    try {
      localStorage.setItem(SIDEBAR_KEY, open ? 'expanded' : 'collapsed')
    } catch {
      // sin almacenamiento: vale solo para esta sesión
    }
  }
  return (
    <LiveEventsProvider>
      <BreadcrumbProvider>
        <SidebarProvider open={sidebarOpen} onOpenChange={onSidebarChange}>
          <AppSidebar />
          <SidebarInset className="min-w-0">
            <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
              <AdminBreadcrumb />
              <div className="ml-auto flex shrink-0 items-center gap-1">
                <LiveIndicator />
                <Button variant="ghost" size="sm" asChild className="gap-1.5">
                  <Link to="/">
                    <ExternalLink className="size-4" /> <span className="hidden sm:inline">Ver el chat</span>
                  </Link>
                </Button>
                <ThemeToggle className="hidden sm:inline-flex" />
                <HeaderUserMenu />
              </div>
            </header>
            {/* SidebarInset ya es el <main> de la página */}
            <div className="mx-auto w-full max-w-7xl min-w-0 flex-1 p-4 md:p-6 lg:p-8">
              <Suspense fallback={<LoadingRows rows={6} />}>
                <Outlet />
              </Suspense>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </BreadcrumbProvider>
    </LiveEventsProvider>
  )
}
