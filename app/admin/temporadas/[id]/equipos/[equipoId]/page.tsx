import Link from 'next/link'
import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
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
import type { Capitania } from '@/lib/capitaniaEquipo'
import type { Deportista, PersonaDeportista } from './DeportistasEquipo'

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

type FilaEquipo = {
  id: string
  nombre: string
  tipo_liga: string
  categoria: string
  genero: string
  entrenador_principal_id: string | null
  entrenador_secundario_id: string | null
  entrenador_principal_nombre: string | null
  entrenador_secundario_nombre: string | null
  // Feature #75: fecha de fin de la temporada (YYYY-MM-DD), tope y valor por defecto de la vigencia de un horario.
  temporada_fin: string
}

type FilaHorario = {
  id: string
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number
  cancha_id: string
  entrenador_habitual_id: string | null
  fusionado_con_id: string | null
  // Feature #827: horario de otro equipo con el que comparte entrenamiento, y su equipo.
  compartido_con_id: string | null
  compartido_con_equipo: string | null
  // Feature #75: vigencia del horario (YYYY-MM-DD).
  vigente_desde: string
  vigente_hasta: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  entrenador_nombre: string | null
}

type HorarioEquipo = Omit<FilaHorario, 'cancha_nombre' | 'pabellon_nombre' | 'entrenador_nombre'> & {
  canchas: { nombre: string | null; pabellones: { nombre: string | null } }
  perfiles: { nombre: string } | null
}

// fecha_hora (timestamptz) llega como texto — lib/db/pool.ts.
type FilaPuntual = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  estado: string
  balones_perdidos: number | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  entrenador_real_nombre: string | null
}

type EntrenamientoPuntual = Omit<FilaPuntual, 'cancha_nombre' | 'pabellon_nombre' | 'entrenador_real_nombre'> & {
  canchas: { nombre: string | null; pabellones: { nombre: string | null } }
  entrenador_real: { nombre: string } | null
  incidencias: { id: string; estado: string }[]
}

type FilaIncidencia = { sesion_id: string; id: string; estado: string }
type Cancha = { id: string; nombre: string; pabellon_id: string }
type PabellonConCanchas = { id: string; nombre: string; canchas: Cancha[] }
type Entrenador = { id: string; nombre: string }

