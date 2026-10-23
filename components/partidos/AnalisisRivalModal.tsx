'use client'

import { useEffect, useState } from 'react'
import { Volleyball, Trophy } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import EmptyState from '@/components/ui/EmptyState'
import StatusBadge from '@/components/ui/StatusBadge'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import { formatearDetalleSets } from '@/lib/formatearDetalleSets'
import {
  ETIQUETA_VALORACION_RIVAL,
  MINIMO_PARTIDOS_VALORACION_RIVAL,
  UMBRAL_VALORACION_RIVAL,
  type AnalisisRival,
  type CifrasEquipo,
  type ValoracionRival,
} from '@/lib/partidos/analisisRival'
import { textoPosicion } from '@/lib/partidos/posicionEquipo'
import { ETIQUETA_RESULTADO_MANUAL } from '@/lib/partidos/resultadoManual'
import type { CargarAnalisisRival } from './ProveedorAnalisisRival'
import ResultadosRival from './ResultadosRival'
import { fechaCorta } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type AnalisisRivalModalProps = {
  partidoId: string
  rival: string
  rivalClubIdExterno: string | null
  proveedorCode: string | null
  equipoNombre: string
  cargar: CargarAnalisisRival
  onCerrar: () => void
}

const TONO_VALORACION: Record<ValoracionRival, 'advertencia' | 'info' | 'exito'> = {
  mas_fuerte: 'advertencia',
  parejo: 'info',
  asequible: 'exito',
}

type Fila = { etiqueta: string; valor: (c: CifrasEquipo) => string | null }

function par(a: number | null, b: number | null): string | null {
  return a == null || b == null ? null : `${a} - ${b}`
}

function diferencia(a: number | null, b: number | null): string | null {
  if (a == null || b == null) return null
  const d = a - b
  return d > 0 ? `+${d}` : String(d)
}

const BALANCE: Fila[] = [
  { etiqueta: 'Posición', valor: (c) => textoPosicion(c.posicion) },
  { etiqueta: 'Puntos', valor: (c) => (c.puntos == null ? null : String(c.puntos)) },
  { etiqueta: 'Victorias / jugados', valor: (c) => (c.ganados == null || c.jugados == null ? null : `${c.ganados} / ${c.jugados}`) },
  { etiqueta: '% de victorias', valor: (c) => (c.porcentajeVictorias == null ? null : `${c.porcentajeVictorias} %`) },
  { etiqueta: 'Sets a favor - en contra', valor: (c) => par(c.setsFavor, c.setsContra) },
  { etiqueta: 'Diferencia de sets', valor: (c) => diferencia(c.setsFavor, c.setsContra) },
  { etiqueta: 'Puntos a favor - en contra', valor: (c) => par(c.puntosFavor, c.puntosContra) },
]

const CONTUNDENCIA: Fila[] = [
  { etiqueta: 'Victorias 3-0 / 3-1', valor: (c) => (c.ganados3 == null ? null : String(c.ganados3)) },
  { etiqueta: 'Victorias 3-2', valor: (c) => (c.ganados2 == null ? null : String(c.ganados2)) },
  { etiqueta: 'Derrotas 2-3', valor: (c) => (c.perdidos1 == null ? null : String(c.perdidos1)) },
  { etiqueta: 'Derrotas 0-3 / 1-3', valor: (c) => (c.perdidos0 == null ? null : String(c.perdidos0)) },
]

/**
 * Feature #799: análisis del rival de un partido, abierto al pulsar el
 * rival en el detalle del partido (`EquipoDetallePartido`), encima de él.
 * Balance y contundencia del rival frente a los de nuestro equipo, una
 * valoración orientativa y los enfrentamientos previos en la competición.
 * Sin mockup: la anatomía de los detalles de partido (cabecera con escudo,
 * secciones con `h3` y separadores de 1 px).
 */
