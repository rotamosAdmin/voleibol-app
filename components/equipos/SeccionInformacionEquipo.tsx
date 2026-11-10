'use client'

import { ReactNode, useState } from 'react'
import { CalendarDays, Trophy } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import RachaEquipo from './RachaEquipo'
import { CampoSelect } from '@/components/ui/Campo'
import { EscudoEquipo } from '@/components/deportista/ClasificacionCard'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { fechaCorta, horaEnZona } from '@/lib/formatoFecha'
import { TEXTO_FECHA_POR_CONFIRMAR } from '@/lib/partidos/fechaPorConfirmar'
import { textoPosicion } from '@/lib/partidos/posicionEquipo'
import type { CompeticionEquipo, InformacionDeEquipo } from '@/lib/equipos/obtenerInformacionEquipo'
import type { BalanceSede, InformacionEquipo } from '@/lib/equipos/informacionEquipo'
import GraficoEvolucion from './GraficoEvolucion'
import ListaResultadosEquipo from './ListaResultadosEquipo'

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-6 border-t border-line pt-5">
      <h3 className="mb-3 font-display text-sm font-semibold uppercase tracking-wide text-ink">{titulo}</h3>
      {children}
    </section>
  )
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-body text-xs text-text-secondary">{etiqueta}</dt>
      <dd className="font-display text-xl font-bold text-ink">{valor}</dd>
    </div>
  )
}

function par(a: number | null, b: number | null): string {
  return a == null || b == null ? '—' : `${a} - ${b}`
}

function Resumen({ competicion }: { competicion: CompeticionEquipo }) {
  const c = competicion.cifras
  const racha = competicion.informacion?.racha ?? []
  if (!c) return null
  return (
    <Bloque titulo="Resumen">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        <Cifra etiqueta="Posición" valor={c.posicion ? `${textoPosicion(c.posicion)} de ${competicion.totalEquipos}` : '—'} />
        <Cifra etiqueta="Puntos" valor={c.puntos == null ? '—' : String(c.puntos)} />
        <Cifra etiqueta="Ganados / jugados" valor={c.ganados == null || c.jugados == null ? '—' : `${c.ganados} / ${c.jugados}`} />
        <Cifra etiqueta="% de victorias" valor={c.porcentajeVictorias == null ? '—' : `${c.porcentajeVictorias} %`} />
        <Cifra etiqueta="Sets a favor - en contra" valor={par(c.setsFavor, c.setsContra)} />
        <Cifra
          etiqueta="Diferencia de sets"
          valor={c.setsFavor == null || c.setsContra == null ? '—' : `${c.setsFavor - c.setsContra > 0 ? '+' : ''}${c.setsFavor - c.setsContra}`}
        />
        <Cifra etiqueta="Puntos a favor - en contra" valor={par(c.puntosFavor, c.puntosContra)} />
        <Cifra
          etiqueta="Diferencia de puntos"
          valor={c.puntosFavor == null || c.puntosContra == null ? '—' : `${c.puntosFavor - c.puntosContra > 0 ? '+' : ''}${c.puntosFavor - c.puntosContra}`}
        />
      </dl>
      {racha.length > 0 && (
        <div className="mt-4">
          <RachaEquipo racha={racha} />
        </div>
      )}
      {competicion.faltaResultadoManual && (
        <p className="mt-3 font-body text-xs text-text-secondary">
          A la clasificación oficial le falta sumar algún resultado añadido a mano: las cifras pueden diferir de las de los partidos.
        </p>
      )}
    </Bloque>
  )
}

function Evolucion({ informacion }: { informacion: InformacionEquipo }) {
  if (informacion.evolucion.length === 0) return null
  return (
    <Bloque titulo="Evolución por jornada">
      <div className="grid gap-6 md:grid-cols-2">
        <GraficoEvolucion titulo="Puntos acumulados" puntos={informacion.evolucion} magnitud="puntos" />
        <GraficoEvolucion titulo="Posición en la clasificación" puntos={informacion.evolucion} magnitud="posicion" />
      </div>
      <p className="mt-3 font-body text-xs text-text-secondary">
        Calculada con los resultados de cada jornada; la posición es orientativa porque el desempate oficial puede diferir.
        {informacion.coincideConOficial === false && ' Los puntos finales no coinciden con los de la clasificación oficial (sanciones o resultados añadidos a mano).'}
      </p>
    </Bloque>
  )
}

function FilaBalance({ etiqueta, sede }: { etiqueta: string; sede: BalanceSede }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="py-1.5 text-left text-xs font-normal text-text-secondary">
        {etiqueta}
      </th>
      <td className="py-1.5 text-right text-ink">{sede.jugados}</td>
      <td className="py-1.5 text-right text-ink">{sede.ganados}</td>
      <td className="py-1.5 text-right text-ink">{sede.perdidos}</td>
      <td className="py-1.5 text-right text-ink">{sede.setsFavor} - {sede.setsContra}</td>
    </tr>
  )
}

