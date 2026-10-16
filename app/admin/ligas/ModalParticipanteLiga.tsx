'use client'

import { useState } from 'react'
import FormField from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { EquipoOpcion, ParticipanteLiga } from '@/lib/ligas/edicionLiga'
import { validarParticipanteExterno, type ErroresParticipanteExterno } from '@/lib/ligas/participantesLiga'
import { anadirParticipantePropioLiga, guardarParticipanteExternoLiga, type ResultadoEdicionLiga } from './actions'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

type Origen = 'propio' | 'externo'

/**
 * Alta de un participante de la edición (equipo del club o externo) y edición
 * de uno externo (feature #829). Un equipo propio solo se elige entre los de
 * la temporada de la edición que aún no participan; el externo lleva nombre y
 * club, los dos obligatorios.
 */
export default function ModalParticipanteLiga({
  edicionId,
  participante,
  equiposDisponibles,
  onGuardado,
  onCerrar,
}: {
  edicionId: string
  /** `null`: alta. Con valor, es un participante externo que se edita. */
  participante: ParticipanteLiga | null
  equiposDisponibles: EquipoOpcion[]
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const [origen, setOrigen] = useState<Origen>(participante ? 'externo' : equiposDisponibles.length > 0 ? 'propio' : 'externo')
  const [equipoId, setEquipoId] = useState(equiposDisponibles[0]?.id ?? '')
  const [nombre, setNombre] = useState(participante?.nombre ?? '')
  const [clubNombre, setClubNombre] = useState(participante?.clubNombre ?? '')
  const [errores, setErrores] = useState<ErroresParticipanteExterno>({})
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError(null)
    let envio: () => Promise<ResultadoEdicionLiga>
    if (origen === 'propio') {
      if (!equipoId) {
        setError('Elige un equipo.')
        return
      }
      envio = () => anadirParticipantePropioLiga(edicionId, equipoId)
    } else {
      const validacion = validarParticipanteExterno({ nombre, clubNombre })
      if (!validacion.ok) {
        setErrores(validacion.errores)
        return
      }
      envio = () => guardarParticipanteExternoLiga(edicionId, participante?.id ?? null, validacion.participante)
    }
    setGuardando(true)
    try {
      const respuesta = await envio()
      if (respuesta.ok) {
        onGuardado(participante ? 'Participante actualizado.' : 'Participante añadido.')
        return
      }
      setError(respuesta.error)
      if (respuesta.errores) setErrores(respuesta.errores)
    } catch {
      setError('No se han podido guardar los cambios. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Modal titulo={participante ? 'Editar participante' : 'Añadir participante'} onCerrar={onCerrar} ancho="md">
      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        {!participante && (
          <FormField label="Tipo de equipo *" htmlFor="participante-origen">
            <select
              id="participante-origen"
              value={origen}
              onChange={(e) => setOrigen(e.target.value as Origen)}
              className={`${CLASE_CAMPO} border-line`}
            >
              <option value="propio">Equipo del club</option>
              <option value="externo">Equipo externo</option>
            </select>
          </FormField>
        )}

        {origen === 'propio' ? (
          <FormField
            label="Equipo *"
            htmlFor="participante-equipo"
            helper={
              equiposDisponibles.length === 0
                ? 'Todos los equipos de la temporada ya participan.'
                : 'Equipos de la temporada de la edición.'
            }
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
          <>
            <FormField label="Nombre del equipo *" htmlFor="participante-nombre" error={errores.nombre}>
              <input
                id="participante-nombre"
                value={nombre}
                aria-invalid={!!errores.nombre}
                onChange={(e) => {
                  setNombre(e.target.value)
                  setErrores(({ nombre: _quitado, ...resto }) => resto)
                }}
                className={`${CLASE_CAMPO} ${errores.nombre ? 'border-danger' : 'border-line'}`}
              />
            </FormField>
            <FormField
              label="Club *"
              htmlFor="participante-club"
              error={errores.clubNombre}
              helper="Un club puede tener varios equipos («Club X 1», «Club X 2»); se prefieren los cruces entre clubes distintos."
            >
              <input
                id="participante-club"
                value={clubNombre}
                aria-invalid={!!errores.clubNombre}
                onChange={(e) => {
                  setClubNombre(e.target.value)
                  setErrores(({ clubNombre: _quitado, ...resto }) => resto)
                }}
                className={`${CLASE_CAMPO} ${errores.clubNombre ? 'border-danger' : 'border-line'}`}
              />
            </FormField>
          </>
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
          <PrimaryButton type="submit" disabled={guardando || (origen === 'propio' && equiposDisponibles.length === 0)}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
