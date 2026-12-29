import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Layers3 } from 'lucide-react'
import { entrar } from '@/api/auth'
import { setToken, useToken } from '@/lib/auth'

export function LoginPage() {
  const token = useToken()
  const location = useLocation()
  const queryClient = useQueryClient()
  const [usuario, setUsuario] = useState('')
  const [senha, setSenha] = useState('')
  const login = useMutation({
    mutationFn: () => entrar(usuario, senha),
    onSuccess: (sessao) => setToken(sessao.token),
    onError: () => setSenha(''),
  })

  // Os dados da sessão anterior não ficam em memória depois de sair.
  useEffect(() => queryClient.removeQueries(), [queryClient])

  if (token) return <Navigate to={(location.state as { de?: string } | null)?.de ?? '/'} replace />

  const enviar = (e: FormEvent) => {
    e.preventDefault()
    login.mutate()
  }

  return (
    <main className="login-page">
      <form className="panel login-card" onSubmit={enviar}>
        <div className="login-brand">
          <div className="brand-mark"><Layers3 size={19} /></div>
          <div><h1>Madeira Norte</h1><p>Entre para continuar</p></div>
        </div>
        <div className="field">
          <label htmlFor="usuario">Usuário</label>
          <input id="usuario" autoComplete="username" autoCapitalize="none" maxLength={100} required autoFocus value={usuario} onChange={(e) => setUsuario(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="senha">Senha</label>
          <input id="senha" type="password" autoComplete="current-password" maxLength={200} required value={senha} onChange={(e) => setSenha(e.target.value)} />
        </div>
        {login.isError && <span className="field-error" role="alert">{login.error.message}</span>}
        <button className="button button-primary" type="submit" disabled={login.isPending}>{login.isPending ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  )
}
