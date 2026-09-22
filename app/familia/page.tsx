import { redirect } from 'next/navigation'
import { Trophy } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerHijosFamilia, type HijoFamilia } from '@/lib/familia/obtenerHijosFamilia'
import { obtenerClasificaciones, type ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'

// Clasificación simplificada (issue #363): solo # y Puntos, sin PJ/PG/PP —
// menos columnas que la vista de Entrenador/Jugador, fila propia (el hijo
// del tutor) en negrita/`text-club`.
function columnasClasificacionSimplificada(equipoPropioId: string): DataTableColumna<ClasificacionDeEquipo['filas'][number]>[] {
  return [
    { id: 'posicion', etiqueta: '#', render: (f) => f.posicion ?? '—' },
    {
      id: 'equipo',
      etiqueta: 'Equipo',
      render: (f) => (
        <span className={f.equipoId === equipoPropioId ? 'font-semibold text-club' : 'font-medium text-ink'}>{f.equipoNombre}</span>
      ),
    },
    { id: 'puntos', etiqueta: 'Puntos', render: (f) => f.puntos ?? '—' },
  ]
}

async function bloqueClasificacionHijo(hijo: HijoFamilia, usuarioId: string) {
  const clasificaciones = await obtenerClasificaciones(
    hijo.equipos.map((e) => e.id),
    usuarioId
  )
  if (clasificaciones.length === 0) return null

  return (
    <div className="mt-3 flex flex-col gap-3">
      {clasificaciones.map((c) => (
        <div key={c.competicionId}>
          <p className="mb-1 flex items-center gap-1.5 font-body text-xs text-text-secondary">
            <Trophy size={14} className="text-club" aria-hidden="true" />
            {c.competicionEtiqueta}
          </p>
          <DataTable
            columnas={columnasClasificacionSimplificada(c.equipoId)}
            filas={c.filas}
            claveFila={(f) => `${c.competicionId}-${f.equipoNombre}`}
            estadoVacio={<p className="text-sm font-body text-text-secondary">Sin clasificación.</p>}
          />
        </div>
      ))}
    </div>
  )
}

export default async function PaginaFamilia() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const hijos = await obtenerHijosFamilia(identidad.personaId)
  const bloquesClasificacion = await Promise.all(hijos.map((hijo) => bloqueClasificacionHijo(hijo, usuarioId)))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader titulo={identidad.nombre} subtitulo={identidad.email} />

      {hijos.length === 0 ? (
        <p className="rounded-lg border border-line bg-surface p-4 text-sm font-body text-text-secondary">
          Todavía no tienes ningún hijo/a vinculado.
        </p>
      ) : (
        hijos.map((hijo, i) => (
          <div key={hijo.id}>
            <h2 className="mb-2 font-display text-sm font-semibold uppercase tracking-wide text-ink">{hijo.nombre}</h2>

            {hijo.equipos.length === 0 ? (
              <p className="rounded-lg border border-line bg-surface p-4 text-sm font-body text-text-secondary">
                Todavía no pertenece a ningún equipo.
              </p>
            ) : (
              <div className="divide-y divide-line rounded-lg border border-line bg-surface">
                {hijo.equipos.map((equipo) => (
                  <div key={equipo.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
                    <p className="text-sm font-medium font-body text-ink">{equipo.nombre}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <StatusBadge label={etiquetaDe(TIPOS_LIGA, equipo.tipoLiga)} tono="info" />
                      <StatusBadge label={etiquetaDe(CATEGORIAS, equipo.categoria)} />
                      <StatusBadge label={etiquetaDe(GENEROS, equipo.genero)} />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {bloquesClasificacion[i]}
          </div>
        ))
      )}
    </div>
  )
}