function LocalVisitante({ informacion }: { informacion: InformacionEquipo }) {
  if (informacion.local.jugados + informacion.visitante.jugados === 0) return null
  return (
    <Bloque titulo="Local frente a visitante">
      <table className="w-full table-fixed font-body text-sm">
        <thead>
          <tr className="text-xs text-text-secondary">
            <th scope="col" className="w-[28%] pb-1 text-left font-normal">
              <span className="sr-only">Sede</span>
            </th>
            <th scope="col" className="pb-1 text-right font-normal">Jugados</th>
            <th scope="col" className="pb-1 text-right font-normal">Ganados</th>
            <th scope="col" className="pb-1 text-right font-normal">Perdidos</th>
            <th scope="col" className="pb-1 text-right font-normal">Sets</th>
          </tr>
        </thead>
        <tbody>
          <FilaBalance etiqueta="Local" sede={informacion.local} />
          <FilaBalance etiqueta="Visitante" sede={informacion.visitante} />
        </tbody>
      </table>
    </Bloque>
  )
}

function Proximos({ informacion, proveedorCode }: { informacion: InformacionEquipo; proveedorCode: string }) {
  const zona = useZonaClub()
  return (
    <Bloque titulo="Próximos partidos">
      {informacion.proximos.length === 0 ? (
        <EmptyState
          sinMarco
          compacta
          icono={<CalendarDays size={32} className="text-club" aria-hidden="true" />}
          titulo="Sin partidos pendientes"
          descripcion="No quedan partidos por jugar en esta competición."
        />
      ) : (
        <ul className="flex flex-col">
          {informacion.proximos.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2 last:border-b-0">
              <span className="w-16 shrink-0 font-body text-xs text-text-secondary">{p.jornada ? `Jornada ${p.jornada}` : ''}</span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <EscudoEquipo clubIdExterno={p.rivalClubIdExterno} proveedorCode={proveedorCode} />
                <span className="min-w-0 truncate font-body text-sm text-ink">
                  <span className="text-text-secondary">{p.esLocal ? 'vs' : '@'}</span> {p.rival}
                </span>
              </span>
              <span className="font-body text-xs text-text-secondary">
                {p.fechaPorConfirmar
                  ? TEXTO_FECHA_POR_CONFIRMAR
                  : `${fechaCorta(p.fechaHora, zona)} · ${horaEnZona(new Date(p.fechaHora), zona)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Bloque>
  )
}

function ContenidoCompeticion({ competicion }: { competicion: CompeticionEquipo }) {
  const { informacion } = competicion
  if (!competicion.cifras && !informacion) {
    return (
      <EmptyState
        icono={<Trophy size={48} className="text-club" aria-hidden="true" />}
        titulo="Sin datos de la competición"
        descripcion="Todavía no hay clasificación ni partidos sincronizados de esta competición."
      />
    )
  }
  return (
    <>
      <Resumen competicion={competicion} />
      {informacion && (
        <>
          <Evolucion informacion={informacion} />
          <Bloque titulo="Resultados">
            <ListaResultadosEquipo resultados={informacion.resultados} proveedorCode={competicion.proveedorCode} />
          </Bloque>
          <LocalVisitante informacion={informacion} />
          <Proximos informacion={informacion} proveedorCode={competicion.proveedorCode} />
        </>
      )}
    </>
  )
}

/**
 * Feature #1066: información de un equipo en la temporada en curso, una
 * competición cada vez (selector si el equipo tiene varias; la vigente por
 * defecto). Un solo componente para la pestaña Evolución de Admin y las
 * páginas de solo lectura de Entrenador, Deportista y Familia. Sin mockup:
 * bloques con título y separador de 1 px, sin tarjetas. Los datos de
 * jugadoras y rotaciones, cuando existan, entran como bloques nuevos.
 */
export default function SeccionInformacionEquipo({ informacion }: { informacion: InformacionDeEquipo }) {
  const [elegida, setElegida] = useState(informacion.competiciones[0]?.competicionId ?? '')
  const competicion = informacion.competiciones.find((c) => c.competicionId === elegida) ?? informacion.competiciones[0]

  if (!competicion) {
    return (
      <EmptyState
        icono={<Trophy size={48} className="text-club" aria-hidden="true" />}
        titulo="Sin competición"
        descripcion="Este equipo todavía no tiene ninguna competición enlazada en la temporada."
      />
    )
  }

  return (
    <div>
      {informacion.competiciones.length > 1 ? (
        <div className="max-w-md">
          <label htmlFor="competicion-equipo" className="mb-1 block font-body text-xs text-text-secondary">
            Competición
          </label>
          <CampoSelect id="competicion-equipo" value={competicion.competicionId} onChange={(e) => setElegida(e.target.value)}>
            {informacion.competiciones.map((c) => (
              <option key={c.competicionId} value={c.competicionId}>
                {c.etiqueta}
              </option>
            ))}
          </CampoSelect>
        </div>
      ) : (
        <p className="font-body text-sm text-text-secondary">{competicion.etiqueta}</p>
      )}
      <ContenidoCompeticion competicion={competicion} />
    </div>
  )
}
