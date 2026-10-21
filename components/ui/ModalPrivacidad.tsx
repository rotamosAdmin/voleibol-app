'use client'

import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { FileText } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import type { PoliticaPrivacidad } from '@/app/api/privacidad/route'
import { fechaVersion } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

// El parser de Markdown (react-markdown + remark-gfm) pesa y esta modal está en
// casi todas las pantallas: se descarga solo al abrirla (techdebt #900).
const ContenidoTextoLegal = dynamic(() => import('@/app/privacidad/ContenidoTextoLegal'), {
  loading: () => <p className="font-body text-sm text-text-secondary">Cargando…</p>,
})

/**
 * Política de privacidad en una modal grande con `X` (feature #863): quien la
 * abre desde dentro de la app ve que la aplicación "sigue ahí" detrás, en
 * lugar de una página completa que la sustituye. La ruta `/privacidad` sigue
 * existiendo para el enlace del email de invitación y el acceso directo.
 */
export default function ModalPrivacidad({ onCerrar }: { onCerrar: () => void }) {
  const zona = useZonaClub()
  // `undefined` = cargando; `null` = el club no ha publicado política; `false` = error.
  const [politica, setPolitica] = useState<PoliticaPrivacidad | null | false | undefined>(undefined)

  useEffect(() => {
    let vigente = true
    fetch('/api/privacidad')
      .then((respuesta) => {
        if (!respuesta.ok) throw new Error('No se pudo cargar')
        return respuesta.json() as Promise<PoliticaPrivacidad | null>
      })
      .then((resultado) => vigente && setPolitica(resultado))
      .catch(() => vigente && setPolitica(false))
    return () => {
      vigente = false
    }
  }, [])

  return (
    <Modal titulo="Política de privacidad" onCerrar={onCerrar} ancho="xl" conCerrar>
      {politica && (
        <p className="-mt-2 mb-4 font-body text-xs text-text-secondary">
          Última actualización: {fechaVersion(politica.vigenteDesde, zona)} · Versión {politica.version}
        </p>
      )}
      {politica === undefined && <p className="font-body text-sm text-text-secondary">Cargando…</p>}
      {politica && <ContenidoTextoLegal contenido={politica.contenido} />}
      {politica === null && (
        <EmptyState
          icono={<FileText size={48} className="text-club" />}
          titulo="Política no publicada"
          descripcion="El club todavía no ha publicado su política de privacidad."
        />
      )}
      {politica === false && (
        <EmptyState
          icono={<FileText size={48} className="text-club" />}
          titulo="No se ha podido cargar"
          descripcion="Inténtalo de nuevo en unos instantes."
        />
      )}
    </Modal>
  )
}
