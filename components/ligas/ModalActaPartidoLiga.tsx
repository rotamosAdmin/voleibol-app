'use client'

import { useEffect, useState } from 'react'
import { obtenerActaLiga } from '@/app/arbitro/actions'
import Modal from '@/components/ui/Modal'
import type { ActaPartidoLiga } from '@/lib/ligas/actaPartidoLigaDb'
import type { PartidoLigaVista } from '@/lib/ligas/partidosLigaVista'
import ContenidoActaPartidoLiga from './ContenidoActaPartidoLiga'

/**
 * Acta de un partido de liga (feature #876): quién lo arbitró, hora de inicio
 * y fin del partido y de cada set, el marcador por sets, quién no se presentó
 * y las correcciones posteriores a la finalización. Se carga al abrirla (lleva
 * nombres de personas) con los mismos permisos que llevar el partido.
 */
export default function ModalActaPartidoLiga({ partido, onCerrar }: { partido: PartidoLigaVista; onCerrar: () => void }) {
  const [acta, setActa] = useState<ActaPartidoLiga | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    obtenerActaLiga(partido.id)
      .then((resultado) => {
        if (!vigente) return
        if (resultado.ok) setActa(resultado.acta)
        else setError(resultado.error)
      })
      .catch(() => vigente && setError('No se ha podido cargar el acta. Inténtalo de nuevo.'))
    return () => {
      vigente = false
    }
  }, [partido.id])

  const ausente = partido.ausenteId === partido.localId ? partido.localNombre : partido.ausenteId === partido.visitanteId ? partido.visitanteNombre : null

  return (
    <Modal titulo="Acta del partido" onCerrar={onCerrar} ancho="md" conCerrar>
      <div className="flex flex-col gap-4 pr-8">
        <p className="font-body text-sm text-text-secondary">
          {partido.localNombre} - {partido.visitanteNombre} · {partido.ligaNombre} · Jornada {partido.jornadaNumero}
        </p>

        {error && (
          <p role="alert" className="font-body text-sm text-danger">
            {error}
          </p>
        )}
        {!acta && !error && <p className="font-body text-sm text-text-secondary">Cargando el acta…</p>}

        {acta && (
          <ContenidoActaPartidoLiga acta={{ ...acta, localNombre: partido.localNombre, visitanteNombre: partido.visitanteNombre, ausenteNombre: ausente }} />
        )}
      </div>
    </Modal>
  )
}
