import { useSyncExternalStore } from 'react'

const CHAVE = 'madereira.token'
const ouvintes = new Set<() => void>()
const avisar = () => ouvintes.forEach((o) => o())

export const getToken = () => localStorage.getItem(CHAVE)

export function setToken(token: string) {
  localStorage.setItem(CHAVE, token)
  avisar()
}

/** Encerra a sessão. RequireAuth percebe e leva ao login. */
export function sair() {
  localStorage.removeItem(CHAVE)
  avisar()
}

function assinar(ouvinte: () => void) {
  ouvintes.add(ouvinte)
  // Entrar ou sair em outra aba vale para todas.
  window.addEventListener('storage', ouvinte)
  return () => {
    ouvintes.delete(ouvinte)
    window.removeEventListener('storage', ouvinte)
  }
}

export const useToken = () => useSyncExternalStore(assinar, getToken)
