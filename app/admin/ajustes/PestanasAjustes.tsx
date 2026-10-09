'use client'

import SegmentTabs from '@/components/ui/SegmentTabs'
import { useHrefActivo } from '@/lib/design/useHrefActivo'
import { PESTANAS_AJUSTES, hrefPestanaAjustes } from './pestanas'

/**
 * Pestañas de Ajustes como enlaces (feature #670): cada una es su propia
 * ruta, así que funcionan los enlaces directos y el "atrás" del navegador.
 * La activa sale de la URL, igual que en `AdminSidebar`/`TopTabs`.
 * Variante `bloque` de `SegmentTabs`, la del mockup (feature #672).
 */
export default function PestanasAjustes() {
  const opciones = PESTANAS_AJUSTES.map(({ id, etiqueta, Icono }) => ({
    id,
    etiqueta,
    icono: <Icono size={20} strokeWidth={1.75} />,
    href: hrefPestanaAjustes(id),
  }))
  const hrefActivo = useHrefActivo(opciones.map((opcion) => opcion.href))
  const activa = opciones.find((opcion) => opcion.href === hrefActivo)?.id ?? ''
  return <SegmentTabs opciones={opciones} activa={activa} variante="bloque" />
}
