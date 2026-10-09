import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enmascararDni } from '@/lib/dni'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import FichaDeportista, { type DatosFichaDeportista } from './FichaDeportista'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function PaginaFichaDeportista({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId || !UUID.test(id)) notFound()

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const { rows: deportistaRows } = await client.query(
      `select p.id as persona_id, u.id as usuario_id, p.nombre, p.nombre_pila, p.primer_apellido, p.segundo_apellido, p.telefono, dfp.dni, p.email as email_contacto,
              p.direccion, p.fecha_nacimiento, p.fecha_nacimiento_solo_anio, p.mayor_de_14_sin_fecha, p.fecha_baja,
              u.email, u.username, coalesce(u.activo, true) as activo, u.ultimo_login_en
         from personas p
         join persona_roles pr on pr.persona_id = p.id and pr.rol = 'deportista'
         left join usuarios u on u.persona_id = p.id
         left join datos_federativos_persona dfp on dfp.persona_id = p.id
        where p.id = $1`,
      [id]
    )
    const deportista = deportistaRows[0]
    if (!deportista) return null

    const personaId = deportista.persona_id as string

    const { rows: activosRows } = await client.query(
      `select ej.id as equipo_deportista_id, ej.dorsal_camiseta, ej.fecha_alta,
              e.id as equipo_id, e.nombre as equipo_nombre, e.categoria, e.temporada_id,
              t.nombre as temporada_nombre, e.temporada_id = temporada_activa_id() as de_temporada_activa
         from equipo_deportistas ej
         join equipos e on e.id = ej.equipo_id
         join temporadas t on t.id = e.temporada_id
        where ej.persona_id = $1 and ej.fecha_baja is null
        order by ej.fecha_alta desc, ej.created_at desc`,
      [personaId]
    )

    const { rows: historialRows } = await client.query(
      `select ej.id as equipo_deportista_id, ej.dorsal_camiseta, ej.fecha_alta,
              e.nombre as equipo_nombre, e.categoria, t.nombre as temporada_nombre
         from equipo_deportistas ej
         join equipos e on e.id = ej.equipo_id
         join temporadas t on t.id = e.temporada_id
        where ej.persona_id = $1
        order by ej.fecha_alta desc, ej.created_at desc`,
      [personaId]
    )

    const idsEquipoDeportista = Array.from(new Set([...activosRows, ...historialRows].map((r: any) => r.equipo_deportista_id as string)))
    const { rows: posicionesRows } =
      idsEquipoDeportista.length > 0
        ? await client.query<{ equipo_deportista_id: string; posicion: string; es_principal: boolean }>(
            'select equipo_deportista_id, posicion, es_principal from equipo_deportista_posiciones where equipo_deportista_id = any($1::uuid[])',
            [idsEquipoDeportista]
          )
        : { rows: [] as { equipo_deportista_id: string; posicion: string; es_principal: boolean }[] }

    function posicionesDe(equipoDeportistaId: string) {
      return posicionesRows
        .filter((p) => p.equipo_deportista_id === equipoDeportistaId)
        .map((p) => ({ posicion: p.posicion, esPrincipal: p.es_principal }))
    }

    const { rows: tutoresRows } = await client.query<{ nombre: string; telefono: string | null; email: string | null }>(
      `select p2.nombre, p2.telefono, p2.email
         from familiares_deportista fj
         join familia_tutores ft on ft.familia_id = fj.familia_id
         join personas p2 on p2.id = ft.persona_id
        where fj.persona_deportista_id = $1
        order by p2.nombre`,
      [personaId]
    )

    const { rows: hermanosRows } = await client.query<{ persona_id: string; nombre: string }>(
      `select distinct p2.id as persona_id, p2.nombre
         from familiares_deportista fj1
         join familiares_deportista fj2 on fj2.familia_id = fj1.familia_id and fj2.persona_deportista_id <> fj1.persona_deportista_id
         join personas p2 on p2.id = fj2.persona_deportista_id
        where fj1.persona_deportista_id = $1
        order by p2.nombre`,
      [personaId]
    )

    const { rows: invitacionRows } = await client.query<{ creado_en: string }>(
      `select creado_en from tokens_credencial
        where usuario_id = $1 and tipo = 'invitacion'
        order by creado_en desc
        limit 1`,
      [deportista.usuario_id]
    )

    // Feature #638: un solo equipo por temporada — el "equipo actual" es el
    // de la temporada activa, que es la que se gestiona desde la ficha.
    const equipoActual = activosRows.find((r) => r.de_temporada_activa === true)

    const { rows: equiposTemporadaRows } = await client.query<{ id: string; nombre: string; categoria: string | null }>(
      `select e.id, e.nombre, e.categoria
         from equipos e
         join temporadas t on t.id = e.temporada_id
        where e.temporada_id = temporada_activa_id() and not t.cerrada
        order by e.nombre`
    )

    return {
      deportista: {
        id: personaId,
        usuarioId: deportista.usuario_id as string | null,
        nombre: deportista.nombre as string,
        nombrePila: deportista.nombre_pila as string,
        primerApellido: deportista.primer_apellido as string,
        segundoApellido: deportista.segundo_apellido as string | null,
        email: deportista.email as string | null,
        username: deportista.username as string | null,
        telefono: deportista.telefono as string | null,
        // Enmascarado (feature #581): el completo solo al editar.
        dni: enmascararDni(deportista.dni as string | null),
        email_contacto: deportista.email_contacto as string | null,
        direccion: deportista.direccion as string | null,
        fecha_nacimiento: deportista.fecha_nacimiento as string | null,
        fecha_nacimiento_solo_anio: deportista.fecha_nacimiento_solo_anio as boolean,
        mayor_de_14_sin_fecha: deportista.mayor_de_14_sin_fecha as boolean,
        activo: deportista.activo as boolean,
        ultimo_login_en: deportista.ultimo_login_en as string | null,
        fecha_baja: deportista.fecha_baja as string | null,
        tieneEmailRecuperacion: (await personasConEmailDeRecuperacion(client, [personaId])).has(personaId),
      },
      equipoActual: equipoActual
        ? {
            equipoDeportistaId: equipoActual.equipo_deportista_id as string,
            id: equipoActual.equipo_id as string,
            nombre: equipoActual.equipo_nombre as string,
            categoria: equipoActual.categoria as string | null,
            temporadaId: equipoActual.temporada_id as string,
            temporadaNombre: equipoActual.temporada_nombre as string,
            dorsal: equipoActual.dorsal_camiseta as number | null,
            posiciones: posicionesDe(equipoActual.equipo_deportista_id as string),
          }
        : null,
      equiposTemporadaActiva: equiposTemporadaRows,
      equiposActivos: activosRows.map((r: any) => ({
        id: r.equipo_id as string,
        nombre: r.equipo_nombre as string,
        temporadaId: r.temporada_id as string,
      })),
      historial: historialRows.map((r: any) => ({
        id: r.equipo_deportista_id as string,
        equipoNombre: r.equipo_nombre as string,
        categoria: r.categoria as string | null,
        temporadaNombre: r.temporada_nombre as string,
        dorsal: r.dorsal_camiseta as number | null,
      })),
      tutores: tutoresRows,
      hermanos: hermanosRows.map((h) => ({ id: h.persona_id, nombre: h.nombre })),
      invitacionEnviadaEn: invitacionRows[0]?.creado_en ?? null,
    } satisfies DatosFichaDeportista
  }, usuarioId)

  if (!datos) notFound()

  return (
    <FichaDeportista
      datos={datos}
      enlazarEquipos={puede(identidad, 'gestionarDeportivo')}
      gestionarEquipo={puede(identidad, 'gestionarDeportivo')}
      puedeSuprimir={puede(identidad, 'suprimirPersonas')}
    />
  )
}
