'use client'

import { Pencil, Plus, Shield, Trash2, Users } from 'lucide-react'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { ClubLiga } from '@/lib/ligas/clubesLiga'
import type { ParticipanteLiga } from '@/lib/ligas/edicionLiga'

const BOTON_ICONO = 'rounded-lg p-1.5 hover:bg-marfil'

/**
 * Pestaña «Clubs participantes» de la edición (feature #851): una caja por
 * club (escudo, nombre, contacto y «Id del club») con la tabla de sus equipos
 * en la edición. El club propio es de solo lectura (su escudo y nombre se
 * editan en Ajustes y Equipos); los demás se editan y se borran si no tienen
 * equipos. Misma composición que las jornadas.
 */
export default function ClubsParticipantesLiga({
  clubes,
  participantes,
  soloConsulta,
  onEditarClub,
  onBorrarClub,
  onAnadirEquipo,
  onEditarEquipo,
  onQuitarEquipo,
}: {
  clubes: ClubLiga[]
  participantes: ParticipanteLiga[]
  soloConsulta: boolean
  onEditarClub: (club: ClubLiga) => void
  onBorrarClub: (club: ClubLiga) => void
  onAnadirEquipo: (club: ClubLiga) => void
  onEditarEquipo: (club: ClubLiga, equipo: ParticipanteLiga) => void
  onQuitarEquipo: (equipo: ParticipanteLiga) => void
}) {
  return (
    <div className="flex flex-col gap-6">
      {clubes.map((club) => {
        const equipos = participantes.filter((p) => (club.id !== null && p.ligaClubId === club.id))
        const columnas: DataTableColumna<ParticipanteLiga>[] = [
          { id: 'nombre', etiqueta: 'Equipo', render: (p) => <span className="font-medium text-ink">{p.nombre}</span> },
        ]
        const contacto = [club.contactoPersona, club.contactoEmail, club.contactoNotas].filter((c): c is string => !!c)
        return (
          <section key={club.id ?? 'propio'} aria-label={club.nombre} className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center">
                  {club.escudoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- escudo ya guardado en Storage
                    <img src={club.escudoUrl} alt={`Escudo de ${club.nombre}`} className="h-full w-full object-contain" />
                  ) : (
                    <Shield size={32} strokeWidth={1.75} className="text-club" aria-hidden="true" />
                  )}
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">{club.nombre}</h2>
                  {(club.id !== null || contacto.length > 0) && (
                    <p className="break-words font-body text-sm text-text-secondary">
                      {[club.id !== null ? `Id del club: ${club.id}` : null, ...contacto].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                {!soloConsulta && !club.propio && (
                  <>
                    <button
                      type="button"
                      aria-label={`Editar ${club.nombre}`}
                      title="Editar club"
                      onClick={() => onEditarClub(club)}
                      className={`${BOTON_ICONO} flex h-8 w-8 shrink-0 items-center justify-center border border-line bg-surface text-club`}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Borrar ${club.nombre}`}
                      title="Borrar club"
                      onClick={() => onBorrarClub(club)}
                      className={`${BOTON_ICONO} flex h-8 w-8 shrink-0 items-center justify-center border border-line bg-surface text-danger`}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
              {!soloConsulta && (
                <SecondaryButton type="button" onClick={() => onAnadirEquipo(club)} className="inline-flex items-center justify-center gap-2 max-sm:w-full">
                  <Plus size={16} aria-hidden="true" />
                  Añadir equipo
                </SecondaryButton>
              )}
            </div>

            {equipos.length === 0 ? (
              <EmptyState sinMarco compacta icono={<Users size={32} className="text-club" aria-hidden="true" />} titulo="Sin equipos" descripcion="Esta edición todavía no tiene equipos." />
            ) : (
              <DataTable
                columnas={columnas}
                filas={equipos}
                claveFila={(p) => p.id}
                cabecera="texto"
                accionesPorFila={
                  soloConsulta
                    ? undefined
                    : (p) => (
                        <>
                          {!p.propio && (
                            <button
                              type="button"
                              onClick={() => onEditarEquipo(club, p)}
                              className={`${BOTON_ICONO} text-text-secondary hover:text-ink`}
                              aria-label={`Editar ${p.nombre}`}
                              title="Editar equipo"
                            >
                              <Pencil size={16} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onQuitarEquipo(p)}
                            className={`${BOTON_ICONO} text-danger`}
                            aria-label={`Quitar ${p.nombre} de la liga`}
                            title="Quitar de la liga"
                          >
                            <Trash2 size={16} />
                          </button>
                        </>
                      )
                }
                estadoVacio={null}
              />
            )}
          </section>
        )
      })}
    </div>
  )
}
