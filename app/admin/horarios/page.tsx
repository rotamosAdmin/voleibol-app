import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import FormularioHorario from './FormularioHorario'
import FilaHorario from './FilaHorario'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

export default async function PaginaHorarios() {
  const usuarioId = await obtenerUsuarioActual()

  const { equipos, pabellones, entrenadores, horarios, error } = usuarioId
    ? await conTransaccion(async (client) => {
        const { rows: adminRows } = await client.query<{ es_admin: boolean }>('select es_admin() as es_admin')
        if (!adminRows[0]?.es_admin) {
          return { equipos: [] as any[], pabellones: [] as any[], entrenadores: [] as any[], horarios: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }
        }

        const { rows: equipos } = await client.query(
          'select id, nombre, entrenador_principal_id, entrenador_secundario_id from equipos order by nombre'
        )
        const { rows: pabellonesRows } = await client.query('select id, nombre from pabellones order by nombre')
        const { rows: canchasRows } = await client.query('select id, nombre, pabellon_id from canchas')
        const pabellones = pabellonesRows.map((p: any) => ({
          ...p,
          canchas: canchasRows.filter((c: any) => c.pabellon_id === p.id),
        }))
        const { rows: entrenadores } = await client.query(
          `select u.id, p.nombre
             from usuarios u
             join personas p on p.id = u.persona_id
             join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
            where u.activo = true
            order by p.nombre`
        )
        const { rows: horariosRows } = await client.query(
          `select
             h.id, h.dia_semana, h.hora_inicio, h.equipo_id, h.cancha_id, h.entrenador_habitual_id, h.fusionado_con_id,
             eq.nombre as equipo_nombre, eq.entrenador_principal_id as equipo_entrenador_principal_id,
             eq.entrenador_secundario_id as equipo_entrenador_secundario_id,
             ca.nombre as cancha_nombre, pa.nombre as pabellon_nombre,
             pep.nombre as entrenador_nombre
           from horarios_planificados h
           join equipos eq on eq.id = h.equipo_id
           left join canchas ca on ca.id = h.cancha_id
           left join pabellones pa on pa.id = ca.pabellon_id
           left join usuarios pe on pe.id = h.entrenador_habitual_id
           left join personas pep on pep.id = pe.persona_id
           order by h.dia_semana, h.hora_inicio`
        )
        const horarios = horariosRows.map((h: any) => ({
          id: h.id,
          dia_semana: h.dia_semana,
          hora_inicio: h.hora_inicio,
          equipo_id: h.equipo_id,
          cancha_id: h.cancha_id,
          entrenador_habitual_id: h.entrenador_habitual_id,
          fusionado_con_id: h.fusionado_con_id,
          equipos: {
            nombre: h.equipo_nombre,
            entrenador_principal_id: h.equipo_entrenador_principal_id,
            entrenador_secundario_id: h.equipo_entrenador_secundario_id,
          },
          canchas: { nombre: h.cancha_nombre, pabellones: { nombre: h.pabellon_nombre } },
          perfiles: h.entrenador_nombre ? { nombre: h.entrenador_nombre } : null,
        }))

        return { equipos, pabellones, entrenadores, horarios, error: null as { message: string } | null }
      }, usuarioId)
    : { equipos: [] as any[], pabellones: [] as any[], entrenadores: [] as any[], horarios: [] as any[], error: null as { message: string } | null }

  const pabellonesOrdenados = ordenarPabellonesConCanchas(pabellones ?? [])

  return (
    <div>
      <h2 className="text-base font-medium mb-4">Horarios planificados</h2>

      <FormularioHorario
        equipos={equipos ?? []}
        pabellones={pabellonesOrdenados}
        entrenadores={entrenadores ?? []}
      />

      <div className="mt-6 bg-white border border-gray-200 rounded-lg divide-y">
        {error && (
          <p className="p-4 text-sm text-red-600">
            No se han podido cargar los horarios: {error.message}
          </p>
        )}

        {!error && horarios?.length === 0 && (
          <p className="p-4 text-sm text-gray-500">
            Todavía no hay horarios creados. Añade el primero arriba.
          </p>
        )}

        {/* Issue #261: un par fusionado (issue #259) se presenta como una
            única fila — el horario con el id "menor" hace de principal
            (editable) y la pareja solo aporta el nombre de su cancha. */}
        {horarios
          ?.filter((h: any) => !h.fusionado_con_id || h.id < h.fusionado_con_id)
          .map((horario: any) => {
            const pareja = horario.fusionado_con_id
              ? horarios!.find((otro: any) => otro.id === horario.fusionado_con_id)
              : null
            return (
              <FilaHorario
                key={horario.id}
                horario={horario as any}
                equipos={equipos ?? []}
                pabellones={pabellonesOrdenados}
                entrenadores={entrenadores ?? []}
                horarioPareja={pareja ? { nombreCancha: (pareja as any).canchas?.nombre ?? '' } : null}
              />
            )
          })}
      </div>
    </div>
  )
}
