'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, MessageSquare, Users } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import EmptyState from '@/components/ui/EmptyState'
import { cargarEquiposMensaje, cargarMensajeVigente, guardarMensaje, type EquipoEntrenador } from './actions'

/**
 * Alta/edición del mensaje del equipo (issue #440, épica #430) — mismo
 * shell que `FormularioSolicitud`/`FormularioIncidencia` (enlace de vuelta,
 * confirmación tras enviar). Sin la "ventana de detalle del equipo" que
 * mencionaba la issue (decisión explícita del usuario: se diseñará con el
 * rediseño de la vista Entrenador), este formulario es la única entrada —
 * pide el equipo primero cuando el entrenador tiene más de uno.
 *
 * Al elegir equipo, si ya existe un mensaje vigente para ese equipo, el
 * formulario se precarga con sus datos: guardar lo actualiza en vez de
 * crear uno nuevo (`guardarMensajeEquipo`, sin histórico todavía).
 */
export default function FormularioMensajeEquipo() {
  const [cargando, setCargando] = useState(true)
  const [equipos, setEquipos] = useState<EquipoEntrenador[]>([])
  const [equipoId, setEquipoId] = useState<string | null>(null)
  const [mensajeId, setMensajeId] = useState<string | null>(null)
  const [titulo, setTitulo] = useState('')
  const [contenido, setContenido] = useState('')
  const [expiraFecha, setExpiraFecha] = useState('')
  const [cargandoMensaje, setCargandoMensaje] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [guardado, setGuardado] = useState(false)

  useEffect(() => {
    async function cargar() {
      const lista = await cargarEquiposMensaje()
      setEquipos(lista)
      if (lista.length === 1) setEquipoId(lista[0].id)
      setCargando(false)
    }
    cargar()
  }, [])

  useEffect(() => {
    if (!equipoId) return

    async function cargar() {
      setCargandoMensaje(true)
      const mensaje = await cargarMensajeVigente(equipoId!)
      setMensajeId(mensaje?.id ?? null)
      setTitulo(mensaje?.titulo ?? '')
      setContenido(mensaje?.contenido ?? '')
      setExpiraFecha(mensaje?.expiraEn ? mensaje.expiraEn.slice(0, 10) : '')
      setCargandoMensaje(false)
    }
    cargar()
  }, [equipoId])

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!equipoId) return

    if (!titulo.trim() || !contenido.trim()) {
      setError('El título y el contenido son obligatorios.')
      return
    }

    setError(null)
    setGuardando(true)
    const resultado = await guardarMensaje({
      equipoId,
      titulo: titulo.trim(),
      contenido: contenido.trim(),
      expiraFecha: expiraFecha || null,
    })
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setGuardado(true)
  }

  if (cargando) {
    return <div className="flex items-center justify-center py-16 font-body text-sm text-text-secondary">Cargando…</div>
  }

  if (equipos.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 md:py-12">
        <EmptyState
          icono={<Users size={48} className="text-club" aria-hidden="true" />}
          titulo="Sin equipo asignado"
          descripcion="No eres entrenador principal ni secundario de ningún equipo todavía."
        />
      </div>
    )
  }

  if (guardado) {
    return (
      <div className="flex items-center justify-center px-4 py-16">
        <div className="max-w-sm text-center">
          <p className="mb-4 font-body text-sm text-ink">Mensaje publicado para el equipo.</p>
          <Link href="/entrenador" className="font-body text-sm font-medium text-club underline">
            Volver al inicio
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <Link href="/entrenador" className="mb-4 inline-flex items-center gap-1.5 font-body text-sm font-medium text-club hover:underline">
        <ArrowLeft size={16} aria-hidden="true" />
        Volver al inicio
      </Link>

      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
          <MessageSquare size={18} strokeWidth={1.75} />
        </span>
        <h1 className="font-display text-lg font-bold uppercase tracking-wide text-ink">Mensaje al equipo</h1>
      </div>

      <form onSubmit={enviar} className="flex flex-col gap-3">
        {equipos.length > 1 && (
          <FormField label="Equipo" htmlFor="mensaje-equipo">
            <select
              id="mensaje-equipo"
              value={equipoId ?? ''}
              onChange={(e) => setEquipoId(e.target.value || null)}
              className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
            >
              <option value="" disabled>
                Selecciona un equipo
              </option>
              {equipos.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
          </FormField>
        )}

        {equipoId && cargandoMensaje && (
          <p className="font-body text-sm text-text-secondary">Cargando mensaje actual…</p>
        )}

        {equipoId && !cargandoMensaje && (
          <>
            {mensajeId && (
              <p className="font-body text-xs text-text-secondary">
                Ya hay un mensaje activo para este equipo — guardar lo sustituye.
              </p>
            )}

            <FormField label="Título" htmlFor="mensaje-titulo">
              <input
                id="mensaje-titulo"
                type="text"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Cambio de horario esta semana"
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>

            <FormField label="Contenido" htmlFor="mensaje-contenido">
              <textarea
                id="mensaje-contenido"
                value={contenido}
                onChange={(e) => setContenido(e.target.value)}
                placeholder="Escribe el aviso para el equipo…"
                rows={5}
                className="rounded-lg border border-line px-3 py-2 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>

            <FormField label="Válido hasta (opcional)" htmlFor="mensaje-expira" helper="Deja vacío si no caduca.">
              <input
                id="mensaje-expira"
                type="date"
                value={expiraFecha}
                onChange={(e) => setExpiraFecha(e.target.value)}
                className="h-11 rounded-lg border border-line px-3 text-sm font-body focus:border-club focus:outline-none"
              />
            </FormField>

            {error && <p className="font-body text-sm text-danger">{error}</p>}

            <PrimaryButton type="submit" tono="accion" disabled={guardando} className="self-end">
              {guardando ? 'Guardando…' : 'Publicar mensaje'}
            </PrimaryButton>
          </>
        )}
      </form>
    </div>
  )
}
