'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, Pencil, TriangleAlert } from 'lucide-react'
import type { ActaPartidoLiga } from '@/lib/ligas/actaPartidoLigaDb'
import { horaEnZona, horaConSegundos } from '@/lib/formatoFecha'
import { useZonaClub } from '@/components/ProveedorZonaClub'

type SetActa = Omit<ActaPartidoLiga['sets'][number], 'local' | 'visitante'> & {
  /** `null` (feature #1110): el set se jugó antes de empezar a anotar y no se saben sus puntos. */
  local: number | null
  visitante: number | null
  /** Feature #1110: tanteo con el que se empezó a anotar un set ya en juego. */
  desde?: { local: number; visitante: number }
}

const CLASE_ANOTACION = 'inline-flex items-center gap-1 rounded-lg border px-1.5 py-0.5 font-body text-xs tabular-nums'
const CLASE_LOCAL = `${CLASE_ANOTACION} border-club/30 bg-club/10 font-semibold text-club`
const CLASE_VISITANTE = `${CLASE_ANOTACION} border-line bg-marfil font-semibold text-ink`
const CLASE_CORRECCION = `${CLASE_ANOTACION} border-danger/40 bg-surface text-danger`
const CLASE_IRREGULAR = 'border-warning bg-warning/10 text-ink'
const CLASE_MANUAL = `${CLASE_ANOTACION} border-dashed border-line bg-surface text-text-secondary`

/**
 * Un set del acta (feature #876): «Set N», su marcador final y sus horas. Si
 * el árbitro lo anotó punto a punto, la fila se despliega (`aria-expanded`) y
 * muestra cómo se fueron sumando los puntos: el marcador tras cada anotación,
 * en verde cuando puntúa el local y en marfil cuando puntúa el visitante, con
 * las correcciones (−) en rojo y los puntos escritos a mano con un lápiz.
 * Sin anotaciones (solo se escribió el contaje final), la fila no despliega:
 * el acta refleja únicamente el resultado del set. Un set con puntos
 * irregulares (aceptados por el árbitro tras el aviso) lleva su etiqueta, y
 * cada anotación irregular se distingue con el color de aviso. Debajo de la
 * fila, los tiempos muertos del set (feature #1019): el equipo y la hora.
 * También pinta los sets de la cronología del marcador en directo (feature
 * #1110, `ModalCronologiaPartido`).
 */
export default function SetDelActa({ indice, set, localNombre, visitanteNombre }: { indice: number; set: SetActa; localNombre: string; visitanteNombre: string }) {
  const zona = useZonaClub()
  const [abierto, setAbierto] = useState(false)
  const { puntos } = set
  const tiemposMuertos = set.tiemposMuertos ?? []
  const desplegable = puntos.length > 0
  const horas = `${set.inicioEn ? horaEnZona(set.inicioEn, zona) : '-'} – ${set.finEn ? horaEnZona(set.finEn, zona) : '-'}`

  const fila = (
    <>
      <span className="w-12 shrink-0 text-left text-text-secondary">Set {indice + 1}</span>
      {set.local === null ? (
        <span className="text-text-secondary">Sin puntos anotados</span>
      ) : (
        <span className="font-display text-lg font-bold text-ink">
          {set.local} - {set.visitante}
        </span>
      )}
      {set.irregular && (
        <span className="flex items-center gap-1 rounded-lg border border-warning bg-warning/10 px-1.5 py-0.5 text-xs font-semibold text-ink">
          <TriangleAlert size={12} strokeWidth={1.75} aria-hidden="true" />
          Irregular
        </span>
      )}
      {set.local !== null && <span className="ml-auto text-xs text-text-secondary">{horas}</span>}
      {desplegable &&
        (abierto ? (
          <ChevronUp size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
        ) : (
          <ChevronDown size={18} strokeWidth={1.75} className="shrink-0 text-text-secondary" aria-hidden="true" />
        ))}
    </>
  )

  return (
    <li className="border-b border-line last:border-b-0">
      {desplegable ? (
        <button
          type="button"
          aria-expanded={abierto}
          aria-label={`Evolución del set ${indice + 1}`}
          onClick={() => setAbierto((v) => !v)}
          className="flex w-full items-center gap-3 py-2 font-body text-sm hover:bg-marfil"
        >
          {fila}
        </button>
      ) : (
        <div className="flex items-center gap-3 py-2 font-body text-sm">{fila}</div>
      )}

      {tiemposMuertos.length > 0 && (
        <p className="pb-2 font-body text-xs text-text-secondary">
          Tiempos muertos:{' '}
          {tiemposMuertos.map((t) => `${t.equipo === 'local' ? localNombre : visitanteNombre} (${horaEnZona(t.en, zona)})`).join(', ')}
        </p>
      )}

      {desplegable && abierto && (
        <div className="flex flex-col gap-2 pb-3">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-body text-xs text-text-secondary">
            <span className="flex items-center gap-1">
              <span className={CLASE_LOCAL}>1-0</span> punto de {localNombre}
            </span>
            <span className="flex items-center gap-1">
              <span className={CLASE_VISITANTE}>0-1</span> punto de {visitanteNombre}
            </span>
          </p>
          {set.desde && (
            <p className="font-body text-xs text-text-secondary">
              Se empezó a anotar con {set.desde.local}-{set.desde.visitante}.
            </p>
          )}
          <ol className="flex flex-wrap gap-1" aria-label={`Marcador tras cada anotación del set ${indice + 1}`}>
            {puntos.map((p, i) => {
              const clase = p.irregular ? `${CLASE_ANOTACION} ${CLASE_IRREGULAR}` : p.tipo === 'correccion' ? CLASE_CORRECCION : p.tipo === 'manual' ? CLASE_MANUAL : (puntos[i - 1]?.local ?? set.desde?.local ?? 0) < p.local ? CLASE_LOCAL : CLASE_VISITANTE
              const tipoTexto = p.tipo === 'correccion' ? 'corrección' : p.tipo === 'manual' ? 'puntos escritos' : 'punto'
              const etiqueta = p.irregular ? `${tipoTexto} irregular` : tipoTexto
              return (
                <li key={i} className={clase} title={`${horaConSegundos(p.en, zona)} · ${etiqueta}`}>
                  {p.tipo === 'manual' && <Pencil size={10} strokeWidth={1.75} aria-label="Puntos escritos" />}
                  {p.tipo === 'correccion' && <span aria-label="Corrección">−</span>}
                  {p.local}-{p.visitante}
                </li>
              )
            })}
          </ol>
          <p className="font-body text-xs text-text-secondary">
            {puntos.length} {puntos.length === 1 ? 'anotación' : 'anotaciones'} · «−» marca una corrección y el lápiz, puntos escritos a mano
            {puntos.some((p) => p.irregular) && '; en amarillo, puntos irregulares aceptados por el árbitro'}.
          </p>
        </div>
      )}
    </li>
  )
}
