'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Shield, Users } from 'lucide-react'
import VolleyballIcon from '@/components/ui/VolleyballIcon'
import EmptyState from '@/components/ui/EmptyState'
import SegmentTabs from '@/components/ui/SegmentTabs'
import { InfoBlockCampo } from '@/components/ui/InfoBlock'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'
import type { MiEquipoDeportista } from '@/lib/deportista/obtenerMiEquipoDeportista'
import DetalleMiEquipoModal from './DetalleMiEquipoModal'

type MiEquipoCardProps = {
  equipo: MiEquipoDeportista
}

type Pestana = 'jugadores' | 'tecnico' | 'informacion'

/** Respaldo antes de medir el contenedor (issue #504) — mismo valor que el límite fijo previo. */
const LIMITE_AVATARES_INICIAL = 5

// Tamaño real de cada avatar de `FilaAvatares` (issue #504): ancho `w-14`
// (56px), alto = avatar `h-11` (44px) + `gap-1` (4px) + etiqueta a altura fija
// `h-8` (32px, 2 líneas de `text-xs`) = 80px. `gap-3` (12px) separa tanto
// filas como columnas en un `flex flex-wrap`. Sirve para calcular cuántos
// avatares caben en el espacio disponible sin tener que medir cada uno.
const AVATAR_ANCHO_PX = 56
const AVATAR_ALTO_PX = 80
const AVATAR_GAP_PX = 12

const PESTANAS: { id: Pestana; etiqueta: string }[] = [
  { id: 'jugadores', etiqueta: 'Jugadores' },
  { id: 'tecnico', etiqueta: 'Cuerpo técnico' },
  { id: 'informacion', etiqueta: 'Información' },
]

const TAMANO_CLASE = {
  tarjeta: { contenedor: 'h-11 w-11', icono: 22 },
  modal: { contenedor: 'h-12 w-12', icono: 24 },
} as const

