import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { companySituation, type CompanySituation } from '@/lib/outbound-search-progress'
import { buildCompanyPopup } from '@/components/outbound/map-popup'
import { distanceKm, placeOf } from '@/lib/outbound-place'
import type { OutboundCompanyWithContacts } from '@/types/outbound'

export interface MapCircle {
  lat: number
  lon: number
  km: number
}

interface SearchMapProps {
  circle: MapCircle | null
  /** Muda para recentralizar no círculo (novo local, raio solto, busca trocada). */
  fitKey: string
  companies: OutboundCompanyWithContacts[]
  onOpenDossier: (id: string) => void
  /** Empresa para centralizar e abrir o popup (nonce força repetir o foco). */
  focus: { id: string; nonce: number } | null
  /** Espaço ocupado pelo painel à esquerda, para o enquadramento não ficar atrás dele. */
  leftInset: number
}

const OSM_ATTR = '&copy; <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; OpenStreetMap'

const pinClass: Record<CompanySituation, string> = {
  analyzing: 'bg-muted-foreground',
  good: 'bg-primary',
  discarded: 'bg-destructive',
}

const hasWebGL = (): boolean => {
  try {
    const probe = document.createElement('canvas')
    return !!(probe.getContext('webgl2') || probe.getContext('webgl'))
  } catch {
    return false
  }
}

/** Mapa da busca (Leaflet + maplibre com o estilo do Prospecta; sem WebGL, tiles do OSM). */
const SearchMap = ({ circle, fitKey, companies, onOpenDossier, focus, leftInset }: SearchMapProps) => {
  const elRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const markersRef = useRef<Map<string, L.Marker>>(new Map())
  const openRef = useRef(onOpenDossier)
  useEffect(() => {
    openRef.current = onOpenDossier
  }, [onOpenDossier])

  // Montagem única do mapa.
  useEffect(() => {
    if (!elRef.current) return
    const map = L.map(elRef.current, { zoomControl: false }).setView([-23.5505, -46.6333], 12)
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    map.attributionControl.setPrefix('Leaflet')
    if (hasWebGL()) {
      // URL absoluta: caminho relativo herdaria credenciais da URL e o fetch seria recusado.
      maplibreGL({ style: `${window.location.origin}/map/google.json`, attributionControl: false }).addTo(map)
      map.attributionControl.addAttribution(OSM_ATTR)
    } else {
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map)
    }
    layerRef.current = L.layerGroup().addTo(map)
    mapRef.current = map
    const markers = markersRef.current
    // O container muda de tamanho (troca Mapa/Painel, sidebar): recalcula.
    const ro = new ResizeObserver(() => map.invalidateSize())
    ro.observe(elRef.current)
    return () => {
      ro.disconnect()
      map.remove()
      mapRef.current = null
      markers.clear()
    }
  }, [])

  // Círculo do raio.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    circleRef.current?.remove()
    circleRef.current = null
    if (!circle) return
    const color = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()
    const stroke = color ? `hsl(${color})` : '#0a0a0a'
    circleRef.current = L.circle([circle.lat, circle.lon], {
      radius: circle.km * 1000, color: stroke, weight: 2, dashArray: '6 6', fillColor: stroke, fillOpacity: 0.06,
    }).addTo(map)
  }, [circle])

  // Enquadramento quando o local/busca muda.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !circleRef.current) return
    map.flyToBounds(circleRef.current.getBounds(), { paddingTopLeft: [leftInset + 24, 40], paddingBottomRight: [40, 40], duration: 0.8 })
    // fitKey é o gatilho; circle já foi aplicado pelo efeito anterior.
  }, [fitKey, leftInset])

  // Pins por situação.
  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    const markers = markersRef.current
    const seen = new Set<string>()
    for (const c of companies) {
      const p = placeOf(c)
      if (p.lat === null || p.lon === null) continue
      seen.add(c.id)
      const situation = companySituation(c)
      const out = !!circle && distanceKm(circle.lat, circle.lon, p.lat, p.lon) > circle.km
      const html = `<div class="h-3.5 w-3.5 rounded-full border-2 border-background shadow ${pinClass[situation]}${out ? ' opacity-50' : ''}"></div>`
      const icon = L.divIcon({ className: '', html, iconSize: [14, 14], iconAnchor: [7, 7] })
      const existing = markers.get(c.id)
      if (existing) {
        existing.setIcon(icon)
        existing.setPopupContent(buildCompanyPopup(c, (id) => openRef.current(id)))
        continue
      }
      const m = L.marker([p.lat, p.lon], { icon })
        .bindPopup(buildCompanyPopup(c, (id) => openRef.current(id)), { closeButton: false, offset: [0, -4] })
      layer.addLayer(m)
      markers.set(c.id, m)
    }
    for (const [id, m] of markers) {
      if (!seen.has(id)) {
        layer.removeLayer(m)
        markers.delete(id)
      }
    }
  }, [companies, circle])

  // Foco vindo do Painel.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !focus) return
    const m = markersRef.current.get(focus.id)
    if (!m) return
    map.flyTo(m.getLatLng(), 16, { duration: 0.6 })
    const t = setTimeout(() => m.openPopup(), 650)
    return () => clearTimeout(t)
  }, [focus])

  return <div ref={elRef} className="absolute inset-0 z-0" />
}

// default export para React.lazy: Leaflet + maplibre (~800 kB) só carregam na aba Buscar.
export default SearchMap
