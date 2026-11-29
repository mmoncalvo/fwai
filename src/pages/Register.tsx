import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { registerSchema, type RegisterInput } from '@shared/schemas'
import { api } from '@/api'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
import AuthCard from '@/components/AuthCard'
import FormInput from '@/components/FormInput'
import ErrorAlert from '@/components/ErrorAlert'

export default function Register() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<RegisterInput>({ resolver: zodResolver(registerSchema), defaultValues: { name: '', email: '', password: '' } })

  async function onSubmit(v: RegisterInput) {
    setError(null)
    try {
      const { token } = await api<{ token: string }>('/auth/register', { method: 'POST', body: v })
      await signIn(token)
      navigate('/', { replace: true })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const sending = form.formState.isSubmitting
  return (
    <AuthCard title="Crear cuenta">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          <FormInput control={form.control} name="name" label="Nombre" autoComplete="name" />
          <FormInput control={form.control} name="email" label="Correo" type="email" autoComplete="email" />
          <FormInput control={form.control} name="password" label="Contraseña" type="password" autoComplete="new-password" description="Al menos 8 caracteres" />
          {error && <ErrorAlert message={error} />}
          <Button type="submit" disabled={sending}>{sending ? 'Creando…' : 'Crear cuenta'}</Button>
          <p className="text-center text-sm text-muted-foreground">
            ¿Ya tenés cuenta?{' '}
            <Button variant="link" className="h-auto p-0" asChild><Link to="/">Ingresar</Link></Button>
          </p>
        </form>
      </Form>
    </AuthCard>
  )
}
