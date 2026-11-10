import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { enmascararDni } from '@/lib/dni'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { personasConSegundoFactor } from '@/lib/auth/segundoFactor'
import { obtenerPosicionesDeAltas } from '@/lib/db/equipoDeportistas'
import {
  fechaUltimaInvitacion,
  obtenerAltasActivasDeportista,
  obtenerDeportistaFicha,
  obtenerEquiposTemporadaActivaAbierta,
  obtenerFamiliasTutoradas,
  obtenerHermanosDeportista,
  obtenerHistorialEquiposDeportista,
  obtenerTutoresDeDeportista,
} from '@/lib/personas/fichasPersonas'
import FichaDeportista, { type DatosFichaDeportista } from './FichaDeportista'
import { esUuid } from '@/lib/validacion'

export default async function PaginaFichaDeportista({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId || !esUuid(id)) notFound()

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const deportista = await obtenerDeportistaFicha(client, id)
    if (!deportista) return null

    const personaId = deportista.persona_id

    const activosRows = await obtenerAltasActivasDeportista(client, personaId)
    const historialRows = await obtenerHistorialEquiposDeportista(client, personaId)

    const idsEquipoDeportista = Array.from(new Set([...activosRows, ...historialRows].map((r) => r.equipo_deportista_id)))
    const posicionesRows = await obtenerPosicionesDeAltas(client, idsEquipoDeportista)

    function posicionesDe(equipoDeportistaId: string) {
      return posicionesRows
        .filter((p) => p.equipo_deportista_id === equipoDeportistaId)
        .map((p) => ({ posicion: p.posicion, esPrincipal: p.es_principal }))
    }

    const tutoresRows = await obtenerTutoresDeDeportista(client, personaId)
    const hermanosRows = await obtenerHermanosDeportista(client, personaId)
    const familiasTutoradas = await obtenerFamiliasTutoradas(client, personaId)
    const invitacionEnviadaEn = await fechaUltimaInvitacion(client, deportista.usuario_id)

    // Feature #638: un solo equipo por temporada — el "equipo actual" es el
    // de la temporada activa, que es la que se gestiona desde la ficha.
    const equipoActual = activosRows.find((r) => r.de_temporada_activa === true)

    const equiposTemporadaRows = await obtenerEquiposTemporadaActivaAbierta(client)

    return {
      deportista: {
        id: personaId,
        usuarioId: deportista.usuario_id,
        nombre: deportista.nombre,
        nombrePila: deportista.nombre_pila,
        primerApellido: deportista.primer_apellido,
        segundoApellido: deportista.segundo_apellido,
        email: deportista.email,
        username: deportista.username,
        telefono: deportista.telefono,
        // Enmascarado (feature #581): el completo solo al editar.
        dni: enmascararDni(deportista.dni),
        email_contacto: deportista.email_contacto,
        direccion: deportista.direccion,
        fecha_nacimiento: deportista.fecha_nacimiento,
        fecha_nacimiento_solo_anio: deportista.fecha_nacimiento_solo_anio,
        mayor_de_14_sin_fecha: deportista.mayor_de_14_sin_fecha,
        activo: deportista.activo,
        ultimo_login_en: deportista.ultimo_login_en,
        fecha_baja: deportista.fecha_baja,
        tieneEmailRecuperacion: (await personasConEmailDeRecuperacion(client, [personaId])).has(personaId),
        tieneSegundoFactor: (await personasConSegundoFactor(client, [personaId])).has(personaId),
      },
      equipoActual: equipoActual
        ? {
            equipoDeportistaId: equipoActual.equipo_deportista_id,
            id: equipoActual.equipo_id,
            nombre: equipoActual.equipo_nombre,
            categoria: equipoActual.categoria,
            temporadaId: equipoActual.temporada_id,
            temporadaNombre: equipoActual.temporada_nombre,
            dorsal: equipoActual.dorsal_camiseta,
            posiciones: posicionesDe(equipoActual.equipo_deportista_id),
          }
        : null,
      equiposTemporadaActiva: equiposTemporadaRows,
      equiposActivos: activosRows.map((r) => ({
        id: r.equipo_id,
        nombre: r.equipo_nombre,
        temporadaId: r.temporada_id,
      })),
      historial: historialRows.map((r) => ({
        id: r.equipo_deportista_id,
        equipoNombre: r.equipo_nombre,
        categoria: r.categoria,
        temporadaNombre: r.temporada_nombre,
        dorsal: r.dorsal_camiseta,
      })),
      tutores: tutoresRows,
      hermanos: hermanosRows.map((h) => ({ id: h.persona_id, nombre: h.nombre })),
      familiasTutoradas,
      invitacionEnviadaEn,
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
