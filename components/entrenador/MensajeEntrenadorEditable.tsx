'use client'

import { useState } from 'react'
import { CalendarDays, Megaphone, Send, SquarePen, Users } from 'lucide-react'
import EmptyState from '@/components/ui/EmptyState'
import FormField from '@/components/ui/FormField'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import { LIMITE_CONTENIDO_MENSAJE } from '@/lib/entrenador/limiteMensaje'
import type {
  ComunicadoVigenteEntrenador,
  EquipoEntrenador,
  ResultadoGuardarMensajeEquipo,
} from '@/lib/entrenador/gestionarMensajeEquipo'

export type DatosGuardarMensajeEntrenador = {
  equipoIds: string[]
  titulo: string
  contenido: string
  /** `YYYY-MM-DD` inclusive ("vigente hasta el final de ese día"), o `null` si no caduca. */
  expiraFecha: string | null
}

type MensajeEntrenadorEditableProps = {
  equipos: EquipoEntrenador[]
  /** Comunicados vigentes de sus equipos, del más reciente al más antiguo — `obtenerComunicadosVigentesEntrenador`. */
  comunicados: ComunicadoVigenteEntrenador[]
  /** Server Action `guardarMensajeMultiequipo` (app/entrenador/mensaje/actions.ts). */
  onGuardar: (datos: DatosGuardarMensajeEntrenador) => Promise<ResultadoGuardarMensajeEquipo>
  /** Tras guardar con éxito — p. ej. `router.refresh()` para recargar `comunicados`. */
  onGuardado?: () => void
}

const TODOS = 'todos'
const ZONA_CLUB = 'Europe/Madrid'

function formatearFecha(instante: Date): string {
  return instante.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: ZONA_CLUB })
}

/** `expira_en` es el inicio exclusivo del día siguiente (ver `guardarMensajeEquipos`): el último día vigente es el instante anterior. */
function ultimoDiaVigente(expiraEn: string): Date {
  return new Date(Date.parse(expiraEn) - 1)
}

function fechaISOEnZonaClub(instante: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_CLUB, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instante)
}

/**
 * Tarjeta "Mensaje del entrenador" del nuevo dashboard de Entrenador —
 * componente contractual, ver docs/DESIGN.md "MensajeEntrenadorEditable",
 * mockup `docs/mockups/components/mensajeCreacionEntrenador.png` (issue #527).
 *
 * La tarjeta solo muestra el comunicado en vigor: con "Todos los equipos"
 * el más reciente de cualquiera de sus equipos, y con un equipo concreto
 * el de ese equipo (pueden ser distintos). "Editar mensaje" abre un
 * `Modal` con el editor (destinatarios, título, contenido con contador,
 * vigencia opcional y "Guardar mensaje"), para no ensanchar la tarjeta con
 * campos que el mockup no tiene sitio para mostrar. Guardar sustituye el
 * comunicado anterior de los equipos marcados (`guardarMensajeEquipos`),
 * sin histórico.
 *
 * Entrega aislada, igual que `BloqueHoyEntrenador`: se monta en
 * `app/entrenador/page.tsx` en la issue #525.
 */
