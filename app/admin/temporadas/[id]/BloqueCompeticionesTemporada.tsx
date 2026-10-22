'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, ChevronRight, Plus, RefreshCw, Trophy } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import KpiCard from '@/components/ui/KpiCard'
import PrimaryButton from '@/components/ui/PrimaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import {
  agruparCompeticiones,
  esSincronizable,
  resumenCompeticiones,
  textoSincronizacionTemporada,
  type GrupoCompeticion,
  type CatalogoOpcion,
  type CompeticionRow,
  type ProveedorOpcion,
} from '@/lib/temporadas/competicionesDeTemporada'
import type { EquipoOpcion } from '@/lib/partidos/gestionPartidos'
import { sincronizarCompeticionAction, sincronizarTemporadaAction } from '../competicionesSincronizacionActions'
import ModalCompeticion from './ModalCompeticion'

/** Filas de «Últimas competiciones configuradas» (mockup). */
export const MAX_ULTIMAS_COMPETICIONES = 5

/** Clave de `sincronizando` mientras corre «Actualizar todo» (las demás son la clave de cada competición). */
const SINCRONIZAR_TODO = 'todo'

/**
 * Columna «Competiciones de la temporada» (feature #754, mockup
 * `docs/mockups/seasons/Temporadas_Desktop.png`): cabecera de tarjeta como
 * `BloqueEquiposTemporada` con «Gestionar competiciones», franja de cuatro
 * `KpiCard` compactas con los estados reales de `estado_sync` («Con
 * errores» en `danger` y enlazada al listado filtrado si hay alguna) y
 * «Últimas competiciones configuradas»: las 5 más recientes, agrupando los
 * equipos del club en una misma competición. Cada una abre su detalle
 * (`ModalCompeticion`: clasificación, sincronizar, editar, borrar) y, junto
 * a su `ChevronRight`, se sincroniza con un `RefreshCw` (todas sus filas,
 * una por equipo); otro `RefreshCw` junto al título de la lista sincroniza
 * la temporada entera («Actualizar todo»). Ninguno en una temporada
 * cerrada ni para competiciones manuales.
 */
