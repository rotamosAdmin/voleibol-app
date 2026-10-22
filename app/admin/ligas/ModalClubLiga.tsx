'use client'

import { useEffect, useRef, useState } from 'react'
import FormField from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { motivoImagenNoValida } from '@/lib/formatoImagenClub'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import type { ClubLiga } from '@/lib/ligas/clubesLiga'
import {
  LONGITUD_MAXIMA_CLUB,
  LONGITUD_MAXIMA_CONTACTO,
  LONGITUD_MAXIMA_NOTAS,
  validarClubLiga,
  type ErroresClubLiga,
} from '@/lib/ligas/clubesLigaValidacion'
import BloqueImagenClub from '../ajustes/identidad/BloqueImagenClub'
import { guardarClubLiga } from './clubesLigaActions'

const CLASE_CAMPO =
  'h-11 w-full rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

type Errores = ErroresClubLiga & { escudo?: string }

/**
 * Alta y edición de un club de la liga (feature #851): nombre, escudo y
 * contacto (persona, email y notas/web, los tres opcionales). El escudo es del
 * club: todos sus equipos lo comparten. Reutiliza `BloqueImagenClub`, como el
 * logotipo de la liga.
 */
export default function ModalClubLiga({
  edicionId,
  club,
  onGuardado,
  onCerrar,
}: {
  edicionId: string
  /** `null`: alta. */
  club: ClubLiga | null
  onGuardado: (mensaje: string) => void
  onCerrar: () => void
}) {
  const [nombre, setNombre] = useState(club?.nombre ?? '')
  const [persona, setPersona] = useState(club?.contactoPersona ?? '')
  const [email, setEmail] = useState(club?.contactoEmail ?? '')
  const [notas, setNotas] = useState(club?.contactoNotas ?? '')
  const [errores, setErrores] = useState<Errores>({})
  const [escudo, setEscudo] = useState<{ blob: Blob; vistaPrevia: string } | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Vista previa local (`blob:`) viva, para liberarla al sustituirla o cerrar.
  const vistaLocal = useRef<string | null>(null)
  useEffect(() => () => {
    if (vistaLocal.current) URL.revokeObjectURL(vistaLocal.current)
  }, [])

  async function elegirEscudo(archivo: File) {
    setError(null)
    const motivo = motivoImagenNoValida(archivo)
    if (motivo) {
      setErrores((anteriores) => ({ ...anteriores, escudo: motivo }))
      return
    }
    setErrores(({ escudo: _escudo, ...resto }) => resto)
    setProcesando(true)
    const reducida = await reducirImagenClub(archivo, 'escudo')
    setProcesando(false)
    if (!reducida.ok) {
      setErrores((anteriores) => ({ ...anteriores, escudo: reducida.error }))
      return
    }
    if (vistaLocal.current) URL.revokeObjectURL(vistaLocal.current)
    const url = URL.createObjectURL(reducida.imagen)
    vistaLocal.current = url
    setEscudo({ blob: reducida.imagen, vistaPrevia: url })
  }

  function limpiar(campo: keyof ErroresClubLiga) {
    if (errores[campo]) setErrores((anteriores) => ({ ...anteriores, [campo]: undefined }))
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()
    if (guardando) return
    setError(null)
    const datos = { nombre, contactoPersona: persona, contactoEmail: email, contactoNotas: notas }
    const validacion = validarClubLiga(datos)
    if (!validacion.ok) {
      setErrores(validacion.errores)
      return
    }
    setGuardando(true)
    const formData = new FormData()
    formData.set('nombre', nombre)
    formData.set('contactoPersona', persona)
    formData.set('contactoEmail', email)
    formData.set('contactoNotas', notas)
    if (escudo) formData.set('escudo', escudo.blob, 'escudo.png')
    try {
      const respuesta = await guardarClubLiga(edicionId, club?.id ?? null, formData)
      if (respuesta.ok) {
        onGuardado(club ? 'Club actualizado.' : 'Club añadido.')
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
    <Modal titulo={club ? 'Editar club' : 'Añadir club'} onCerrar={() => !guardando && onCerrar()} ancho="md" conCerrar>
      <form onSubmit={guardar} noValidate className="flex flex-col gap-6">
        <p className="text-sm font-body text-text-secondary">Los campos con * son obligatorios.</p>
        <BloqueImagenClub
          tipo="escudo"
          vistaPrevia={escudo?.vistaPrevia ?? club?.escudoUrl ?? null}
          pendiente={escudo !== null}
          procesando={procesando}
          error={errores.escudo ?? null}
          onElegir={elegirEscudo}
        />
        <FormField label="Nombre del club *" htmlFor="club-nombre" error={errores.nombre}>
          <input
            id="club-nombre"
            type="text"
            value={nombre}
            maxLength={LONGITUD_MAXIMA_CLUB}
            aria-invalid={!!errores.nombre}
            onChange={(e) => {
              setNombre(e.target.value)
              limpiar('nombre')
            }}
            className={`${CLASE_CAMPO} ${errores.nombre ? 'border-danger' : 'border-line'}`}
          />
        </FormField>
        <FormField label="Persona de contacto" htmlFor="club-persona" error={errores.contactoPersona}>
          <input
            id="club-persona"
            type="text"
            value={persona}
            maxLength={LONGITUD_MAXIMA_CONTACTO}
            aria-invalid={!!errores.contactoPersona}
            onChange={(e) => {
              setPersona(e.target.value)
              limpiar('contactoPersona')
            }}
            className={`${CLASE_CAMPO} ${errores.contactoPersona ? 'border-danger' : 'border-line'}`}
          />
        </FormField>
        <FormField label="Email de contacto" htmlFor="club-email" error={errores.contactoEmail}>
          <input
            id="club-email"
            type="email"
            value={email}
            maxLength={LONGITUD_MAXIMA_CONTACTO}
            aria-invalid={!!errores.contactoEmail}
            onChange={(e) => {
              setEmail(e.target.value)
              limpiar('contactoEmail')
            }}
            className={`${CLASE_CAMPO} ${errores.contactoEmail ? 'border-danger' : 'border-line'}`}
          />
        </FormField>
        <FormField label="Notas o web" htmlFor="club-notas" error={errores.contactoNotas}>
          <textarea
            id="club-notas"
            value={notas}
            rows={3}
            maxLength={LONGITUD_MAXIMA_NOTAS}
            aria-invalid={!!errores.contactoNotas}
            onChange={(e) => {
              setNotas(e.target.value)
              limpiar('contactoNotas')
            }}
            className={`w-full rounded-lg border bg-surface px-3 py-2 text-sm font-body text-ink focus:border-club focus:outline-none ${errores.contactoNotas ? 'border-danger' : 'border-line'}`}
          />
        </FormField>
        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <SecondaryButton type="button" onClick={onCerrar} disabled={guardando}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={guardando || procesando}>
            {guardando ? 'Guardando…' : 'Guardar'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
