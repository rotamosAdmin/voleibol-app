'use client'

import { ReactNode, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check, CircleX } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { useConfirmacion } from '@/components/ui/ModalConfirmacion'
import { MENSAJE_CAMBIOS_SIN_GUARDAR, hayRespuestaSinGuardar } from './respuestaSinGuardar'

export type EstadoAsistencia = 'confirmado' | 'rechazado'

type RespuestaGuardada = { estado: EstadoAsistencia; motivo: string | null } | null

/**
 * A qué evento responde «¿Asistirás?»: un evento ya materializado, o la
 * ocurrencia de un horario planificado (un entrenamiento futuro aún sin sesión).
 * `null` = todavía no se puede responder.
 */
export type ObjetivoAsistencia =
  | { eventoId: string }
  | { horarioPlanificadoId: string | null; fecha: string }
  | null

/**
 * Estado y guardado de la respuesta «¿Asistirás?» de los detalles de próximo
 * entrenamiento y próximo partido: el estado y el motivo (precargados con la
 * respuesta guardada; `estadoInicial`, de «No puedo asistir» de la tarjeta,
 * gana), el POST a `/api/deportistas/asistencia` y el cierre, que con cambios
 * sin guardar pide confirmación (bugfix #686) salvo `sinConfirmarCambios`.
 */
export function useRespuestaAsistencia({
  respuestaActual,
  estadoInicial,
  objetivo,
  deportistaId,
  onCerrar,
  sinConfirmarCambios,
}: {
  respuestaActual: RespuestaGuardada
  estadoInicial: EstadoAsistencia | null
  objetivo: ObjetivoAsistencia
  /** Persona por la que se responde (un hijo, vista Familia, feature #580). Sin ella, responde el propio usuario. */
  deportistaId?: string
  onCerrar: () => void
  /** Nada que guardar (vista de solo lectura del entrenador): cerrar nunca pregunta. */
  sinConfirmarCambios?: boolean
}) {
  const [estado, setEstado] = useState<EstadoAsistencia | null>(estadoInicial ?? respuestaActual?.estado ?? null)
  const [motivo, setMotivo] = useState(respuestaActual?.motivo ?? '')
  const [guardando, setGuardando] = useState(false)
  const { confirmar, modal: modalConfirmacion } = useConfirmacion()
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function guardar() {
    if (!estado || !objetivo) return

    setGuardando(true)
    setError(null)

    try {
      const respuesta = await fetch('/api/deportistas/asistencia', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...objetivo, estado, motivo, deportistaId }),
      })
      const datos = await respuesta.json()

      if (!respuesta.ok) {
        setError(datos.error ?? 'No se ha podido guardar tu respuesta.')
        return
      }

      // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
      router.refresh()
      onCerrar()
    } catch {
      setError('No se ha podido guardar tu respuesta.')
    } finally {
      setGuardando(false)
    }
  }

  async function cerrar() {
    const hayCambios = hayRespuestaSinGuardar(estado, motivo, respuestaActual)
    if (!sinConfirmarCambios && hayCambios && !(await confirmar({ titulo: 'Salir sin guardar', mensaje: MENSAJE_CAMBIOS_SIN_GUARDAR, accion: 'Salir', tono: 'club' }))) return
    onCerrar()
  }

  return { estado, setEstado, motivo, setMotivo, guardando, error, guardar, cerrar, modalConfirmacion }
}

/**
 * Bloque «¿Asistirás?» (Sí asistiré / No puedo ir, motivo y Guardar) de los
 * detalles de próximo entrenamiento y partido. Cada uno aporta lo suyo: la
 * insignia de la derecha del título (`insignia`, «En convocatoria»), el aviso
 * previo a los botones (`avisoAntes`) o posterior (`avisoDespues`), y
 * `deshabilitado` cuando no se puede responder.
 */
export default function BloqueAsistencia({
  respuesta,
  idMotivo,
  deshabilitado,
  insignia,
  avisoAntes,
  avisoDespues,
}: {
  respuesta: ReturnType<typeof useRespuestaAsistencia>
  idMotivo: string
  deshabilitado?: boolean
  insignia?: ReactNode
  avisoAntes?: ReactNode
  avisoDespues?: ReactNode
}) {
  const { estado, setEstado, motivo, setMotivo, guardando, error, guardar } = respuesta

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-body text-sm font-bold text-ink">¿Asistirás?</h3>
        {insignia}
      </div>

      {avisoAntes}

      <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="¿Asistirás?">
        <button
          type="button"
          disabled={deshabilitado}
          onClick={() => setEstado('confirmado')}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            estado === 'confirmado' ? 'bg-club text-white' : 'border border-club/30 bg-club/5 text-club hover:bg-club/10'
          }`}
        >
          <Check size={16} strokeWidth={1.75} aria-hidden="true" />
          Sí asistiré
        </button>
        <button
          type="button"
          disabled={deshabilitado}
          onClick={() => setEstado('rechazado')}
          className={`flex h-11 items-center justify-center gap-1.5 rounded-lg font-body text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
            estado === 'rechazado' ? 'bg-danger text-white' : 'border border-danger/30 bg-danger/5 text-danger hover:bg-danger/10'
          }`}
        >
          <CircleX size={16} strokeWidth={1.75} aria-hidden="true" />
          No puedo ir
        </button>
      </div>

      {avisoDespues}

      <div className="mt-3">
        <FormField label="Motivo (opcional)" htmlFor={idMotivo}>
          <textarea
            id={idMotivo}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            disabled={deshabilitado}
            rows={2}
            placeholder="Escribe un motivo…"
            className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
          />
        </FormField>
      </div>

      {error && <p className="mt-3 font-body text-sm text-danger">{error}</p>}

      <PrimaryButton type="button" onClick={guardar} disabled={deshabilitado || !estado || guardando} className="mt-4 w-full">
        {guardando ? 'Guardando…' : 'Guardar'}
      </PrimaryButton>
    </>
  )
}
