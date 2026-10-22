'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { ClubLiga } from '@/lib/ligas/clubesLiga'
import type { EquipoOpcion, ParticipanteLiga } from '@/lib/ligas/edicionLiga'
import { validarParticipanteExterno } from '@/lib/ligas/participantesLiga'
import { anadirEquipoDeClubLiga, anadirParticipantePropioLiga, renombrarEquipoDeClubLiga } from './edicionLigaActions'
import { type ResultadoEdicionLiga } from './ligasComun'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

/**
 * Alta de un equipo dentro de un club de la edición y cambio de nombre de uno
 * externo (features #829 y #851). El equipo se crea ya en su club, así que el
 * club no se teclea: en el club propio se elige entre los equipos de la
 * temporada que aún no participan; en uno externo solo se escribe el nombre.
 */
export default function ModalParticipanteLiga({
  edicionId,
  club,
  participante,
  equiposDisponibles,
  onGuardado,
  onCerrar,
}: {
  edicionId: string
  club: ClubLiga
  /** `null`: alta. Con valor, es un equipo externo que se renombra. */
  participante: ParticipanteLiga | null
  equiposDisponibles: EquipoOpcion[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const [equipoId, setEquipoId] = useState(equiposDisponibles[0]?.id ?? '')
  const [nombre, setNombre] = useState(participante?.nombre ?? '')
  const [errorNombre, setErrorNombre] = useState<string | undefined>()
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError(null)
    let envio: () => Promise<ResultadoEdicionLiga>
    if (club.propio) {
      if (!equipoId) {
        setError('Elige un equipo.')
        return
      }
      envio = () => anadirParticipantePropioLiga(edicionId, equipoId)
    } else {
      const validacion = validarParticipanteExterno({ nombre, clubNombre: club.nombre })
      if (!validacion.ok) {
        setErrorNombre(validacion.errores.nombre)
        return
      }
      const clubId = club.id as number
      envio = () =>
        participante ? renombrarEquipoDeClubLiga(edicionId, clubId, participante.id, nombre) : anadirEquipoDeClubLiga(edicionId, clubId, nombre)
    }
    setGuardando(true)
    try {
      const respuesta = await envio()
      if (respuesta.ok) {
        onGuardado(participante ? 'Equipo actualizado.' : 'Equipo añadido.')
        return
      }
      setError(respuesta.error)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={participante ? 'Editar equipo' : `Añadir equipo a ${club.nombre}`} onCerrar={() => !guardando && onCerrar()} ancho="md" conCerrar>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        {club.propio ? (
          <FormField
            label="Equipo *"
            htmlFor="participante-equipo"
            helper={equiposDisponibles.length === 0 ? 'Todos los equipos de la temporada ya participan.' : 'Equipos de la temporada de la edición.'}
          >
            <select
              id="participante-equipo"
              value={equipoId}
              disabled={equiposDisponibles.length === 0}
              onChange={(e) => setEquipoId(e.target.value)}
              className={`${CLASE_CAMPO} border-line`}
            >
              {equiposDisponibles.map((equipo) => (
                <option key={equipo.id} value={equipo.id}>
                  {equipo.nombre}
                </option>
              ))}
            </select>
          </FormField>
        ) : (
          <FormField
            label="Nombre del equipo *"
            htmlFor="participante-nombre"
            error={errorNombre}
            helper="Un club puede tener varios equipos («Club X 1», «Club X 2»); se prefieren los cruces entre clubes distintos."
          >
            <input
              id="participante-nombre"
              value={nombre}
              aria-invalid={!!errorNombre}
              onChange={(e) => {
                setNombre(e.target.value)
                setErrorNombre(undefined)
              }}
              className={`${CLASE_CAMPO} ${errorNombre ? 'border-danger' : 'border-line'}`}
            />
          </FormField>
        )}

        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={guardando || (club.propio && equiposDisponibles.length === 0)}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
