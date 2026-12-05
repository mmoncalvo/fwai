import { useState } from 'react'
import type { Column } from '@tanstack/react-table'
import { PlusCircle, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { cn } from '@/lib/utils'
import type { FilterOption } from './types'

/**
 * Filtro desplegable con casillas (varios valores), suelto: sirve fuera de una tabla (por ejemplo
 * sobre tarjetas). `counts` dice cuántos hay de cada opción.
 */
export function FacetedFilter({
  title,
  options,
  value,
  onChange,
  counts,
}: {
  title: string
  options: FilterOption[]
  value: string[]
  onChange: (value: string[]) => void
  counts?: Record<string, number> | ((value: string) => number)
}) {
  const [search, setSearch] = useState('')
  const selected = new Set(value)
  const countOf = (v: string): number | undefined => (typeof counts === 'function' ? counts(v) : counts ? (counts[v] ?? 0) : undefined)
  const visible = options.filter((o) => o.label.toLowerCase().includes(search.trim().toLowerCase()))

  function toggle(value: string) {
    const next = new Set(selected)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    onChange([...next])
  }

  return (
    <Popover onOpenChange={(open) => !open && setSearch('')}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 border-dashed">
          <PlusCircle className="size-4" />
          {title}
          {selected.size > 0 && (
            <>
              <Separator orientation="vertical" className="mx-1 h-4" />
              <Badge variant="secondary" className="rounded-sm px-1 font-normal lg:hidden">
                {selected.size}
              </Badge>
              <div className="hidden gap-1 lg:flex">
                {selected.size > 2 ? (
                  <Badge variant="secondary" className="rounded-sm px-1 font-normal">
                    {selected.size} elegidos
                  </Badge>
                ) : (
                  options
                    .filter((o) => selected.has(o.value))
                    .map((o) => (
                      <Badge variant="secondary" key={o.value} className="rounded-sm px-1 font-normal">
                        {o.label}
                      </Badge>
                    ))
                )}
              </div>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        {options.length > 6 && (
          <div className="flex items-center gap-2 border-b px-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar ${title.toLowerCase()}`}
              className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
        )}
        <div className="max-h-72 overflow-y-auto p-1" role="group" aria-label={title}>
          {visible.length ? (
            visible.map((o) => {
              const checked = selected.has(o.value)
              const count = countOf(o.value)
              return (
                <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground">
                  <Checkbox checked={checked} onCheckedChange={() => toggle(o.value)} />
                  {o.icon}
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {count !== undefined && <span className="font-mono text-xs text-muted-foreground tabular-nums">{count}</span>}
                </label>
              )
            })
          ) : (
            <p className="px-2 py-4 text-center text-sm text-muted-foreground">Sin resultados</p>
          )}
        </div>
        {selected.size > 0 && (
          <div className="border-t p-1">
            <button
              type="button"
              onClick={() => onChange([])}
              className={cn('w-full rounded-sm px-2 py-1.5 text-center text-sm hover:bg-accent hover:text-accent-foreground')}
            >
              Limpiar filtro
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/**
 * Filtro con casillas atado a una columna de la tabla. Los conteos vienen del servidor (`counts`)
 * o, en tablas que filtran en el navegador, de las filas cargadas.
 */
export function DataTableFacetedFilter<TData, TValue>({
  column,
  title,
  options,
  counts,
}: {
  column?: Column<TData, TValue>
  title: string
  options: FilterOption[]
  counts?: Record<string, number>
}) {
  if (!column) return null
  const local = counts ? null : column.getFacetedUniqueValues()
  return (
    <FacetedFilter
      title={title}
      options={options}
      value={(column.getFilterValue() as string[] | undefined) ?? []}
      onChange={(v) => column.setFilterValue(v.length ? v : undefined)}
      counts={counts ?? ((v) => local?.get(v) ?? 0)}
    />
  )
}
