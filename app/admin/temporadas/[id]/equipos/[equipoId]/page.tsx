import Link from 'next/link'
import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerPosicionesDeAltas } from '@/lib/db/equipoDeportistas'
import { obtenerIncidenciasDeSesiones } from '@/lib/db/incidenciasDeSesiones'
import { obtenerPabellonesConCanchas } from '@/lib/calendario/construirSemanaCuadrante'
import { obtenerEntrenadoresActivos, type EntrenadorOpcion as Entrenador } from '@/lib/entrenador/listaEntrenadores'
import {
  obtenerDeportistasDeEquipo,
  obtenerDeportistasSinEquipoEnTemporada,
  obtenerEquipoDeTemporada,
  obtenerHorariosDeEquipo,
  obtenerPuntualesDeEquipo,
  type FilaHorario,
  type FilaPuntualEquipo,
} from '@/lib/temporadas/detalleEquipo'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { TIPOS_LIGA, CATEGORIAS, GENEROS, etiquetaDe, claseTipoLiga } from '@/lib/clasificacionEquipos'
import FormularioHorarioEquipo from './FormularioHorarioEquipo'
import FilaHorarioEquipo from './FilaHorarioEquipo'
import EditarEntrenadoresEquipo from './EditarEntrenadoresEquipo'
import FilaEntrenamientoPuntual from './FilaEntrenamientoPuntual'
import DeportistasEquipo from './DeportistasEquipo'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'
import { obtenerDuracionEntrenamientoClub } from '@/lib/club'
import type { Deportista, PersonaDeportista } from './DeportistasEquipo'
import { fechaCorta, horaEnZona } from '@/lib/formatoFecha'
import { obtenerZonaClub } from '@/lib/club'

