'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import ModalFormularioGuardado, { useEnvioModal } from '@/components/ui/ModalFormularioGuardado'
import type { ClubLiga } from '@/lib/ligas/clubesLiga'
import type { EquipoOpcion, ParticipanteLiga } from '@/lib/ligas/edicionLiga'
import { validarParticipanteExterno } from '@/lib/ligas/participantesLiga'
import { anadirEquipoDeClubLiga, anadirParticipantePropioLiga, renombrarEquipoDeClubLiga } from './edicionLigaActions'
import { type ResultadoEdicionLiga } from './ligasComun'
import { CampoSelect, CampoTexto } from '@/components/ui/Campo'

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
  const { guardando, error, setError, enviar } = useEnvioModal()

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
    await enviar(envio, { alExito: () => onGuardado(participante ? 'Equipo actualizado.' : 'Equipo añadido.') })
  }

  return (
    <ModalFormularioGuardado
      titulo={participante ? 'Editar equipo' : `Añadir equipo a ${club.nombre}`}
      ancho="md"
      guardando={guardando}
      error={error}
      onSubmit={guardar}
      onCerrar={onCerrar}
      guardarDeshabilitado={club.propio && equiposDisponibles.length === 0}
    >
      {club.propio ? (
        <FormField
          label="Equipo *"
          htmlFor="participante-equipo"
          helper={equiposDisponibles.length === 0 ? 'Todos los equipos de la temporada ya participan.' : 'Equipos de la temporada de la edición.'}
        >
          <CampoSelect
            id="participante-equipo"
            value={equipoId}
            disabled={equiposDisponibles.length === 0}
            onChange={(e) => setEquipoId(e.target.value)}
          >
            {equiposDisponibles.map((equipo) => (
              <option key={equipo.id} value={equipo.id}>
                {equipo.nombre}
              </option>
            ))}
          </CampoSelect>
        </FormField>
      ) : (
        <FormField
          label="Nombre del equipo *"
          htmlFor="participante-nombre"
          error={errorNombre}
          helper="Un club puede tener varios equipos («Club X 1», «Club X 2»); se prefieren los cruces entre clubes distintos."
        >
          <CampoTexto
            id="participante-nombre"
            value={nombre}
            aria-invalid={!!errorNombre}
            onChange={(e) => {
              setNombre(e.target.value)
              setErrorNombre(undefined)
            }} invalido={errorNombre}
          />
        </FormField>
      )}
    </ModalFormularioGuardado>
  )
}