type FilaDeportista = {
  id: string
  persona_id: string
  fecha_alta: string
  fecha_baja: string | null
  dorsal_camiseta: number | null
  capitania: Capitania | null
  nombre: string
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

  const { equipo, horarios, puntuales, pabellones, entrenadores, deportistas, deportistasDisponibles } = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return {
        equipo: null, horarios: [] as HorarioEquipo[], puntuales: [] as EntrenamientoPuntual[],
        pabellones: [] as PabellonConCanchas[], entrenadores: [] as Entrenador[],
        deportistas: [] as Deportista[], deportistasDisponibles: [] as PersonaDeportista[],
      }
    }

    const { rows: equipoRows } = await client.query<FilaEquipo>(
      `select
         eq.id, eq.nombre, eq.tipo_liga, eq.categoria, eq.genero,
         eq.entrenador_principal_id, eq.entrenador_secundario_id,
         ppp.nombre as entrenador_principal_nombre, psp.nombre as entrenador_secundario_nombre,
         (select t.fecha_fin::text from temporadas t where t.id = eq.temporada_id) as temporada_fin
       from equipos eq
       left join usuarios pp on pp.id = eq.entrenador_principal_id
       left join personas ppp on ppp.id = pp.persona_id
       left join usuarios ps on ps.id = eq.entrenador_secundario_id
       left join personas psp on psp.id = ps.persona_id
       where eq.id = $1 and eq.temporada_id = $2`,
      [id, temporadaId]
    )
    const filaEquipo = equipoRows[0]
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

    const { rows: horariosRows } = await client.query<FilaHorario>(
      `select
         h.id, h.dia_semana, h.hora_inicio, h.duracion_minutos, h.cancha_id, h.entrenador_habitual_id, h.fusionado_con_id,
         h.vigente_desde::text as vigente_desde, h.vigente_hasta::text as vigente_hasta,
         h.compartido_con_id, eqc.nombre as compartido_con_equipo,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, pep.nombre as entrenador_nombre
       from horarios_planificados h
       left join canchas ca on ca.id = h.cancha_id
       left join pabellones pa on pa.id = ca.pabellon_id
       left join usuarios pe on pe.id = h.entrenador_habitual_id
       left join personas pep on pep.id = pe.persona_id
       left join horarios_planificados hc on hc.id = h.compartido_con_id
       left join equipos eqc on eqc.id = hc.equipo_id
       where h.equipo_id = $1
       order by h.dia_semana`,
      [id]
    )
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

    const { rows: puntualesRows } = await client.query<FilaPuntual>(
      `select
         s.id, e.fecha_hora, e.duracion_minutos, s.estado, s.balones_perdidos,
         ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre, prp.nombre as entrenador_real_nombre
       from sesiones s
       join eventos e on e.id = s.evento_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = coalesce(ca.pabellon_id, e.pabellon_id)
       left join usuarios pr on pr.id = s.entrenador_real_id
       left join personas prp on prp.id = pr.persona_id
       where e.equipo_id = $1 and e.horario_planificado_id is null
       order by e.fecha_hora desc
       limit 30`,
      [id]
    )
    const idsSesiones = puntualesRows.map((s) => s.id)
    const { rows: incidenciasRows } = idsSesiones.length > 0
      ? await client.query<FilaIncidencia>(
          'select sesion_id, id, estado from incidencias where sesion_id = any($1::uuid[])',
          [idsSesiones]
        )
      : { rows: [] as FilaIncidencia[] }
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

    const { rows: pabellonesRows } = await client.query<{ id: string; nombre: string }>('select id, nombre from pabellones order by nombre')
    const { rows: canchasRows } = await client.query<Cancha>('select id, nombre, pabellon_id from canchas')
    const pabellones = pabellonesRows.map((p): PabellonConCanchas => ({ ...p, canchas: canchasRows.filter((c) => c.pabellon_id === p.id) }))

    const { rows: entrenadores } = await client.query<Entrenador>(
      `select u.id, p.nombre
         from usuarios u
         join personas p on p.id = u.persona_id
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
        where u.activo = true
        order by p.nombre`
    )

    const { rows: deportistasRows } = await client.query<FilaDeportista>(
      `select ej.id, ej.persona_id, ej.fecha_alta, ej.fecha_baja, ej.dorsal_camiseta, ej.capitania, p.nombre
         from equipo_deportistas ej
         join personas p on p.id = ej.persona_id
        where ej.equipo_id = $1
        order by (ej.fecha_baja is null) desc, p.nombre`,
      [id]
    )
    const idsDeportistas = deportistasRows.map((j) => j.id)
    const { rows: posicionesRows } = idsDeportistas.length > 0
      ? await client.query<{ equipo_deportista_id: string; posicion: string; es_principal: boolean }>(
          'select equipo_deportista_id, posicion, es_principal from equipo_deportista_posiciones where equipo_deportista_id = any($1::uuid[])',
          [idsDeportistas]
        )
      : { rows: [] as { equipo_deportista_id: string; posicion: string; es_principal: boolean }[] }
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

    // Personas con rol deportista sin alta activa en ningún equipo de la
    // temporada de este (feature #638: un solo equipo por temporada) — sí
    // pueden tenerla en otra temporada, o haber causado baja de este mismo.
    const { rows: deportistasDisponibles } = await client.query<PersonaDeportista>(
      `select p.id, p.nombre
         from personas p
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
        where not exists (
          select 1 from equipo_deportistas ej
            join equipos e on e.id = ej.equipo_id
           where ej.persona_id = p.id and e.temporada_id = $1 and ej.fecha_baja is null
        )
        order by p.nombre`,
      [temporadaId]
    )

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
          const horaInicioTexto = fechaHora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
          const horaFinTexto = s.duracion_minutos
            ? minutosAHora(aMinutos(horaInicioTexto) + s.duracion_minutos)
            : null
          const fechaHoraTexto =
            fechaHora.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' }) +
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