function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}
function minutosAHora(totalMinutos: number): string {
  const minutosEnDia = ((totalMinutos % 1440) + 1440) % 1440
  const horas = Math.floor(minutosEnDia / 60)
  const minutos = minutosEnDia % 60
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`
}

type HorarioEquipo = Omit<FilaHorario, 'cancha_nombre' | 'pabellon_nombre' | 'entrenador_nombre'> & {
  canchas: { nombre: string | null; pabellones: { nombre: string | null } }
  perfiles: { nombre: string } | null
}

type EntrenamientoPuntual = Omit<FilaPuntualEquipo, 'cancha_nombre' | 'pabellon_nombre' | 'entrenador_real_nombre'> & {
  canchas: { nombre: string | null; pabellones: { nombre: string | null } }
  entrenador_real: { nombre: string } | null
  incidencias: { id: string; estado: string }[]
}

const ETIQUETA_ESTADO: Record<string, { texto: string; clase: string }> = {
  pendiente: { texto: 'Pendiente', clase: 'bg-info/10 text-info' },
  en_curso: { texto: 'En curso', clase: 'bg-info/10 text-info' },
  finalizada: { texto: 'Finalizado', clase: 'bg-line/40 text-text-secondary' },
  cancelada: { texto: 'Cancelado', clase: 'bg-danger/10 text-danger' },
}

export default async function PaginaDetalleEquipo({ params }: { params: Promise<{ id: string; equipoId: string }> }) {
  await exigirPermiso('gestionarDeportivo')
  const { id: temporadaId, equipoId: id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()
  const zona = await obtenerZonaClub()

  const { equipo, horarios, puntuales, pabellones, entrenadores, deportistas, deportistasDisponibles } = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return {
        equipo: null, horarios: [] as HorarioEquipo[], puntuales: [] as EntrenamientoPuntual[],
        pabellones: [] as Awaited<ReturnType<typeof obtenerPabellonesConCanchas>>, entrenadores: [] as Entrenador[],
        deportistas: [] as Deportista[], deportistasDisponibles: [] as PersonaDeportista[],
      }
    }

    const filaEquipo = await obtenerEquipoDeTemporada(client, id, temporadaId)
    const equipo = filaEquipo
      ? {
          id: filaEquipo.id,
          nombre: filaEquipo.nombre,
          tipo_liga: filaEquipo.tipo_liga,
          categoria: filaEquipo.categoria,
          genero: filaEquipo.genero,
          entrenador_principal_id: filaEquipo.entrenador_principal_id,
          entrenador_secundario_id: filaEquipo.entrenador_secundario_id,
          entrenador_principal: filaEquipo.entrenador_principal_nombre ? { nombre: filaEquipo.entrenador_principal_nombre } : null,
          entrenador_secundario: filaEquipo.entrenador_secundario_nombre ? { nombre: filaEquipo.entrenador_secundario_nombre } : null,
          temporada_fin: filaEquipo.temporada_fin,
        }
      : null

    const horariosRows = await obtenerHorariosDeEquipo(client, id)
    const horarios = horariosRows.map((h): HorarioEquipo => ({
      id: h.id,
      dia_semana: h.dia_semana,
      hora_inicio: h.hora_inicio,
      duracion_minutos: h.duracion_minutos,
      cancha_id: h.cancha_id,
      entrenador_habitual_id: h.entrenador_habitual_id,
      fusionado_con_id: h.fusionado_con_id,
      compartido_con_id: h.compartido_con_id,
      compartido_con_equipo: h.compartido_con_equipo,
      vigente_desde: h.vigente_desde,
      vigente_hasta: h.vigente_hasta,
      canchas: { nombre: h.cancha_nombre, pabellones: { nombre: h.pabellon_nombre } },
      perfiles: h.entrenador_nombre ? { nombre: h.entrenador_nombre } : null,
    }))

    const puntualesRows = await obtenerPuntualesDeEquipo(client, id)
    const incidenciasRows = await obtenerIncidenciasDeSesiones(client, puntualesRows.map((s) => s.id))
    const puntuales = puntualesRows.map((s): EntrenamientoPuntual => ({
      id: s.id,
      fecha_hora: s.fecha_hora,
      duracion_minutos: s.duracion_minutos,
      estado: s.estado,
      balones_perdidos: s.balones_perdidos,
      canchas: { nombre: s.cancha_nombre, pabellones: { nombre: s.pabellon_nombre } },
      entrenador_real: s.entrenador_real_nombre ? { nombre: s.entrenador_real_nombre } : null,
      incidencias: incidenciasRows.filter((i) => i.sesion_id === s.id).map((i) => ({ id: i.id, estado: i.estado })),
    }))

    const pabellones = await obtenerPabellonesConCanchas(client)
    const entrenadores = await obtenerEntrenadoresActivos(client)

    const deportistasRows = await obtenerDeportistasDeEquipo(client, id)
    const posicionesRows = await obtenerPosicionesDeAltas(client, deportistasRows.map((j) => j.id))
    const deportistas = deportistasRows.map((j): Deportista => ({
      id: j.id,
      personaId: j.persona_id,
      nombre: j.nombre,
      fechaAlta: j.fecha_alta,
      fechaBaja: j.fecha_baja,
      dorsalCamiseta: j.dorsal_camiseta,
      capitania: j.capitania,
      posiciones: posicionesRows
        .filter((p) => p.equipo_deportista_id === j.id)
        .map((p) => ({ posicion: p.posicion, esPrincipal: p.es_principal })),
    }))

    const deportistasDisponibles = await obtenerDeportistasSinEquipoEnTemporada(client, temporadaId)

    return { equipo, horarios, puntuales, pabellones, entrenadores, deportistas, deportistasDisponibles }
  }, usuarioId)
  const duracionPorDefectoMinutos = await obtenerDuracionEntrenamientoClub()

  if (!equipo) notFound()

  const pabellonesOrdenados = ordenarPabellonesConCanchas(pabellones ?? [])

  return (
    <div>
      <Link href={`/admin/temporadas/${temporadaId}/equipos`} className="text-xs text-text-secondary hover:underline">← Volver a equipos</Link>

      <div className="flex items-center gap-2 flex-wrap mt-2 mb-1">
        <h2 className="font-display uppercase tracking-wide font-semibold text-ink">{equipo.nombre}</h2>
        <span className={`text-xs rounded-md px-2 py-0.5 ${claseTipoLiga(equipo.tipo_liga)}`}>
          {etiquetaDe(TIPOS_LIGA, equipo.tipo_liga)}
        </span>
        <span className="text-xs bg-line/40 text-text-secondary rounded-md px-2 py-0.5">{etiquetaDe(CATEGORIAS, equipo.categoria)}</span>
        <span className="text-xs bg-line/40 text-text-secondary rounded-md px-2 py-0.5">{etiquetaDe(GENEROS, equipo.genero)}</span>
      </div>

      <div className="mb-6">
        <p className="text-sm text-text-secondary">
          Entrenador principal: <span className="font-medium">{equipo.entrenador_principal?.nombre ?? 'Sin asignar'}</span>
          {equipo.entrenador_secundario?.nombre && (
            <> · Segundo: <span className="font-medium">{equipo.entrenador_secundario.nombre}</span></>
          )}
        </p>
        <div className="mt-2">
          <EditarEntrenadoresEquipo
            equipoId={equipo.id}
            entrenadores={entrenadores ?? []}
            principalActual={equipo.entrenador_principal_id}
            segundoActual={equipo.entrenador_secundario_id}
          />
        </div>
      </div>

      <p className="text-sm font-medium mb-2">Deportistas</p>
      <div className="mb-8">
        <DeportistasEquipo equipoId={equipo.id} generoEquipo={equipo.genero} deportistas={deportistas ?? []} disponibles={deportistasDisponibles ?? []} />
      </div>

      <p className="text-sm font-medium mb-2">Horario de entrenamiento planificado</p>
      <div className="bg-surface border border-line rounded-lg divide-y divide-line mb-2">
        {(!horarios || horarios.length === 0) && (
          <p className="p-4 text-sm text-text-secondary">Este equipo todavía no tiene horarios planificados configurados.</p>
        )}
        {/* Issue #261: un par fusionado (issue #259) se presenta como una
            única fila — el horario con el id "menor" hace de principal
            (editable) y la pareja solo aporta el nombre de su cancha. */}
        {horarios
          ?.filter((h) => !h.fusionado_con_id || h.id < h.fusionado_con_id)
          .map((h) => {
            const pareja = h.fusionado_con_id ? horarios.find((otro) => otro.id === h.fusionado_con_id) : null
            return (
              <FilaHorarioEquipo
                key={h.id}
                horario={h}
                equipoId={equipo.id}
                equipo={{
                  entrenador_principal_id: equipo.entrenador_principal_id,
                  entrenador_secundario_id: equipo.entrenador_secundario_id,
                }}
                pabellones={pabellonesOrdenados}
                entrenadores={entrenadores ?? []}
                nombrePabellon={h.canchas?.pabellones?.nombre ?? ''}
                nombreCancha={h.canchas?.nombre ?? ''}
                nombreEntrenador={h.perfiles?.nombre ?? 'Sin entrenador'}
                finTemporada={equipo.temporada_fin}
                horarioPareja={pareja ? { nombreCancha: pareja.canchas?.nombre ?? '' } : null}
                equipoCompartido={h.compartido_con_equipo}
              />
            )
          })}
      </div>

      <div className="mb-8">
        <FormularioHorarioEquipo
          equipoId={equipo.id}
          pabellones={pabellonesOrdenados}
          entrenadores={entrenadores ?? []}
          entrenadorPrincipalId={equipo.entrenador_principal_id}
          entrenadorSecundarioId={equipo.entrenador_secundario_id}
          duracionPorDefectoMinutos={duracionPorDefectoMinutos}
          finTemporada={equipo.temporada_fin}
        />
        <Link href="/admin/cuadrante" className="block text-xs text-text-secondary mt-2 hover:underline">
          Ver el cuadrante completo del día →
        </Link>
      </div>

      <p className="text-sm font-medium mb-2">Entrenamientos puntuales</p>
      <div className="bg-surface border border-line rounded-lg divide-y divide-line">
        {(!puntuales || puntuales.length === 0) && (
          <p className="p-4 text-sm text-text-secondary">No hay entrenamientos puntuales registrados para este equipo.</p>
        )}
        {puntuales?.map((s) => {
          const etiqueta = ETIQUETA_ESTADO[s.estado] ?? { texto: s.estado, clase: 'bg-line/40 text-text-secondary' }
          const fechaHora = new Date(s.fecha_hora)
          const horaInicioTexto = horaEnZona(fechaHora, zona)
          const horaFinTexto = s.duracion_minutos
            ? minutosAHora(aMinutos(horaInicioTexto) + s.duracion_minutos)
            : null
          const fechaHoraTexto =
            fechaCorta(fechaHora, zona) +
            ` ${horaInicioTexto}${horaFinTexto ? `–${horaFinTexto}` : ''}`
          const nombreUbicacion = `${s.canchas?.pabellones?.nombre ?? ''}${s.canchas?.nombre ? ` · ${s.canchas.nombre}` : ''}`
          const incidenciasAbiertas = (s.incidencias ?? []).filter((i) => i.estado === 'abierta').length
          return (
            <FilaEntrenamientoPuntual
              key={s.id}
              sesionId={s.id}
              fechaHoraTexto={fechaHoraTexto}
              duracionMin={s.duracion_minutos ?? null}
              nombreUbicacion={nombreUbicacion}
              nombreEntrenador={s.entrenador_real?.nombre ?? '—'}
              etiquetaTexto={etiqueta.texto}
              etiquetaClase={etiqueta.clase}
              balonesPerdidos={s.balones_perdidos ?? 0}
              incidenciasAbiertas={incidenciasAbiertas}
            />
          )
        })}
      </div>
    </div>
  )
}
