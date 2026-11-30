import { companySituation, situationLabel } from '@/lib/outbound-search-progress'
import { formatRating, placeOf, whatsappOf } from '@/lib/outbound-place'
import type { OutboundCompanyWithContacts } from '@/types/outbound'

const csvCell = (v: unknown): string => {
  const s = String(v ?? '')
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

const slug = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Planilha no padrão do Excel brasileiro: ponto e vírgula, vírgula decimal e BOM. */
export const downloadCompaniesCsv = (rows: OutboundCompanyWithContacts[], title: string): void => {
  const head = ['Empresa', 'Categoria', 'Nota da IA', 'Situação', 'Motivo', 'Quem decide', 'Cargo', 'Telefone', 'WhatsApp', 'Site', 'E-mail',
    'Nota no Google', 'Avaliações', 'Bairro', 'Cidade', 'Endereço', 'Google Maps']
  const lines = [head.join(';')].concat(rows.map((c) => {
    const p = placeOf(c)
    const primary = c.contacts?.find((x) => x.is_primary && !x.deleted_at) ?? c.contacts?.find((x) => !x.deleted_at)
    const wa = whatsappOf(c.phone)
    return [c.name, c.category, c.score ?? '', situationLabel[companySituation(c)], c.score_reason, primary?.full_name, primary?.role,
      c.phone, wa ? `https://wa.me/${wa}` : '', c.website, primary?.email ?? p.emails[0], formatRating(p.googleRating), p.googleReviews ?? '',
      p.borough, p.city, c.address?.full, p.mapsLink].map(csvCell).join(';')
  }))
  const blob = new Blob([`\ufeff${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `empresas-${slug(title)}-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
