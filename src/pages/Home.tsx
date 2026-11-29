import { useAuth } from '@/context/AuthContext'
import PageHeader from '@/components/layout/PageHeader'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export default function Home() {
  const { me } = useAuth()
  return (
    <div className="grid gap-6">
      <PageHeader title={`Hola, ${me?.user.name ?? ''}`} description="Punto de partida de FWAI." />
      <Card>
        <CardHeader>
          <CardTitle>Todo listo</CardTitle>
          <CardDescription>La API, la base de datos y la web están andando. Agregá las páginas en src/pages y el menú en src/components/layout/nav.ts.</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">Sesión iniciada como {me?.user.email}</CardContent>
      </Card>
    </div>
  )
}
