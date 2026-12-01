import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { situationDot, type CompanySituation } from '@/lib/outbound-search-progress'
import { buildCompanyPopup } from '@/components/outbound/map-popup'
import { distanceKm, placeOf } from '@/lib/outbound-place'
import type { OutboundCompanyWithContacts } from '@/types/outbound'

export interface MapCircle {
  lat: number
  lon: number
  km: number
}

export interface MapItem {
  company: OutboundCompanyWithContacts
  situation: CompanySituation
}

interface SearchMapProps {
  circle: MapCircle | null
  /** Círculo editável (montando a busca): arrasta o centro e a alça de raio. */
  editable: boolean
  /** Muda para recentralizar no círculo (novo local, busca trocada, "Ver no mapa"). */
  fitKey: string
  items: MapItem[]
  onOpenDossier: (id: string) => void
  /** Clique no mapa ou arraste do centro. Só com `editable` ou quando ainda não há círculo. */
  onPickCenter?: (lat: number, lon: number) => void
  onRadiusChange?: (km: number) => void
  /** Empresa para centralizar e abrir o popup (nonce força repetir o foco). */
  focus: { id: string; nonce: number } | null
  /** Espaço ocupado pelo painel à esquerda, para o enquadramento não ficar atrás dele. */
  leftInset: number
}

const OSM_ATTR = '&copy; <a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; OpenStreetMap'
const MIN_KM = 1
const MAX_KM = 30

const hasWebGL = (): boolean => {
  try {
    const probe = document.createElement('canvas')
    return !!(probe.getContext('webgl2') || probe.getContext('webgl'))
  } catch {
    return false
  }
}

const primaryColor = () => {
  const v = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim()
  return v ? `hsl(${v})` : '#0a0a0a'
}

const handleIcon = (cls: string) =>
  L.divIcon({ className: '', html: `<div class="${cls}"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] })

/** Ponto na borda leste do círculo (onde fica a alça de raio). */
const eastPoint = (lat: number, lon: number, km: number): L.LatLngExpression => [
  lat,
  lon + km / (111.32 * Math.cos((lat * Math.PI) / 180)),
]

/** Mapa da busca (Leaflet + maplibre com o estilo do Prospecta; sem WebGL, tiles do OSM). */
const SearchMap = ({ circle, editable, fitKey, items, onOpenDossier, onPickCenter, onRadiusChange, focus, leftInset }: SearchMapProps) => {
  const elRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const circleRef = useRef<L.Circle | null>(null)
  const centerRef = useRef<L.Marker | null>(null)
  const handleRef = useRef<L.Marker | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const markersRef = useRef<Map<string, L.Marker>>(new Map())
  const cbRef = useRef({ onOpenDossier, onPickCenter, onRadiusChange, editable, hasCircle: !!circle })
  useEffect(() => {
    cbRef.current = { onOpenDossier, onPickCenter, onRadiusChange, editable, hasCircle: !!circle }
  }, [onOpenDossier, onPickCenter, onRadiusChange, editable, circle])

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
    map.on('click', (e: L.LeafletMouseEvent) => {
      const cb = cbRef.current
      if (cb.onPickCenter && (cb.editable || !cb.hasCircle)) cb.onPickCenter(e.latlng.lat, e.latlng.lng)
    })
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

  // Círculo do raio + alças (centro e raio) quando editável.
  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    circleRef.current?.remove()
    centerRef.current?.remove()
    handleRef.current?.remove()
    circleRef.current = centerRef.current = handleRef.current = null
    if (!circle) return
    const color = primaryColor()
    const c = L.circle([circle.lat, circle.lon], {
      radius: circle.km * 1000, color, weight: 2, dashArray: '6 6', fillColor: color, fillOpacity: 0.06, interactive: false,
    }).addTo(map)
    circleRef.current = c
    if (!editable) return

    const center = L.marker([circle.lat, circle.lon], {
      draggable: true, icon: handleIcon('h-4 w-4 cursor-move rounded-full border-2 border-background bg-primary shadow'), title: 'Arraste para mudar o centro',
    }).addTo(map)
    const handle = L.marker(eastPoint(circle.lat, circle.lon, circle.km), {
      draggable: true, icon: handleIcon('h-4 w-4 cursor-ew-resize rounded-full border-2 border-primary bg-background shadow'), title: 'Arraste para mudar o raio',
    }).addTo(map)
    center.on('drag', (e) => {
      const ll = (e.target as L.Marker).getLatLng()
      c.setLatLng(ll)
      handle.setLatLng(eastPoint(ll.lat, ll.lng, c.getRadius() / 1000))
    })
    center.on('dragend', (e) => {
      const ll = (e.target as L.Marker).getLatLng()
      cbRef.current.onPickCenter?.(ll.lat, ll.lng)
    })
    const kmFrom = (ll: L.LatLng) => {
      const ctr = c.getLatLng()
      return Math.min(MAX_KM, Math.max(MIN_KM, Math.round(distanceKm(ctr.lat, ctr.lng, ll.lat, ll.lng))))
    }
    handle.on('drag', (e) => c.setRadius(kmFrom((e.target as L.Marker).getLatLng()) * 1000))
    handle.on('dragend', (e) => {
      const km = kmFrom((e.target as L.Marker).getLatLng())
      const ctr = c.getLatLng()
      handle.setLatLng(eastPoint(ctr.lat, ctr.lng, km))
      cbRef.current.onRadiusChange?.(km)
    })
    centerRef.current = center
    handleRef.current = handle
  }, [circle, editable])

  // Enquadramento quando o local/busca muda.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !circleRef.current) return
    map.flyToBounds(circleRef.current.getBounds(), { paddingTopLeft: [leftInset + 24, 40], paddingBottomRight: [40, 40], duration: 0.8 })
  }, [fitKey, leftInset])

  // Pinos por situação.
  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    const markers = markersRef.current
    const seen = new Set<string>()
    for (const { company: c, situation } of items) {
      const p = placeOf(c)
      if (p.lat === null || p.lon === null) continue
      seen.add(c.id)
      const out = !!circle && distanceKm(circle.lat, circle.lon, p.lat, p.lon) > circle.km
      const html = `<div class="h-3.5 w-3.5 rounded-full border-2 border-background shadow ${situationDot[situation]}${out ? ' opacity-50' : ''}"></div>`
      const icon = L.divIcon({ className: '', html, iconSize: [14, 14], iconAnchor: [7, 7] })
      const popup = buildCompanyPopup(c, situation, (id) => cbRef.current.onOpenDossier(id))
      const existing = markers.get(c.id)
      if (existing) {
        existing.setIcon(icon)
        existing.setPopupContent(popup)
        continue
      }
      const m = L.marker([p.lat, p.lon], { icon }).bindPopup(popup, { closeButton: false, offset: [0, -4] })
      layer.addLayer(m)
      markers.set(c.id, m)
    }
    for (const [id, m] of markers) {
      if (!seen.has(id)) {
        layer.removeLayer(m)
        markers.delete(id)
      }
    }
  }, [items, circle])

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
