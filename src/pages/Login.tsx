import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { loginSchema, type LoginInput } from '@shared/schemas'
import { api } from '@/api'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { Form } from '@/components/ui/form'
import AuthCard from '@/components/AuthCard'
import FormInput from '@/components/FormInput'
import ErrorAlert from '@/components/ErrorAlert'

export default function Login() {
  const { signIn } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { email: '', password: '' } })

  async function onSubmit(v: LoginInput) {
    setError(null)
    try {
      const { token } = await api<{ token: string }>('/auth/login', { method: 'POST', body: v })
      await signIn(token)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const sending = form.formState.isSubmitting
  return (
    <AuthCard title="Ingresar">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-4" noValidate>
          <FormInput control={form.control} name="email" label="Correo" type="email" autoComplete="email" />
          <FormInput control={form.control} name="password" label="Contraseña" type="password" autoComplete="current-password" />
          {error && <ErrorAlert message={error} />}
          <Button type="submit" disabled={sending}>{sending ? 'Ingresando…' : 'Ingresar'}</Button>
          <p className="text-center text-sm text-muted-foreground">
            ¿Todavía no tenés cuenta?{' '}
            <Button variant="link" className="h-auto p-0" asChild><Link to="/register">Crear cuenta</Link></Button>
          </p>
        </form>
      </Form>
    </AuthCard>
  )
}
