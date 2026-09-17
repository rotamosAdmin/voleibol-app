'use client'

import { useRouter } from 'next/navigation'

type Pabellon = { id: string; nombre: string; canchas: { id: string; nombre: string }[] }
type Entrenador = { id: string; nombre: string }

type FiltrosCuadranteProps = {
  basePath: string
  inicioSemana: string
  pabellones: Pabellon[]
  entrenadores: Entrenador[]
  pabellonFiltro: string
  canchaFiltro: string
  entrenadorFiltro: string
  mostrarPartidos: boolean
}

/**
 * Filtros del cuadrante (Pabellón, Cancha, Entrenador, Mostrar partidos) —
 * se aplican al momento, sin botón "Filtrar" (issue #203, comprobación
 * manual): cada cambio navega ya con la URL actualizada, en vez de
 * esperar a un submit. Compartido por app/entrenador/cuadrante y
 * app/admin/cuadrante.
 */
export default function FiltrosCuadrante({
  basePath,
  inicioSemana,
  pabellones,
  entrenadores,
  pabellonFiltro,
  canchaFiltro,
  entrenadorFiltro,
  mostrarPartidos,
}: FiltrosCuadranteProps) {
  const router = useRouter()

  function navegar(cambios: Partial<{ pabellon: string; cancha: string; entrenador: string; partidos: boolean }>) {
    const valores = {
      pabellon: pabellonFiltro,
      cancha: canchaFiltro,
      entrenador: entrenadorFiltro,
      partidos: mostrarPartidos,
      ...cambios,
    }
    const params = new URLSearchParams({ inicio: inicioSemana })
    if (valores.pabellon) params.set('pabellon', valores.pabellon)
    if (valores.cancha) params.set('cancha', valores.cancha)
    if (valores.entrenador) params.set('entrenador', valores.entrenador)
    if (valores.partidos) params.set('partidos', '1')
    router.push(`${basePath}?${params.toString()}`)
  }

  const hayFiltros = pabellonFiltro || canchaFiltro || entrenadorFiltro
  // Con un pabellón elegido, el desplegable de Cancha se reduce a las
  // suyas — no tiene sentido ofrecer canchas de otro pabellón (issue
  // #203, comprobación manual). Sin pabellón elegido, se ven todas.
  const pabellonSeleccionado = pabellones.find((p) => p.id === pabellonFiltro)
  const canchasDisponibles = pabellonSeleccionado
    ? pabellonSeleccionado.canchas.map((c) => ({ ...c, pabellonNombre: pabellonSeleccionado.nombre }))
    : pabellones.flatMap((p) => p.canchas.map((c) => ({ ...c, pabellonNombre: p.nombre })))

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label className="mb-1 block text-xs font-body text-text-secondary">Pabellón</label>
        <select
          value={pabellonFiltro}
          onChange={(e) => navegar({ pabellon: e.target.value, cancha: '' })}
          className="h-9 w-full max-w-[200px] rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink"
        >
          <option value="">Todos</option>
          {pabellones.map((p) => (
            <option key={p.id} value={p.id}>{p.nombre}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1 block text-xs font-body text-text-secondary">Cancha</label>
        <select
          value={canchaFiltro}
          onChange={(e) => navegar({ cancha: e.target.value })}
          className="h-9 w-full max-w-[200px] rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink"
        >
          <option value="">Todas</option>
          {canchasDisponibles.map((c) => (
            <option key={c.id} value={c.id}>{pabellonSeleccionado ? c.nombre : `${c.pabellonNombre} · ${c.nombre}`}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="mb-1 block text-xs font-body text-text-secondary">Entrenador</label>
        <select
          value={entrenadorFiltro}
          onChange={(e) => navegar({ entrenador: e.target.value })}
          className="h-9 w-full max-w-[200px] rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink"
        >
          <option value="">Todos</option>
          {entrenadores.map((en) => (
            <option key={en.id} value={en.id}>{en.nombre}</option>
          ))}
        </select>
      </div>

      <label className="flex h-9 items-center gap-1.5 text-sm font-body text-ink">
        <input
          type="checkbox"
          checked={mostrarPartidos}
          onChange={(e) => navegar({ partidos: e.target.checked })}
          className="h-4 w-4 accent-club"
        />
        Mostrar partidos
      </label>

      {hayFiltros && (
        <button
          type="button"
          onClick={() => navegar({ pabellon: '', cancha: '', entrenador: '' })}
          className="mb-2 text-xs font-body text-text-secondary hover:underline"
        >
          Quitar filtros
        </button>
      )}
    </div>
  )
}
