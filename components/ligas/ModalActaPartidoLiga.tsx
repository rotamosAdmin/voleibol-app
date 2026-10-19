'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { obtenerActaLiga } from '@/app/arbitro/actions'
import Modal from '@/components/ui/Modal'
import type { ActaPartidoLiga, PartidoLigaVista } from '@/lib/ligas/resultadosLigaDb'
import SetDelActa from './SetDelActa'
import { textoDiaHoraLiga } from './textoPartidoLiga'

function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line py-2 last:border-b-0">
      <dt className="font-body text-sm text-text-secondary">{etiqueta}</dt>
      <dd className="text-right font-body text-sm font-medium text-ink">{children}</dd>
    </div>
  )
}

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
          <>
            <dl>
              <Dato etiqueta="Árbitro">{acta.arbitroInicia ?? 'Sin registrar'}</Dato>
              {acta.arbitroFinaliza && <Dato etiqueta="Lo finalizó">{acta.arbitroFinaliza}</Dato>}
              <Dato etiqueta="Inicio del partido">{acta.inicioEn ? textoDiaHoraLiga(acta.inicioEn) : '-'}</Dato>
              <Dato etiqueta="Fin del partido">{acta.finEn ? textoDiaHoraLiga(acta.finEn) : '-'}</Dato>
              {ausente && <Dato etiqueta="No se presentó">{ausente}</Dato>}
            </dl>

            {acta.sets.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="font-body text-sm font-bold text-ink">Sets</h3>
                <ul>
                  {acta.sets.map((set, i) => (
                    <SetDelActa key={i} indice={i} set={set} localNombre={partido.localNombre} visitanteNombre={partido.visitanteNombre} />
                  ))}
                </ul>
              </div>
            )}

            {acta.correcciones.length > 0 && (
              <div className="flex flex-col gap-1">
                <h3 className="font-body text-sm font-bold text-ink">Correcciones</h3>
                <ul>
                  {acta.correcciones.map((correccion, i) => (
                    <li key={i} className="border-b border-line py-2 font-body text-sm text-ink last:border-b-0">
                      Resultado corregido por {correccion.nombre ?? 'una persona que ya no está'} · {textoDiaHoraLiga(correccion.en)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}
