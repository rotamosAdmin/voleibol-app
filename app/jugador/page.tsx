import { redirect } from 'next/navigation'
import PageHeader from '@/components/ui/PageHeader'
import StatusBadge from '@/components/ui/StatusBadge'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerIdentidad } from '@/lib/auth/roles'
import { obtenerFichaJugador } from '@/lib/jugador/obtenerFichaJugador'
import { CATEGORIAS, GENEROS, TIPOS_LIGA, etiquetaDe } from '@/lib/clasificacionEquipos'

export default async function PaginaJugador() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  const identidad = await obtenerIdentidad(usuarioId)
  if (!identidad) redirect('/login')

  const ficha = await obtenerFichaJugador(identidad.personaId)
  if (!ficha) redirect('/login')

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
    </div>
  )
}
