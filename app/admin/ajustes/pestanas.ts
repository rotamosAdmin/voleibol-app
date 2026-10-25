import { ChartColumn, Handshake, Shield, Palette, Settings, User, type LucideIcon } from 'lucide-react'

export type IdPestanaAjustes = 'identidad' | 'apariencia' | 'general' | 'administrador' | 'patrocinadores' | 'kpi'

/**
 * Pestañas de Ajustes (feature #670, épica #669) — orden, etiquetas e
 * iconos del mockup `docs/mockups/adjustments/Identidad_Desktop.png`.
 * Sin Temporadas ni Pabellones/Canchas: ya tienen su propio módulo. Sin
 * "Información": el mockup no la tiene (retirada en la feature #672).
 * `titulo` es la cabecera del contenido de cada pestaña en su mockup.
 * Patrocinadores (feature #812), la última, como en
 * `docs/mockups/ads/Ajustes_Patrocinadores_Desktop.png`. KPI (feature #774),
 * sin mockup, después de Patrocinadores: las visitas de la web pública.
 */
export const PESTANAS_AJUSTES: { id: IdPestanaAjustes; etiqueta: string; titulo: string; Icono: LucideIcon }[] = [
  { id: 'identidad', etiqueta: 'Identidad', titulo: 'Identidad del club', Icono: Shield },
  { id: 'apariencia', etiqueta: 'Apariencia', titulo: 'Apariencia', Icono: Palette },
  { id: 'general', etiqueta: 'General', titulo: 'General', Icono: Settings },
  { id: 'administrador', etiqueta: 'Administración', titulo: 'Administración', Icono: User },
  { id: 'patrocinadores', etiqueta: 'Patrocinadores', titulo: 'Patrocinadores', Icono: Handshake },
  { id: 'kpi', etiqueta: 'KPI', titulo: 'KPI', Icono: ChartColumn },
]

export const hrefPestanaAjustes = (id: IdPestanaAjustes) => `/admin/ajustes/${id}`
