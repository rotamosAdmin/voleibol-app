'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { crearClienteSupabase } from '@/lib/supabaseClient'
import { MOTIVOS_CANCELACION, etiquetaMotivoCancelacion } from '@/lib/motivosCancelacion'
import { MOTIVOS_DESHACER_CANCELACION } from '@/lib/motivosDeshacerCancelacion'

type Entrenador = { id: string; nombre: string }

type Sesion = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_recibidos: number | null
  balones_perdidos: number
  estado: string
  tipo_balon: string
  motivo_cancelacion: string | null
  entrenador_asignado_id: string | null
  entrenador_real_id: string | null
  nota_horario_real: string | null
  conflicto_aviso: string | null
  equipos: { nombre: string } | null
  canchas: { nombre: string; pabellones: { nombre: string } | null } | null
  entrenador_real: { nombre: string } | null
}

export default function PantallaSesion({
  sesion, entrenadores, usuarioId, puedeCancelar, huecoLibre: huecoLibreInicial,
}: {
  sesion: Sesion
  entrenadores: Entrenador[]
  usuarioId: string
  puedeCancelar: boolean
  huecoLibre: boolean
}) {
  const [balonesRecibidos, setBalonesRecibidos] = useState(sesion.balones_recibidos ?? 0)
  const [balonesPerdidos, setBalonesPerdidos] = useState(sesion.balones_perdidos)
  const [estado, setEstado] = useState(sesion.estado)
  // Prop calculada por el servidor solo en la carga inicial de la página:
  // si se cancela desde aquí mismo, hay que reflejarlo en el momento (en
  // ese instante nadie más ha podido ocupar el hueco todavía) sin esperar a
  // una recarga completa.
  const [huecoLibre, setHuecoLibre] = useState(huecoLibreInicial)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()
  const supabase = crearClienteSupabase()

  // --- Reasignación ---
  const [mostrarReasignar, setMostrarReasignar] = useState(false)
  const [entrenadorRealId, setEntrenadorRealId] = useState(sesion.entrenador_real_id)
  const [nombreEntrenadorReal, setNombreEntrenadorReal] = useState(sesion.entrenador_real?.nombre ?? null)
  const [entrenadorElegido, setEntrenadorElegido] = useState('')
  const [reasignando, setReasignando] = useState(false)

  // --- Nota de hora real ---
  const [notaHorario, setNotaHorario] = useState(sesion.nota_horario_real ?? '')
  const [guardandoNota, setGuardandoNota] = useState(false)
  const [notaGuardada, setNotaGuardada] = useState(false)

  // --- Cancelar ---
  const [cancelando, setCancelando] = useState(false)
  const [conflictoAviso, setConflictoAviso] = useState(sesion.conflicto_aviso)
  const [mostrarCancelar, setMostrarCancelar] = useState(false)
  const [motivoCancelacion, setMotivoCancelacion] = useState('')
  const [deshaciendo, setDeshaciendo] = useState(false)
  const [mostrarDeshacer, setMostrarDeshacer] = useState(false)
  const [motivoDeshacer, setMotivoDeshacer] = useState('')
  // Motivo YA GUARDADO a mostrar mientras la sesión está cancelada — viene
  // de la prop en la carga inicial, pero hay que reflejar el que se acaba
  // de elegir al cancelar desde esta misma pantalla sin esperar a un
  // router.refresh() (mismo problema que huecoLibre, ver issue #4).
  const [motivoCancelacionGuardado, setMotivoCancelacionGuardado] = useState(sesion.motivo_cancelacion)

  const finalizada = estado === 'finalizada'
  const cancelada = estado === 'cancelada'
  const bloqueada = finalizada || cancelada
  const sustituido = entrenadorRealId !== sesion.entrenador_asignado_id
  const puedeEditar = usuarioId === entrenadorRealId

  async function actualizarCampo(campo: 'balones_recibidos' | 'balones_perdidos', valor: number) {
    const cambios: Record<string, number | string> = { [campo]: valor }
    if (estado === 'pendiente') cambios.estado = 'en_curso'

    const { error } = await supabase.from('sesiones').update(cambios).eq('id', sesion.id)

    if (error) {
      setError('No se ha podido guardar: ' + error.message)
      return
    }
    setError(null)
    if (estado === 'pendiente') setEstado('en_curso')
  }

  async function actualizarCampoRecibidos(valor: number) {
    const cambios: Record<string, number | string | boolean> = {
      balones_recibidos: valor,
      balones_recibidos_confirmado: true,
    }
    if (estado === 'pendiente') cambios.estado = 'en_curso'

    const { error } = await supabase.from('sesiones').update(cambios).eq('id', sesion.id)

    if (error) {
      setError('No se ha podido guardar: ' + error.message)
      return
    }
    setError(null)
    if (estado === 'pendiente') setEstado('en_curso')
  }

  function cambiarRecibidos(delta: number) {
    const nuevo = Math.max(0, balonesRecibidos + delta)
    setBalonesRecibidos(nuevo)
    actualizarCampoRecibidos(nuevo)
  }

  function cambiarPerdidos(delta: number) {
    const nuevo = Math.max(0, balonesPerdidos + delta)
    setBalonesPerdidos(nuevo)
    actualizarCampo('balones_perdidos', nuevo)
  }

  async function confirmarReasignacion() {
    if (!entrenadorElegido) return
    setReasignando(true)
    setError(null)

    const { error } = await supabase.rpc('reasignar_sesion', {
      p_sesion_id: sesion.id,
      p_nuevo_entrenador_id: entrenadorElegido,
    })

    const nombre = entrenadores.find((en) => en.id === entrenadorElegido)?.nombre ?? null

    const sigueTeniendoAcceso = usuarioId === sesion.entrenador_asignado_id || usuarioId === entrenadorElegido
    if (!sigueTeniendoAcceso) {
      router.push('/entrenador')
      router.refresh()
      return
    }

    setReasignando(false)

    if (error) {
      setError('No se ha podido reasignar: ' + error.message)
      return
    }

    setEntrenadorRealId(entrenadorElegido)
    setNombreEntrenadorReal(nombre)
    setMostrarReasignar(false)
    setEntrenadorElegido('')
    if (!bloqueada) setEstado('pendiente')
  }

  async function deshacerReasignacion() {
    setReasignando(true)
    setError(null)

    const { error } = await supabase.rpc('reasignar_sesion', {
      p_sesion_id: sesion.id,
      p_nuevo_entrenador_id: sesion.entrenador_asignado_id,
    })

    const sigueTeniendoAcceso = usuarioId === sesion.entrenador_asignado_id
    if (!sigueTeniendoAcceso) {
      router.push('/entrenador')
      router.refresh()
      return
    }

    setReasignando(false)

    if (error) {
      setError('No se ha podido deshacer: ' + error.message)
      return
    }

    setEntrenadorRealId(sesion.entrenador_asignado_id)
    setNombreEntrenadorReal(null)
    if (!bloqueada) setEstado('pendiente')
  }

  async function guardarNota() {
    setGuardandoNota(true)
    setError(null)

    const { error } = await supabase
      .from('sesiones')
      .update({ nota_horario_real: notaHorario.trim() || null })
      .eq('id', sesion.id)

    setGuardandoNota(false)

    if (error) {
      setError('No se ha podido guardar la nota: ' + error.message)
      return
    }
    setNotaGuardada(true)
    setTimeout(() => setNotaGuardada(false), 3000)
  }

  async function cancelarEntrenamiento() {
    if (!motivoCancelacion) return
    setCancelando(true)
    setError(null)

    const { data: incidenciasResueltas, error } = await supabase.rpc('cancelar_entrenamiento', {
      p_sesion_id: sesion.id,
      p_motivo: motivoCancelacion,
    })

    setCancelando(false)

    if (error) {
      setError('No se ha podido cancelar: ' + error.message)
      return
    }
    setEstado('cancelada')
    setConflictoAviso(null)
    setMostrarCancelar(false)
    setHuecoLibre(true)
    setMotivoCancelacionGuardado(motivoCancelacion)

    // Si al cancelar se ha resuelto algún conflicto de horario (el propio o
    // el de otra sesión que colisionaba con esta), avisa al gestor de
    // material de que ya no hace falta que se preocupe por ello.
    for (const fila of incidenciasResueltas ?? []) {
      fetch('/api/notificar-conflicto-resuelto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ incidenciaId: fila.incidencia_id }),
      }).catch(() => {})
    }

    // Avisa al resto de entrenadores de que ha quedado libre un hueco de
    // cancha — puramente informativo, quien quiera aprovecharlo tiene que
    // crear su propio entrenamiento puntual a mano (ver issue #4).
    fetch('/api/notificar-hueco-liberado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        equipoNombre: sesion.equipos?.nombre ?? '—',
        pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
        canchaNombre: sesion.canchas?.nombre ?? null,
        fechaHora: sesion.fecha_hora,
        duracionMinutos: sesion.duracion_minutos ?? null,
        motivo: motivoCancelacion,
      }),
    }).catch(() => {})
  }

  async function deshacerCancelacion() {
    if (!motivoDeshacer) return
    setDeshaciendo(true)
    setError(null)

    const { error } = await supabase.rpc('deshacer_cancelacion_entrenamiento', {
      p_sesion_id: sesion.id,
      p_motivo: motivoDeshacer,
    })

    setDeshaciendo(false)

    if (error) {
      setError('No se ha podido deshacer: ' + error.message)
      return
    }

    // Avisa al resto de entrenadores de que el hueco que se había dado por
    // libre ya no lo está — el entrenamiento finalmente sí se va a realizar.
    fetch('/api/notificar-hueco-ocupado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        equipoNombre: sesion.equipos?.nombre ?? '—',
        pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
        canchaNombre: sesion.canchas?.nombre ?? null,
        fechaHora: sesion.fecha_hora,
        duracionMinutos: sesion.duracion_minutos ?? null,
        motivo: motivoDeshacer,
      }),
    }).catch(() => {})

    setEstado('pendiente')
    setMostrarDeshacer(false)
    setMotivoCancelacionGuardado(null)
    router.refresh()
  }

  async function finalizar() {
    setGuardando(true)
    setError(null)

    const { error } = await supabase.from('sesiones').update({ estado: 'finalizada' }).eq('id', sesion.id)

    setGuardando(false)

    if (error) {
      setError('No se ha podido finalizar: ' + error.message)
      return
    }

    router.push('/entrenador')
    router.refresh()
  }

  const hora = new Date(sesion.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

  const badgeEstado = cancelada
    ? { texto: 'Cancelado', clase: 'bg-red-50 text-[var(--rojo)]' }
    : finalizada
    ? { texto: 'Finalizado', clase: 'bg-gray-100 text-gray-500' }
    : estado === 'en_curso'
    ? { texto: 'En curso', clase: 'bg-[var(--verde-claro)] text-[var(--verde-oscuro)]' }
    : { texto: 'Pendiente', clase: 'bg-[var(--verde-claro)] text-[var(--verde-oscuro)]' }

  return (
    <div className="flex items-center justify-center px-4 py-8 md:py-14">
      <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-[#DCEAD1] p-6">
        <div className="flex justify-between items-center mb-2">
          <p className="text-xs text-gray-500 font-medium">Hoy, {hora}</p>
          <span className={`text-xs font-medium rounded-full px-3 py-1 ${badgeEstado.clase}`}>
            {badgeEstado.texto}
          </span>
        </div>

        <h1 className="font-display uppercase text-2xl font-semibold tracking-wide text-[var(--tinta)] leading-tight mt-1">
          {sesion.equipos?.nombre ?? '—'}
        </h1>
        <div className="flex items-center gap-2 mb-2">
          <p className="text-sm text-gray-500">
            {sesion.canchas?.pabellones?.nombre}
            {sesion.canchas?.nombre ? ` · ${sesion.canchas.nombre}` : ''}
          </p>
          <span className="text-[10px] font-medium text-gray-500 bg-gray-100 rounded px-1.5 py-0.5">
            {sesion.tipo_balon === 'v5000' ? 'V5000' : 'V4000'}
          </span>
        </div>

        {conflictoAviso && (
          <p className="text-xs text-[var(--rojo)] bg-red-50 border border-red-100 rounded-lg px-3 py-2 mb-2">
            ⚠️ {conflictoAviso}
          </p>
        )}

        {cancelada && (
          <p className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 mb-2">
            Motivo de la cancelación: {etiquetaMotivoCancelacion(motivoCancelacionGuardado)}
            {!huecoLibre && ' · Otro entrenador ya ha ocupado este hueco.'}
          </p>
        )}

        {sustituido && nombreEntrenadorReal && (
          <p
            className="text-xs rounded-full px-3 py-1 inline-block mb-2"
            style={{ backgroundColor: '#FBF0CC', color: 'var(--dorado-texto)' }}
          >
            Sustituido por: {nombreEntrenadorReal}
          </p>
        )}

        {!puedeEditar && !bloqueada && (
          <p className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 mb-2">
            Este entrenamiento lo lleva ahora {nombreEntrenadorReal ?? 'otra persona'}, así que no puedes
            modificar los balones. Si necesitas hacerlo, reasígnatelo primero con el botón de abajo.
          </p>
        )}

        <div className="border-t border-[#EFF5EA] pt-5 mb-5">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-3">Balones recibidos</p>
          <div className="flex items-center gap-4">
            <button
              onClick={() => cambiarRecibidos(-1)}
              disabled={bloqueada || !puedeEditar}
              className="w-11 h-11 rounded-full border-2 border-[var(--verde)] text-[var(--verde-oscuro)] text-xl font-medium hover:bg-[var(--verde-claro)] transition-colors disabled:opacity-30 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
              aria-label="Restar balón recibido"
            >
              −
            </button>
            <span className="font-display text-3xl font-semibold w-10 text-center text-[var(--tinta)]">
              {balonesRecibidos}
            </span>
            <button
              onClick={() => cambiarRecibidos(1)}
              disabled={bloqueada || !puedeEditar}
              className="w-11 h-11 rounded-full border-2 border-[var(--verde)] text-[var(--verde-oscuro)] text-xl font-medium hover:bg-[var(--verde-claro)] transition-colors disabled:opacity-30 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
              aria-label="Sumar balón recibido"
            >
              +
            </button>
          </div>
        </div>

        <div className="border-t border-[#EFF5EA] pt-5 mb-5">
          <p className="text-xs font-medium uppercase tracking-wide text-gray-500 mb-3">Balones perdidos hoy</p>
          <div className="flex items-center gap-4">
            <button
              onClick={() => cambiarPerdidos(-1)}
              disabled={bloqueada || !puedeEditar}
              className="w-11 h-11 rounded-full border-2 border-[var(--verde)] text-[var(--verde-oscuro)] text-xl font-medium hover:bg-[var(--verde-claro)] transition-colors disabled:opacity-30 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
              aria-label="Restar balón perdido"
            >
              −
            </button>
            <span className="font-display text-3xl font-semibold w-10 text-center text-[var(--tinta)]">
              {balonesPerdidos}
            </span>
            <button
              onClick={() => cambiarPerdidos(1)}
              disabled={bloqueada || !puedeEditar}
              className="w-11 h-11 rounded-full border-2 border-[var(--verde)] text-[var(--verde-oscuro)] text-xl font-medium hover:bg-[var(--verde-claro)] transition-colors disabled:opacity-30 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
              aria-label="Sumar balón perdido"
            >
              +
            </button>
          </div>
        </div>

        {/* --- Reasignar entrenamiento --- */}
        <div className="border-t border-[#EFF5EA] pt-5 mb-5">
          {!mostrarReasignar ? (
            <div className="flex gap-2">
              <button
                onClick={() => setMostrarReasignar(true)}
                disabled={bloqueada}
                className="flex-1 text-left text-sm border border-[var(--verde)] text-[var(--verde-oscuro)] rounded-lg px-3 py-2.5 hover:bg-[var(--verde-claro)] transition-colors disabled:opacity-40 disabled:border-gray-300 disabled:text-gray-400 disabled:hover:bg-transparent"
              >
                {sustituido ? 'Cambiar sustitución' : 'Reasignar entrenamiento'}
              </button>
              {sustituido && (
                <button
                  onClick={deshacerReasignacion}
                  disabled={bloqueada || reasignando}
                  className="text-xs text-gray-500 hover:underline disabled:opacity-40"
                >
                  Deshacer
                </button>
              )}
            </div>
          ) : (
            <div>
              <p className="text-xs text-gray-500 mb-2">¿Quién va a llevar este entrenamiento?</p>
              <div className="flex gap-2">
                <select
                  value={entrenadorElegido}
                  onChange={(e) => setEntrenadorElegido(e.target.value)}
                  className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">Selecciona…</option>
                  {entrenadores
                    .filter((en) => en.id !== entrenadorRealId)
                    .map((en) => (
                      <option key={en.id} value={en.id}>{en.nombre}</option>
                    ))}
                </select>
                <button
                  onClick={confirmarReasignacion}
                  disabled={!entrenadorElegido || reasignando}
                  className="text-sm bg-[var(--verde-oscuro)] text-white rounded-lg px-4 py-2 hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
                >
                  Confirmar
                </button>
              </div>
              <button
                onClick={() => { setMostrarReasignar(false); setEntrenadorElegido('') }}
                className="text-xs text-gray-500 mt-2"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>

        {/* --- Nota de hora real --- */}
        {puedeEditar && !bloqueada && (
          <div className="border-t border-[#EFF5EA] pt-5 mb-5">
            <p className="text-xs text-gray-500 mb-2">
              ¿Ha sido a una hora distinta a la habitual? (opcional)
            </p>
            <div className="flex gap-2">
              <input
                value={notaHorario}
                onChange={(e) => setNotaHorario(e.target.value)}
                placeholder="Ej: empezamos a las 18:00 en vez de 20:00"
                className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
              />
              <button
                onClick={guardarNota}
                disabled={guardandoNota}
                className="text-sm border border-gray-300 rounded-lg px-3 py-2 hover:bg-gray-50 disabled:opacity-50"
              >
                {guardandoNota ? 'Guardando…' : 'Guardar'}
              </button>
            </div>
            {notaGuardada && <p className="text-xs text-[var(--verde-oscuro)] mt-1">Nota guardada.</p>}
          </div>
        )}
        {!puedeEditar && sesion.nota_horario_real && (
          <p className="text-xs text-gray-500 bg-gray-50 rounded-lg px-3 py-2 mb-4">
            Hora real anotada: {sesion.nota_horario_real}
          </p>
        )}

        {error && <p className="text-xs text-[var(--rojo)] mb-3">{error}</p>}

        <a
          href={`/entrenador/incidencia/nueva?sesionId=${sesion.id}`}
          className="block w-full text-center text-sm border border-gray-200 text-gray-700 rounded-lg px-3 py-2.5 mb-2 hover:bg-gray-50 transition-colors"
        >
          Reportar incidencia de este entrenamiento
        </a>

        <button
          onClick={finalizar}
          disabled={bloqueada || guardando || !puedeEditar}
          className="w-full bg-[var(--verde-oscuro)] text-white rounded-lg py-3 text-sm font-medium hover:bg-[var(--verde)] transition-colors disabled:opacity-50 mb-2"
        >
          {cancelada ? 'Entrenamiento cancelado' : finalizada ? 'Entrenamiento finalizado' : guardando ? 'Guardando…' : 'Finalizar entrenamiento'}
        </button>

        {cancelada && puedeCancelar && huecoLibre && (
          mostrarDeshacer ? (
            <div className="border-t border-[#EFF5EA] pt-4 mt-2">
              <p className="text-xs text-gray-500 mb-2">¿Por qué se deshace la cancelación?</p>
              <div className="flex gap-2">
                <select
                  value={motivoDeshacer}
                  onChange={(e) => setMotivoDeshacer(e.target.value)}
                  className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">Selecciona un motivo…</option>
                  {MOTIVOS_DESHACER_CANCELACION.map((m) => (
                    <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
                  ))}
                </select>
                <button
                  onClick={deshacerCancelacion}
                  disabled={!motivoDeshacer || deshaciendo}
                  className="text-sm bg-[var(--verde-oscuro)] text-white rounded-lg px-4 py-2 hover:bg-[var(--verde)] transition-colors disabled:opacity-50"
                >
                  {deshaciendo ? 'Deshaciendo…' : 'Confirmar'}
                </button>
              </div>
              <button
                onClick={() => { setMostrarDeshacer(false); setMotivoDeshacer('') }}
                className="text-xs text-gray-500 mt-2"
              >
                Volver
              </button>
            </div>
          ) : (
            <button
              onClick={() => setMostrarDeshacer(true)}
              className="w-full text-sm text-[var(--verde-oscuro)] py-1.5 hover:underline"
            >
              Deshacer cancelación
            </button>
          )
        )}

        {puedeCancelar && !finalizada && !cancelada && (
          mostrarCancelar ? (
            <div className="border-t border-[#EFF5EA] pt-4 mt-2">
              <p className="text-xs text-gray-500 mb-2">¿Por qué se cancela este entrenamiento?</p>
              <div className="flex gap-2">
                <select
                  value={motivoCancelacion}
                  onChange={(e) => setMotivoCancelacion(e.target.value)}
                  className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">Selecciona un motivo…</option>
                  {MOTIVOS_CANCELACION.map((m) => (
                    <option key={m.valor} value={m.valor}>{m.etiqueta}</option>
                  ))}
                </select>
                <button
                  onClick={cancelarEntrenamiento}
                  disabled={!motivoCancelacion || cancelando}
                  className="text-sm bg-[var(--rojo)] text-white rounded-lg px-4 py-2 hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  {cancelando ? 'Cancelando…' : 'Confirmar'}
                </button>
              </div>
              <button
                onClick={() => { setMostrarCancelar(false); setMotivoCancelacion('') }}
                className="text-xs text-gray-500 mt-2"
              >
                Volver
              </button>
            </div>
          ) : (
            <button
              onClick={() => setMostrarCancelar(true)}
              className="w-full text-sm text-[var(--rojo)] py-1.5 hover:underline"
            >
              Cancelar este entrenamiento
            </button>
          )
        )}
      </div>
    </div>
  )
}
