import { useEffect, useState } from 'react'

export interface GeoPoint {
  lat: number
  lon: number
  label: string
}

interface NominatimResult {
  lat: string
  lon: string
  display_name: string
}

const BASE = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=pt-BR&q='

const search = async (text: string, signal: AbortSignal): Promise<NominatimResult[]> => {
  const url = BASE + encodeURIComponent(text)
  const br = (await (await fetch(`${url}&countrycodes=br`, { signal })).json()) as NominatimResult[]
  return br.length ? br : ((await (await fetch(url, { signal })).json()) as NominatimResult[])
}

export interface GeocodeState {
  geo: GeoPoint | null
  loading: boolean
  notFound: boolean
}

/**
 * Geolocaliza o texto do campo "Onde?" (OpenStreetMap/Nominatim) com debounce de 650 ms,
 * igual à UI do Prospecta. Prioriza resultados no Brasil.
 */
export const useGeocode = (text: string, delay = 650): GeocodeState => {
  const query = text.trim()
  // Resultado guardado junto com o texto que o gerou: enquanto o texto atual não tiver resposta, está carregando.
  const [result, setResult] = useState<{ query: string; geo: GeoPoint | null; notFound: boolean }>({ query: '', geo: null, notFound: false })

  useEffect(() => {
    if (!query) return
    const ctrl = new AbortController()
    const timer = setTimeout(() => {
      search(query, ctrl.signal)
        .then((res) => {
          if (!res.length) return setResult({ query, geo: null, notFound: true })
          const label = res[0].display_name.split(',').map((p) => p.trim()).slice(0, 3).join(', ')
          setResult({ query, geo: { lat: Number(res[0].lat), lon: Number(res[0].lon), label }, notFound: false })
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return
          setResult({ query, geo: null, notFound: false })
        })
    }, delay)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [query, delay])

  if (!query) return { geo: null, loading: false, notFound: false }
  const fresh = result.query === query
  return { geo: fresh ? result.geo : null, loading: !fresh, notFound: fresh && result.notFound }
}

/** Geocoding reverso (Nominatim) para o rótulo do ponto clicado no mapa. Sem resposta: coordenadas. */
export const reverseGeocode = async (lat: number, lon: number): Promise<string> => {
  const fallback = `${lat.toFixed(4)}, ${lon.toFixed(4)}`
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&zoom=16&accept-language=pt-BR&lat=${lat}&lon=${lon}`
    const res = (await (await fetch(url)).json()) as { display_name?: string; address?: Record<string, string> }
    const a = res.address ?? {}
    const parts = [a.suburb ?? a.neighbourhood ?? a.quarter ?? a.road, a.city ?? a.town ?? a.village ?? a.municipality, a.state]
      .filter((p): p is string => !!p)
    if (parts.length) return parts.slice(0, 3).join(', ')
    return res.display_name?.split(',').map((p) => p.trim()).slice(0, 3).join(', ') || fallback
  } catch {
    return fallback
  }
}