export default function BloqueCompeticionesTemporada({
  temporadaId,
  temporadaCerrada,
  competiciones,
  equipos,
  proveedores,
  catalogo,
}: {
  temporadaId: string
  temporadaCerrada: boolean
  competiciones: CompeticionRow[]
  equipos: EquipoOpcion[]
  proveedores: ProveedorOpcion[]
  catalogo: CatalogoOpcion[]
}) {
  const router = useRouter()
  const [abierta, setAbierta] = useState<CompeticionRow[] | null>(null)
  const [sincronizando, setSincronizando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tono: 'exito' | 'error'; texto: string } | null>(null)
  const hrefListado = `/admin/temporadas/${temporadaId}/competiciones`
  const resumen = resumenCompeticiones(competiciones)
  const ultimas = agruparCompeticiones(competiciones).slice(0, MAX_ULTIMAS_COMPETICIONES)

  const puedeSincronizar = !temporadaCerrada && competiciones.some(esSincronizable)

  async function sincronizarTodo() {
    setSincronizando(SINCRONIZAR_TODO)
    setAviso(null)
    const resultado = await sincronizarTemporadaAction(temporadaId)
    setSincronizando(null)
    setAviso(resultado.ok ? textoSincronizacionTemporada(resultado) : { tono: 'error', texto: resultado.error })
    router.refresh()
  }

  // Una competición con varios equipos del club son varias filas: se
  // sincronizan todas, una tras otra, y se avisa del primer fallo.
  async function sincronizarGrupo(grupo: GrupoCompeticion) {
    setSincronizando(grupo.clave)
    setAviso(null)
    let fallo: string | null = null
    for (const c of grupo.competiciones.filter(esSincronizable)) {
      const resultado = await sincronizarCompeticionAction(c.id)
      if (!resultado.ok && !fallo) fallo = grupo.competiciones.length > 1 ? `${c.equipoNombre}: ${resultado.error}` : resultado.error
    }
    setSincronizando(null)
    setAviso(fallo ? { tono: 'error', texto: `${grupo.etiqueta} · ${fallo}` } : { tono: 'exito', texto: `${grupo.etiqueta} actualizada.` })
    router.refresh()
  }

  function alTerminar() {
    setAbierta(null)
    router.refresh()
  }

  return (
    <section className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-club/10 text-club" aria-hidden="true">
            <Trophy size={24} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold uppercase leading-tight text-ink">Competiciones de la temporada</h2>
            <p className="mt-1 font-body text-sm text-text-secondary">Configura las competiciones en las que participa cada equipo.</p>
          </div>
        </div>
        <PrimaryButton type="button" onClick={() => router.push(hrefListado)} className="h-9 shrink-0 self-end px-3 text-sm">
          Gestionar competiciones
        </PrimaryButton>
      </div>

      {competiciones.length === 0 ? (
        <EmptyState
          compacta
          icono={<Trophy size={32} className="text-club" />}
          titulo="Sin competiciones"
          descripcion={
            equipos.length === 0
              ? 'Esta temporada todavía no tiene ningún equipo al que enlazar una competición.'
              : 'Todavía no hay ninguna competición enlazada para esta temporada.'
          }
          primario={
            temporadaCerrada || equipos.length === 0
              ? undefined
              : { label: 'Nueva competición', icono: <Plus size={16} aria-hidden="true" />, onClick: () => router.push(`${hrefListado}?nuevo=1`) }
          }
        />
      ) : (
        <>
          {/* 2×2 en móvil y en un tercio de pantalla (`xl`): cuatro en fila no
              caben y «Competiciones totales» pisaba a «Sincronizadas»; en
              fila con divisores cuando el bloque ocupa todo el ancho (`lg`). */}
          <div className="grid grid-cols-2 divide-line rounded-lg bg-club/5 py-1 lg:grid-cols-4 lg:divide-x xl:grid-cols-2 xl:divide-x-0">
            <KpiCard compacta titulo="Competiciones totales" valor={resumen.total} />
            <KpiCard compacta titulo="Sincronizadas" valor={resumen.sincronizadas} />
            <KpiCard compacta titulo="Pendientes" valor={resumen.pendientes} />
            <KpiCard
              compacta
              titulo="Con errores"
              valor={resumen.errores}
              estado={resumen.errores > 0 ? 'error' : 'normal'}
              href={resumen.errores > 0 ? `${hrefListado}?estado=error` : undefined}
            />
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-body text-sm font-semibold text-ink">Últimas competiciones configuradas</h3>
              {puedeSincronizar && (
                <button
                  type="button"
                  onClick={sincronizarTodo}
                  disabled={sincronizando !== null}
                  className="rounded-lg p-1.5 text-text-secondary hover:bg-marfil hover:text-club disabled:opacity-50"
                  aria-label="Actualizar todas las competiciones"
                  title="Actualizar todas las competiciones"
                >
                  <RefreshCw size={18} aria-hidden="true" className={sincronizando === SINCRONIZAR_TODO ? 'animate-spin' : ''} />
                </button>
              )}
            </div>
            {aviso && (
              <p role="status" className={`font-body text-sm ${aviso.tono === 'error' ? 'text-danger' : 'text-success'}`}>
                {aviso.texto}
              </p>
            )}
            <ul className="flex flex-col gap-2">
              {ultimas.map((grupo) => (
                <li key={grupo.clave} className="flex items-center gap-1 rounded-lg border border-line bg-surface pr-1 hover:bg-marfil">
                  <button
                    type="button"
                    onClick={() => setAbierta(grupo.competiciones)}
                    className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left"
                  >
                    {grupo.proveedorEscudo ? (
                      // Feature #762: el logo del organizador en lugar de la copa.
                      // eslint-disable-next-line @next/next/no-img-element -- logo estático de public/organizadores/
                      <img src={grupo.proveedorEscudo} alt="" className="h-10 w-10 shrink-0 object-contain" />
                    ) : (
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
                        <Trophy size={20} />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-body text-sm font-medium text-ink">{grupo.etiqueta}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5">
                        <StatusBadge label={grupo.proveedorNombre} tono="neutral" />
                        {grupo.conError && <StatusBadge label="Con errores" tono="error" />}
                        {grupo.competiciones.every((c) => c.terminada) && <StatusBadge label="Terminada" tono="neutral" />}
                      </span>
                    </span>
                    <span className="shrink-0 font-body text-xs text-text-secondary">
                      {grupo.competiciones.length} {grupo.competiciones.length === 1 ? 'equipo' : 'equipos'}
                    </span>
                  </button>
                  {!temporadaCerrada && grupo.competiciones.some(esSincronizable) && (
                    <button
                      type="button"
                      onClick={() => sincronizarGrupo(grupo)}
                      disabled={sincronizando !== null}
                      className="shrink-0 rounded-lg p-1.5 text-text-secondary hover:bg-surface hover:text-club disabled:opacity-50"
                      aria-label={`Actualizar ${grupo.etiqueta}`}
                      title="Actualizar esta competición"
                    >
                      <RefreshCw size={16} aria-hidden="true" className={sincronizando === grupo.clave ? 'animate-spin' : ''} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAbierta(grupo.competiciones)}
                    tabIndex={-1}
                    aria-hidden="true"
                    className="shrink-0 rounded-lg p-1.5 text-text-secondary hover:text-ink"
                  >
                    <ChevronRight size={18} />
                  </button>
                </li>
              ))}
            </ul>
            <Link href={hrefListado} className="flex items-center gap-1.5 self-start font-body text-sm font-medium text-club hover:underline">
              Ver todas las competiciones
              <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </>
      )}

      {abierta && (
        <ModalCompeticion
          temporadaId={temporadaId}
          competiciones={abierta}
          equipos={equipos}
          proveedores={proveedores}
          catalogo={catalogo}
          temporadaCerrada={temporadaCerrada}
          onCerrar={() => setAbierta(null)}
          onSincronizado={alTerminar}
          onBorrado={alTerminar}
        />
      )}
    </section>
  )
}
