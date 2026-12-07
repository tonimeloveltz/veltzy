import { situationLabel, type CompanySituation } from '@/lib/outbound-search-progress'
import { digits, domainOf, formatRating, placeOf, whatsappOf } from '@/lib/outbound-place'
import type { OutboundCompanyWithContacts } from '@/types/outbound'

// Popup do pin montado em DOM (textContent), sem HTML interpolado: dados vêm de fontes externas.

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

const link = (href: string, text: string, external = true): HTMLAnchorElement => {
  const a = el('a', 'block truncate text-primary hover:underline', text)
  a.href = href
  if (external) {
    a.target = '_blank'
    a.rel = 'noopener noreferrer'
  }
  return a
}

export const buildCompanyPopup = (
  c: OutboundCompanyWithContacts,
  situation: CompanySituation,
  onOpen: (id: string) => void,
): HTMLElement => {
  const p = placeOf(c)
  const root = el('div', 'w-60 space-y-1.5 text-sm')
  root.append(el('div', 'font-semibold leading-tight', c.name))
  const sub = [c.category, p.borough].filter(Boolean).join(' · ')
  if (sub) root.append(el('div', 'text-xs text-muted-foreground', sub))

  const score = el('div', 'flex items-center gap-2 text-xs')
  score.append(el('span', 'font-semibold', c.score !== null ? `Nota ${c.score}` : 'Sem nota ainda'))
  score.append(el('span', 'text-muted-foreground', situationLabel[situation]))
  if (p.googleRating) score.append(el('span', 'text-muted-foreground', `★ ${formatRating(p.googleRating)} no Google`))
  root.append(score)

  const primary = c.contacts?.find((x) => x.is_primary && !x.deleted_at) ?? c.contacts?.find((x) => !x.deleted_at)
  if (primary?.full_name) root.append(el('div', 'text-xs', `Decide: ${primary.full_name}${primary.role ? ` (${primary.role})` : ''}`))

  const links = el('div', 'space-y-0.5 text-xs')
  if (c.phone) {
    const wa = whatsappOf(c.phone)
    links.append(wa ? link(`https://wa.me/${wa}`, `${c.phone} · WhatsApp`) : link(`tel:${digits(c.phone)}`, c.phone, false))
  }
  if (c.website) links.append(link(c.website, domainOf(c.website)))
  if (p.mapsLink) links.append(link(p.mapsLink, 'Abrir no Google Maps'))
  if (links.childElementCount) root.append(links)

  const btn = el('button', 'mt-1 w-full rounded-md bg-primary px-2 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90', 'Ver dossiê')
  btn.type = 'button'
  btn.addEventListener('click', () => onOpen(c.id))
  root.append(btn)
  return root
}
