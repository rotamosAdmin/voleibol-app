import { redirect } from 'next/navigation'
import { Trophy } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import EmptyState from '@/components/ui/EmptyState'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerFichaJugador } from '@/lib/jugador/obtenerFichaJugador'
import { obtenerClasificaciones, type ClasificacionDeEquipo } from '@/lib/competiciones/obtenerClasificaciones'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'

// Mismas columnas que `ModalCompeticion.tsx` (detalle de competición en
// Admin) — issue #363, fila propia en negrita/`text-club`.
function columnasClasificacion(equipoPropioId: string): DataTableColumna<ClasificacionDeEquipo['filas'][number]>[] {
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
    { id: 'pj', etiqueta: 'PJ', render: (f) => f.partidosJugados ?? '—' },
    { id: 'pg', etiqueta: 'PG', render: (f) => f.partidosGanados ?? '—' },
    { id: 'pp', etiqueta: 'PP', render: (f) => f.partidosPerdidos ?? '—' },
  ]
}

export default async function PaginaJugador() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const ficha = await obtenerFichaJugador(identidad.personaId)
  if (!ficha) redirect('/login')

  const clasificaciones = await obtenerClasificaciones(
    ficha.equipos.map((e) => e.id),
    usuarioId
  )

  const fechaNacimientoTexto = ficha.fechaNacimiento
    ? new Date(ficha.fechaNacimiento).toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })
    : null

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        titulo={ficha.nombre}
        subtitulo={fechaNacimientoTexto ? `Nacido/a el ${fechaNacimientoTexto}` : identidad.email}
      />

      <div>
        <h2 className="mb-2 font-display text-sm font-semibold uppercase tracking-wide text-ink">Mis equipos</h2>

        {ficha.equipos.length === 0 ? (
          <p className="rounded-lg border border-line bg-surface p-4 text-sm font-body text-text-secondary">
            Todavía no perteneces a ningún equipo.
          </p>
        ) : (
          <div className="divide-y divide-line rounded-lg border border-line bg-surface">
            {ficha.equipos.map((equipo) => (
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
      </div>

      {ficha.equipos.length > 0 && (
        <div>
          <h2 className="mb-2 flex items-center gap-1.5 font-display text-sm font-semibold uppercase tracking-wide text-ink">
            <Trophy size={16} className="text-club" aria-hidden="true" />
            Posición
          </h2>

          {clasificaciones.length === 0 ? (
            <EmptyState
              compacta
              icono={<Trophy size={32} className="text-club" />}
              titulo="Sin clasificación"
              descripcion="Todavía no hay datos de clasificación para tu equipo."
            />
          ) : (
            <div className="flex flex-col gap-4">
              {clasificaciones.map((c) => (
                <div key={c.competicionId}>
                  <p className="mb-1 font-body text-xs text-text-secondary">{c.competicionEtiqueta}</p>
                  <DataTable
                    columnas={columnasClasificacion(c.equipoId)}
                    filas={c.filas}
                    claveFila={(f) => `${c.competicionId}-${f.equipoNombre}`}
                    estadoVacio={<p className="text-sm font-body text-text-secondary">Sin clasificación.</p>}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
