import axios from 'axios'
import { getToken, sair } from './auth'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
})

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (res) => res,
  (err) => {
    // Sessão expirada. Uma resposta atrasada, de antes de um novo login, não derruba a sessão atual.
    const enviado = err.config?.headers?.Authorization
    if (err.response?.status === 401 && enviado && enviado === `Bearer ${getToken()}`) sair()
    const message = !err.response
      ? 'Não foi possível conectar à API.'
      : err.response.data?.message ?? err.response.data?.errorMessage ?? 'Erro inesperado.'
    return Promise.reject(new Error(message))
  },
)

export function extractData<T>(res: { data: { data: T } }): T {
  return res.data.data
}
