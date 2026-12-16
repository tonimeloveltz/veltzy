import { useCallback, useState } from 'react'
import { useAuthStore } from '@/stores/auth.store'

const storageKey = (userId: string) => `veltzy:wa-disconnect-dismissed:${userId}`

const readIds = (key: string | null): string[] => {
  if (!key) return []
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

const writeIds = (key: string | null, ids: string[]) => {
  if (!key) return
  try {
    localStorage.setItem(key, JSON.stringify(ids))
  } catch {
    // localStorage cheio ou bloqueado: o aviso so volta a aparecer, nada quebra.
  }
}

/**
 * Quedas que o usuario fechou na faixa (por id, em localStorage). Uma queda nova
 * tem outro id, entao traz a faixa de volta. Fechar grava so os ids abertos no
 * momento, substituindo a lista anterior: ela nunca cresce alem das quedas abertas.
 */
export const useDismissedDisconnections = () => {
  const userId = useAuthStore((s) => s.user?.id)
  const key = userId ? storageKey(userId) : null
  const [stored, setStored] = useState<{ key: string | null; ids: string[] }>(() => ({
    key,
    ids: readIds(key),
  }))

  // Troca de usuario: le a lista dele (derivado no render, sem efeito).
  const dismissed = stored.key === key ? stored.ids : readIds(key)

  const dismiss = useCallback(
    (ids: string[]) => {
      setStored({ key, ids })
      writeIds(key, ids)
    },
    [key],
  )

  return { dismissed, dismiss }
}
