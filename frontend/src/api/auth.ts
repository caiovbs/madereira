import { api, extractData } from '@/lib/api'

interface Sessao {
  token: string
  expiraEmSegundos: number
}

export const entrar = async (usuario: string, senha: string) =>
  extractData<Sessao>(await api.post('/auth/login', { usuario, senha }))