export default function AnalisisRivalModal({
  partidoId,
  rival,
  rivalClubIdExterno,
  proveedorCode,
  equipoNombre,
  cargar,
  onCerrar,
}: AnalisisRivalModalProps) {
  const zona = useZonaClub()
  const [analisis, setAnalisis] = useState<AnalisisRival | null>(null)
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'error'>('cargando')

  useEffect(() => {
    let vigente = true
    cargar(partidoId)
      .then((resultado) => {
        if (!vigente) return
        setAnalisis(resultado)
        setEstado(resultado ? 'listo' : 'error')
      })
      .catch(() => {
        if (vigente) setEstado('error')
      })
    return () => {
      vigente = false
    }
  }, [cargar, partidoId])

  return (
    <Modal
      titulo={`Análisis de ${rival}`}
      cabecera={
        <div className="mb-3 flex items-center gap-3 pr-8">
          <EscudoEquipo clubIdExterno={rivalClubIdExterno} proveedorCode={proveedorCode} grande />
          <div className="min-w-0">
            <h2 className="font-body text-base font-bold text-ink">Análisis de {rival}</h2>
            {analisis?.cifrasRival && (
              <p className="font-body text-sm text-text-secondary">
                {textoPosicion(analisis.cifrasRival.posicion) ?? '—'} de {analisis.totalEquipos}
                {analisis.cifrasRival.puntos != null && ` · ${analisis.cifrasRival.puntos} puntos`}
              </p>
            )}
          </div>
        </div>
      }
      onCerrar={onCerrar}
      conCerrar
      ancho="md"
    >
      {estado === 'cargando' && <p className="font-body text-sm text-text-secondary">Cargando análisis…</p>}
      {estado === 'error' && <p className="font-body text-sm text-danger">No se ha podido cargar el análisis del rival.</p>}

      {analisis && (
        <>
          {!analisis.hayJornadas ? (
            <EmptyState sinMarco compacta icono={<Volleyball size={32} className="text-club" aria-hidden="true" />} titulo="Sin jornadas" descripcion="Todavía no se ha disputado ninguna jornada." />
          ) : !analisis.cifrasRival ? (
            <EmptyState sinMarco compacta icono={<Trophy size={32} className="text-club" aria-hidden="true" />} titulo="Sin clasificación" descripcion="No aparece en la clasificación de la competición." />
          ) : (
            <>
              {analisis.valoracion && (
                <div className="flex flex-col items-start gap-1">
                  <StatusBadge label={ETIQUETA_VALORACION_RIVAL[analisis.valoracion]} tono={TONO_VALORACION[analisis.valoracion]} />
                  <p className="font-body text-xs text-text-secondary">
                    Orientativa: compara el % de victorias de los dos equipos (más fuerte o asequible a partir de {UMBRAL_VALORACION_RIVAL} puntos de
                    diferencia).
                  </p>
                  {analisis.pocosDatos && (
                    <p className="font-body text-xs text-text-secondary">
                      Con menos de {MINIMO_PARTIDOS_VALORACION_RIVAL} partidos jugados hay pocos datos: la estimación no tiene por qué ser
                      acertada.
                    </p>
                  )}
                </div>
              )}
              <TablaComparativa titulo="Balance" filas={BALANCE} analisis={analisis} equipoNombre={equipoNombre} />
              <TablaComparativa titulo="Contundencia" filas={CONTUNDENCIA} analisis={analisis} equipoNombre={equipoNombre} />
            </>
          )}

          {/* Feature #868: tras Balance y Contundencia, antes de los enfrentamientos previos. */}
          <ResultadosRival resultados={analisis.resultadosRival ?? []} proveedorCode={analisis.proveedorCode} />

          <hr className="my-4 border-line" />
          <h3 className="font-body text-sm font-bold text-ink">Enfrentamientos previos</h3>
          {analisis.enfrentamientos.length === 0 ? (
            <EmptyState sinMarco compacta icono={<Volleyball size={32} className="text-club" aria-hidden="true" />} titulo="Sin enfrentamientos" descripcion="Todavía no os habéis enfrentado en esta competición." />
          ) : (
            <ul className="mt-2 flex flex-col">
              {analisis.enfrentamientos.map((e) => {
                const gano = e.setsFavor > e.setsContra
                const parciales = formatearDetalleSets(e.detalleSets)
                return (
                  <li key={e.partidoId} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
                    <span className="font-body text-sm text-ink">{fechaCorta(e.fechaHora, zona)}</span>
                    <span className="font-body text-xs text-text-secondary">{e.esLocal ? 'Local' : 'Visitante'}</span>
                    <span className={`font-display text-base font-bold ${gano ? 'text-club' : 'text-danger'}`}>
                      {e.setsFavor} - {e.setsContra}
                    </span>
                    {parciales && <span className="font-body text-xs text-text-secondary">{parciales}</span>}
                    {e.resultadoManual && <StatusBadge label={ETIQUETA_RESULTADO_MANUAL} tono="neutral" />}
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </Modal>
  )
}

function TablaComparativa({
  titulo,
  filas,
  analisis,
  equipoNombre,
}: {
  titulo: string
  filas: Fila[]
  analisis: AnalisisRival
  equipoNombre: string
}) {
  const rival = analisis.cifrasRival!
  const propias = analisis.cifrasPropias
  const visibles = filas.filter((f) => f.valor(rival) != null || (propias && f.valor(propias) != null))
  if (visibles.length === 0) return null

  return (
    <>
      <hr className="my-4 border-line" />
      <table className="w-full table-fixed font-body text-sm">
        <caption className="mb-2 text-left text-sm font-bold text-ink">{titulo}</caption>
        <thead>
          <tr className="text-xs text-text-secondary">
            <th scope="col" className="w-[45%] pb-1 text-left font-normal">
              <span className="sr-only">Dato</span>
            </th>
            <th scope="col" className="truncate pb-1 text-right font-medium text-ink" title={analisis.rival}>
              Rival
            </th>
            <th scope="col" className="truncate pb-1 text-right font-normal" title={equipoNombre}>
              {equipoNombre}
            </th>
          </tr>
        </thead>
        <tbody>
          {visibles.map((f) => (
            <tr key={f.etiqueta} className="border-t border-line">
              <th scope="row" className="py-1.5 text-left text-xs font-normal text-text-secondary">
                {f.etiqueta}
              </th>
              <td className="py-1.5 text-right font-semibold text-ink">{f.valor(rival) ?? '—'}</td>
              <td className="py-1.5 text-right text-text-secondary">{(propias && f.valor(propias)) ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
