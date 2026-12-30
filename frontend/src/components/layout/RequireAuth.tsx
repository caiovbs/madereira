import { Navigate, useLocation } from 'react-router-dom'
import { useToken } from '@/lib/auth'
import { AppLayout } from './AppLayout'

/** Sem sessão, leva ao login e guarda a tela pedida para voltar a ela depois. */
export function RequireAuth() {
  const token = useToken()
  const { pathname, search } = useLocation()
  return token ? <AppLayout /> : <Navigate to="/login" replace state={{ de: pathname + search }} />
}
