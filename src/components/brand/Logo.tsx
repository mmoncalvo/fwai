import { cn } from '@/lib/utils'

/** Monograma: esfera con dos agujas, en champagne. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden="true">
      <circle cx="16" cy="16" r="15" className="fill-brand-ink" />
      <circle cx="16" cy="16" r="11.5" fill="none" className="stroke-brand-champagne" strokeWidth="1.2" />
      <path d="M16 16 L16 8.5" className="stroke-brand-champagne" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16 16 L21 19" className="stroke-brand-champagne" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="16" cy="16" r="1.4" className="fill-brand-champagne" />
    </svg>
  )
}

export function Logo({ className, onDark }: { className?: string; onDark?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark className="size-7" />
      <span className={cn('font-display text-2xl leading-none tracking-tight', onDark && 'text-white')}>FWAI</span>
    </span>
  )
}