/** Escudo de "Mi equipo" — mismo patrón `onError`→`Shield` que `EscudoEquipo` de `ClasificacionCard` (issues #460/#477). */
export function EscudoMiEquipo({ escudoUrl, tamano }: { escudoUrl: string | null; tamano: keyof typeof TAMANO_CLASE }) {
  const [fallo, setFallo] = useState(false)
  const { contenedor, icono } = TAMANO_CLASE[tamano]

  if (!escudoUrl || fallo) {
    return (
      <span className={`flex ${contenedor} shrink-0 items-center justify-center rounded-lg bg-line/40 text-text-secondary`} aria-hidden="true">
        <Shield size={icono} strokeWidth={1.75} />
      </span>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- escudo de una URL externa, sin optimizador de next/image
    <img
      src={escudoUrl}
      alt=""
      className={`${contenedor} shrink-0 rounded-lg object-contain`}
      onError={() => setFallo(true)}
    />
  )
}

export function iniciales(nombre: string): string {
  return nombre
    .split(' ')
    .map((p) => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

/**
 * Tarjeta "Mi equipo" del Dashboard del Jugador — componente contractual,
 * ver mockup `docs/mockups/components/miEquipo.png` (issue #441, épica #430). El
 * mockup rotula la tarjeta "Tu equipo"; se cambia a "Mi equipo" por
 * coherencia con el resto del dashboard (lo pide la propia issue).
 *
 * Escudo (issue #479, corrige la #441): mismo patrón `onError`→`Shield` que
 * `EscudoEquipo` de `ClasificacionCard` (issues #460/#477) — ver
 * `obtenerMiEquipoDeportista` para el origen de la URL.
 *
 * Toda la tarjeta abre `DetalleMiEquipoModal` (mismo patrón que
 * `ProximoPartidoCard`), salvo las pestañas (`stopPropagation`, cambian solo
 * qué contenido se ve dentro de la propia tarjeta). Sin mockup propio para
 * "Cuerpo técnico"/"Información" (issue #441, decisión explícita del
 * usuario): "Cuerpo técnico" muestra entrenador principal + secundario
 * (únicos roles que existen en `equipos`); "Información" muestra la ficha
 * del equipo (categoría/género/grupo/tipo de liga) vía `InfoBlockCampo`.
 *
 * El avatar del propio deportista (`jugador.esYo`) se destaca en verde
 * sólido sobre el resto en gris (decisión explícita del usuario, mismo
 * criterio de color-con-significado que el resto del sistema de diseño) y,
 * desde la issue #504, aparece siempre en primer lugar de la fila de
 * avatares (antes seguía el orden por dorsal/nombre heredado del backend, y
 * podía no ser visible). En el modal de detalle no hace falta la
 * distinción, cada fila ya lleva el nombre completo (mockup
 * `detalleMiEquipo.png`), pero desde la #504 sí se resalta su fila con
 * `bg-club/10` (mismo criterio que la fila propia de `ClasificacionCard`) —
 * ver `DetalleMiEquipoModal`.
 *
 * Issue #504: la fila de avatares ya no recorta a un número fijo. Desde que
 * la fila "Mi equipo"/Clasificación sincroniza su alto con la columna
 * derecha (`DeportistaGridPrincipal`, issue #510), la tarjeta dispone de más
 * alto del que necesitaba antes, y ese espacio quedaba en blanco bajo los 5
 * avatares. `contenidoRef` mide (mismo patrón `ResizeObserver` que
 * `DeportistaGridPrincipal`/`ResumenGridPrincipal`) el contenedor de la
 * pestaña activa — con `flex-1` ese contenedor ocupa toda la altura que le
 * deja el resto de la tarjeta — y de ahí se calcula cuántos avatares
 * (`AVATAR_ANCHO_PX`/`AVATAR_ALTO_PX`/`AVATAR_GAP_PX`) caben por fila y
 * cuántas filas caben, mostrando "+N Ver todos" solo cuando no quepan todos.
 * `LIMITE_AVATARES_INICIAL` es el respaldo mientras no se ha medido todavía
 * (primer render, igual que `alturaFila` en `DeportistaGridPrincipal`).
 */
export default function MiEquipoCard({ equipo }: MiEquipoCardProps) {
  const [pestana, setPestana] = useState<Pestana>('jugadores')
  const [detalleAbierto, setDetalleAbierto] = useState(false)
  const contenidoRef = useRef<HTMLDivElement>(null)
  const [maxAvatares, setMaxAvatares] = useState(LIMITE_AVATARES_INICIAL)

  useEffect(() => {
    const el = contenidoRef.current
    if (!el) return

    function recalcular() {
      if (!el) return
      const columnas = Math.max(1, Math.floor((el.clientWidth + AVATAR_GAP_PX) / (AVATAR_ANCHO_PX + AVATAR_GAP_PX)))
      const filas = Math.max(1, Math.floor((el.clientHeight + AVATAR_GAP_PX) / (AVATAR_ALTO_PX + AVATAR_GAP_PX)))
      setMaxAvatares(columnas * filas)
    }

    recalcular()
    const ro = new ResizeObserver(recalcular)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const subtitulo = [etiquetaDe(CATEGORIAS, equipo.categoria), equipo.grupo].filter(Boolean).join(' · ')

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setDetalleAbierto(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setDetalleAbierto(true)
          }
        }}
        className="flex h-full cursor-pointer flex-col rounded-lg border border-line bg-surface p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
              <Users size={20} strokeWidth={1.75} />
            </span>
            <h3 className="truncate font-body text-base font-bold text-ink">Mi equipo</h3>
          </div>
          <span className="flex shrink-0 items-center gap-1 font-body text-sm font-medium text-club">
            Ver todos
            <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
          </span>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <EscudoMiEquipo escudoUrl={equipo.escudoUrl} tamano="tarjeta" />
          <div className="min-w-0">
            <p className="truncate font-body text-base font-bold text-ink">{equipo.nombre}</p>
            <p className="truncate font-body text-sm text-text-secondary">{subtitulo}</p>
          </div>
        </div>

        <div className="mt-4" onClick={(e) => e.stopPropagation()}>
          <SegmentTabs
            variante="subrayado"
            opciones={PESTANAS}
            activa={pestana}
            onCambiar={(id) => setPestana(id as Pestana)}
          />
        </div>

        <div ref={contenidoRef} className="mt-4 min-h-0 flex-1">
          {pestana === 'jugadores' && <FilaAvatares jugadores={equipo.jugadores} limite={maxAvatares} />}
          {pestana === 'tecnico' && <FilaCuerpoTecnico cuerpoTecnico={equipo.cuerpoTecnico} />}
          {pestana === 'informacion' && <BloqueInformacion equipo={equipo} />}
        </div>
      </div>

      {detalleAbierto && <DetalleMiEquipoModal equipo={equipo} onCerrar={() => setDetalleAbierto(false)} />}
    </>
  )
}

function FilaAvatares({ jugadores, limite }: { jugadores: MiEquipoDeportista['jugadores']; limite: number }) {
  if (jugadores.length === 0) {
    return <EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin jugadores" descripcion="Todavía no hay jugadores dados de alta." />
  }

  // esYo primero (issue #504); `Array.prototype.sort` es estable, así que el
  // resto conserva el orden por dorsal/nombre que ya llega del backend.
  const ordenados = [...jugadores].sort((a, b) => Number(b.esYo) - Number(a.esYo))
  const necesitaChip = ordenados.length > limite
  const visibles = necesitaChip ? ordenados.slice(0, Math.max(1, limite - 1)) : ordenados
  const restantes = jugadores.length - visibles.length

  return (
    <div className="flex flex-wrap gap-3">
      {visibles.map((jugador) => (
        <div key={jugador.personaId} className="flex w-14 flex-col items-center gap-1 text-center">
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-body text-sm font-bold ${
              jugador.esYo ? 'bg-club text-white' : 'border border-line bg-line/40 text-text-secondary'
            }`}
            aria-hidden="true"
          >
            {iniciales(jugador.nombre)}
          </span>
          <span className="line-clamp-2 h-8 font-body text-xs text-ink">{jugador.nombre}</span>
        </div>
      ))}

      {restantes > 0 && (
        <div className="flex w-14 flex-col items-center gap-1 text-center">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-marfil font-body text-sm font-bold text-text-secondary" aria-hidden="true">
            +{restantes}
          </span>
          <span className="font-body text-xs text-text-secondary">Ver todos</span>
        </div>
      )}
    </div>
  )
}

function FilaCuerpoTecnico({ cuerpoTecnico }: { cuerpoTecnico: MiEquipoDeportista['cuerpoTecnico'] }) {
  if (cuerpoTecnico.length === 0) {
    return <EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin entrenadores" descripcion="Todavía no hay entrenadores asignados." />
  }

  return (
    <div className="flex flex-wrap gap-3">
      {cuerpoTecnico.map((miembro) => (
        <div key={miembro.rol} className="flex w-20 flex-col items-center gap-1 text-center">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 font-body text-sm font-bold text-club" aria-hidden="true">
            {iniciales(miembro.nombre)}
          </span>
          <span className="line-clamp-2 font-body text-xs text-ink">{miembro.nombre}</span>
          <span className="font-body text-[11px] text-text-secondary">
            {miembro.rol === 'principal' ? 'Entrenador/a principal' : 'Entrenador/a secundario/a'}
          </span>
        </div>
      ))}
    </div>
  )
}

function BloqueInformacion({ equipo }: { equipo: MiEquipoDeportista }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Categoría">
        {etiquetaDe(CATEGORIAS, equipo.categoria)}
      </InfoBlockCampo>
      <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Género">
        {etiquetaDe(GENEROS, equipo.genero)}
      </InfoBlockCampo>
      {equipo.grupo && (
        <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Grupo">
          {equipo.grupo}
        </InfoBlockCampo>
      )}
      <InfoBlockCampo icono={<VolleyballIcon size={16} />} etiqueta="Tipo de liga">
        {etiquetaDe(TIPOS_LIGA, equipo.tipoLiga)}
      </InfoBlockCampo>
    </div>
  )
}
