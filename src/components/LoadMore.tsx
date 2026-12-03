import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'

// Pie de los listados paginados: cuántos se ven y el botón "Ver más".
export default function LoadMore({ shown, total, hasMore, loading, onClick, noun = 'resultados' }: { shown: number; total: number; hasMore: boolean; loading: boolean; onClick: () => void; noun?: string }) {
  if (!total) return null
  return (
    <div className="flex flex-col items-center gap-2 py-2">
      <p className="text-xs text-muted-foreground">
        Mostrando {shown} de {total} {noun}
      </p>
      {hasMore && (
        <Button variant="outline" onClick={onClick} disabled={loading}>
          {loading && <Loader2 className="size-4 animate-spin" />} {loading ? 'Cargando…' : 'Ver más'}
        </Button>
      )}
    </div>
  )
}