export default function MensajeEntrenadorEditable({ equipos, comunicados, onGuardar, onGuardado }: MensajeEntrenadorEditableProps) {
  const [filtro, setFiltro] = useState<string>(TODOS)
  const [editando, setEditando] = useState(false)

  const visible =
    filtro === TODOS ? comunicados[0] ?? null : comunicados.find((c) => c.equipoIds.includes(filtro)) ?? null

  const nombreEquipo = new Map(equipos.map((e) => [e.id, e.nombre]))
  const destinatariosTexto = (ids: string[]) =>
    equipos.length > 1 && equipos.every((e) => ids.includes(e.id))
      ? 'Todos los equipos'
      : ids.map((id) => nombreEquipo.get(id)).filter(Boolean).join(', ')

  return (
    <div className="flex flex-col rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-3">
          <Megaphone size={28} strokeWidth={1.75} className="shrink-0 text-club" aria-hidden="true" />
          <h3 className="font-body text-base font-bold text-ink">Mensaje del entrenador</h3>
        </div>
        {equipos.length > 0 && (
          <div className="flex items-center gap-3">
            <PrimaryButton type="button" onClick={() => setEditando(true)} className="flex items-center gap-2">
              <SquarePen size={18} strokeWidth={1.75} aria-hidden="true" />
              {visible ? 'Editar mensaje' : 'Nuevo mensaje'}
            </PrimaryButton>
            {visible && <StatusBadge label="Activo" tono="exito" />}
          </div>
        )}
      </div>

      {equipos.length === 0 ? (
        <EmptyState
          compacta
          icono={<Users size={32} className="text-club" />}
          titulo="Sin equipo asignado"
          descripcion="No eres entrenador principal ni secundario de ningún equipo todavía."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {equipos.length > 1 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label htmlFor="mensaje-entrenador-filtro" className="font-body text-sm text-text-secondary">
                Equipos destinatarios
              </label>
              <select
                id="mensaje-entrenador-filtro"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 font-body text-sm text-ink focus:border-club focus:outline-none"
              >
                <option value={TODOS}>Todos los equipos</option>
                {equipos.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}

          {visible ? (
            <div className="rounded-lg border border-line bg-club/5 p-3">
              <p className="font-body text-sm font-bold text-ink">{visible.titulo}</p>
              <p className="mt-1 whitespace-pre-wrap font-body text-sm text-ink">{visible.contenido}</p>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-body text-xs text-text-secondary">
                <p className="flex flex-wrap items-center gap-x-1.5">
                  <CalendarDays size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>{formatearFecha(new Date(visible.publicadoEn))}</span>
                  {visible.expiraEn && <span>· Hasta {formatearFecha(ultimoDiaVigente(visible.expiraEn))}</span>}
                  <span>· {destinatariosTexto(visible.equipoIds)}</span>
                </p>
                <span>
                  {visible.contenido.length}/{LIMITE_CONTENIDO_MENSAJE}
                </span>
              </div>
            </div>
          ) : (
            <EmptyState
              compacta
              icono={<Megaphone size={32} className="text-club" />}
              titulo="Sin mensaje activo"
              descripcion={
                filtro === TODOS
                  ? 'No hay ningún comunicado en vigor para tus equipos.'
                  : `No hay ningún comunicado en vigor para ${nombreEquipo.get(filtro)}.`
              }
            />
          )}
        </div>
      )}

      {editando && (
        <EditorMensaje
          equipos={equipos}
          comunicados={comunicados}
          inicial={{
            titulo: visible?.titulo ?? '',
            contenido: visible?.contenido ?? '',
            expiraFecha: visible?.expiraEn ? fechaISOEnZonaClub(ultimoDiaVigente(visible.expiraEn)) : '',
            equipoIds: visible ? visible.equipoIds : filtro === TODOS ? equipos.map((e) => e.id) : [filtro],
          }}
          onGuardar={onGuardar}
          onCerrar={() => setEditando(false)}
          onGuardado={() => {
            setEditando(false)
            onGuardado?.()
          }}
        />
      )}
    </div>
  )
}

type EditorMensajeProps = {
  equipos: EquipoEntrenador[]
  comunicados: ComunicadoVigenteEntrenador[]
  inicial: { titulo: string; contenido: string; expiraFecha: string; equipoIds: string[] }
  onGuardar: MensajeEntrenadorEditableProps['onGuardar']
  onCerrar: () => void
  onGuardado: () => void
}

const CLASE_CAMPO = 'rounded-lg border border-line px-3 font-body text-sm focus:border-club focus:outline-none'

function EditorMensaje({ equipos, comunicados, inicial, onGuardar, onCerrar, onGuardado }: EditorMensajeProps) {
  const [equipoIds, setEquipoIds] = useState<string[]>(inicial.equipoIds)
  const [titulo, setTitulo] = useState(inicial.titulo)
  const [contenido, setContenido] = useState(inicial.contenido)
  const [expiraFecha, setExpiraFecha] = useState(inicial.expiraFecha)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const todosMarcados = equipos.every((e) => equipoIds.includes(e.id))
  const sustituye = comunicados.some((c) => c.equipoIds.some((id) => equipoIds.includes(id)))

  function alternarEquipo(id: string) {
    setEquipoIds((actuales) => (actuales.includes(id) ? actuales.filter((x) => x !== id) : [...actuales, id]))
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    if (equipoIds.length === 0) {
      setError('Elige al menos un equipo destinatario.')
      return
    }
    if (!titulo.trim() || !contenido.trim()) {
      setError('El título y el contenido son obligatorios.')
      return
    }

    setError(null)
    setGuardando(true)
    const resultado = await onGuardar({
      equipoIds,
      titulo: titulo.trim(),
      contenido: contenido.trim(),
      expiraFecha: expiraFecha || null,
    })
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    onGuardado()
  }

  return (
    <Modal titulo="Mensaje del entrenador" onCerrar={onCerrar} ancho="md" conCerrar>
      <form onSubmit={enviar} className="flex flex-col gap-4">
        {equipos.length > 1 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-body text-sm font-medium text-ink">Equipos destinatarios</legend>
            <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
              <label className="flex items-center gap-2 font-body text-sm text-ink">
                <input
                  type="checkbox"
                  checked={todosMarcados}
                  onChange={() => setEquipoIds(todosMarcados ? [] : equipos.map((e) => e.id))}
                  className="h-4 w-4 accent-club"
                />
                Todos los equipos
              </label>
              {equipos.map((e) => (
                <label key={e.id} className="flex items-center gap-2 font-body text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={equipoIds.includes(e.id)}
                    onChange={() => alternarEquipo(e.id)}
                    className="h-4 w-4 accent-club"
                  />
                  {e.nombre}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <FormField label="Título" htmlFor="mensaje-entrenador-titulo">
          <input
            id="mensaje-entrenador-titulo"
            type="text"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Cambio de horario esta semana"
            className={`h-11 ${CLASE_CAMPO}`}
          />
        </FormField>

        <FormField label="Contenido" htmlFor="mensaje-entrenador-contenido">
          <textarea
            id="mensaje-entrenador-contenido"
            value={contenido}
            onChange={(e) => setContenido(e.target.value)}
            maxLength={LIMITE_CONTENIDO_MENSAJE}
            rows={4}
            placeholder="Escribe el aviso para el equipo…"
            className={`py-2 ${CLASE_CAMPO}`}
          />
          <span className="self-end font-body text-xs text-text-secondary">
            {contenido.length}/{LIMITE_CONTENIDO_MENSAJE}
          </span>
        </FormField>

        <FormField label="Válido hasta (opcional)" htmlFor="mensaje-entrenador-expira" helper="Deja vacío si no caduca.">
          <input
            id="mensaje-entrenador-expira"
            type="date"
            value={expiraFecha}
            onChange={(e) => setExpiraFecha(e.target.value)}
            className={`h-11 ${CLASE_CAMPO}`}
          />
        </FormField>

        {sustituye && (
          <p className="font-body text-xs text-text-secondary">
            Guardar sustituye el mensaje activo de los equipos marcados.
          </p>
        )}

        {error && <p className="font-body text-sm text-danger">{error}</p>}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <SecondaryButton type="button" onClick={onCerrar}>
            Cancelar
          </SecondaryButton>
          <PrimaryButton type="submit" disabled={guardando} className="flex items-center justify-center gap-2">
            <Send size={18} strokeWidth={1.75} aria-hidden="true" />
            {guardando ? 'Guardando…' : 'Guardar mensaje'}
          </PrimaryButton>
        </div>
      </form>
    </Modal>
  )
}
