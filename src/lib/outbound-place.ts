import type { OutboundCompanyWithContacts } from '@/types/outbound'

// Leitura dos dados do Google Maps de cada empresa (mesmas regras da UI do Prospecta).
// O place original fica em raw.source (linha do Prospecta); colunas próprias têm prioridade.

/** Quantidade escolhida → profundidade de rolagem no Maps e tempo limite (tabela do Prospecta). */
export const QTY_OPTIONS = {
  20: { depth: 2, label: '~1 min', maxTime: 600 },
  60: { depth: 5, label: '~3 min', maxTime: 1200 },
  120: { depth: 10, label: '~6 min', maxTime: 1800 },
  200: { depth: 18, label: '15+ min', maxTime: 3600 },
} as const
export type Qty = keyof typeof QTY_OPTIONS

export const QUICK_PROFILE = '__quick__'

export interface SearchFormValue {
  terms: string
  location: string
  qty: Qty
  radiusKm: number
  /** id da campanha (perfil de cliente) ou QUICK_PROFILE. */
  profile: string
  /** Texto "o que é um bom cliente" do perfil escolhido (editável). */
  icp: string
  /** Centro escolhido no mapa (clique/arraste); tem prioridade sobre o texto do campo Onde. */
  pinned: { lat: number; lon: number; label: string } | null
}

export const zoomForKm = (km: number): number => (km <= 1.5 ? 16 : km <= 3 ? 15 : km <= 7 ? 14 : km <= 15 ? 13 : 12)

type Source = Record<string, unknown>
const sourceOf = (c: OutboundCompanyWithContacts): Source => {
  const src = c.raw?.source
  return src && typeof src === 'object' ? (src as Source) : {}
}
const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

export interface PlaceInfo {
  lat: number | null
  lon: number | null
  borough: string | null
  city: string | null
  mapsLink: string | null
  emails: string[]
  googleRating: number | null
  googleReviews: number | null
}

export const placeOf = (c: OutboundCompanyWithContacts): PlaceInfo => {
  const s = sourceOf(c)
  const rawEmails = c.raw?.emails
  const emails = Array.isArray(rawEmails)
    ? rawEmails.filter((e): e is string => typeof e === 'string' && !!e)
    : (str(s.emails)?.split(',').map((e) => e.trim()).filter(Boolean) ?? [])
  return {
    lat: num(c.lat) ?? num(s.latitude),
    lon: num(c.lon) ?? num(s.longitude),
    borough: str(c.address?.borough) ?? str(s.borough),
    city: str(c.address?.city) ?? str(s.city),
    mapsLink: str(s.link) ?? `https://www.google.com/maps/place/?q=place_id:${encodeURIComponent(c.place_id)}`,
    emails,
    googleRating: num(c.rating) ?? num(s.review_rating),
    googleReviews: num(c.review_count) ?? num(s.review_count),
  }
}

export const digits = (phone: string | null | undefined): string => String(phone ?? '').replace(/\D/g, '')

/** Celular brasileiro (DDD + 9 dígitos começando com 9) → número para wa.me. */
export const whatsappOf = (phone: string | null | undefined): string | null => {
  let d = digits(phone)
  if (d.startsWith('55') && d.length === 13) d = d.slice(2)
  return d.length === 11 && d.charAt(2) === '9' ? `55${d}` : null
}

export type SiteKind = 'none' | 'social' | 'site'
export const siteKindOf = (url: string | null | undefined): SiteKind => {
  if (!url) return 'none'
  return /instagram\.com|facebook\.com|linktr\.ee|wa\.me|whatsapp\.com|tiktok\.com/i.test(url) ? 'social' : 'site'
}

export const domainOf = (url: string): string =>
  url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/[?#].*$/, '').replace(/\/$/, '')

export const formatRating = (n: number | null): string =>
  n ? n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : ''

/** Distância em km (haversine). */
export const distanceKm = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
  const r = Math.PI / 180
  const dLat = (bLat - aLat) * r
  const dLon = (bLon - aLon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * r) * Math.cos(bLat * r) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h))
}
