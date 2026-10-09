import { Shield, Palette, Settings, User, Info, type LucideIcon } from 'lucide-react'

export type IdPestanaAjustes = 'identidad' | 'apariencia' | 'general' | 'administrador' | 'informacion'

/**
 * Pestañas de Ajustes (feature #670, épica #669) — orden, etiquetas e
 * iconos del mockup `public/Mocks/adjustments/Identidad_Desktop.png`.
 * Sin Temporadas ni Pabellones/Canchas: ya tienen su propio módulo.
 * `titulo` es la cabecera del contenido de cada pestaña en su mockup.
 */
export const PESTANAS_AJUSTES: { id: IdPestanaAjustes; etiqueta: string; titulo: string; Icono: LucideIcon }[] = [
  { id: 'identidad', etiqueta: 'Identidad', titulo: 'Identidad del club', Icono: Shield },
  { id: 'apariencia', etiqueta: 'Apariencia', titulo: 'Apariencia', Icono: Palette },
  { id: 'general', etiqueta: 'General', titulo: 'General', Icono: Settings },
  { id: 'administrador', etiqueta: 'Administrador', titulo: 'Administrador', Icono: User },
  { id: 'informacion', etiqueta: 'Información', titulo: 'Información', Icono: Info },
]

export const hrefPestanaAjustes = (id: IdPestanaAjustes) => `/admin/ajustes/${id}`
