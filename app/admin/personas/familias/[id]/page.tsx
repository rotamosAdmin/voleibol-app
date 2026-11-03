import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { nombreAgregadoFamilia } from '@/lib/familia/nombreFamilia'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { personasConSegundoFactor } from '@/lib/auth/segundoFactor'
import { obtenerEquiposDelClub, obtenerFamilia, obtenerHijosDeFamilia, obtenerTutoresDeFamilia } from '@/lib/personas/fichasPersonas'
import { obtenerPersonasVinculables } from '@/lib/personas/personasVinculables'
import FichaFamilia, { type DatosFichaFamilia } from './FichaFamilia'

export default async function PaginaFichaFamilia({ params }: { params: Promise<{ id: string }> }) {
  const identidad = await exigirPermiso('gestionarPersonas')
  const { id } = await params
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const datos = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarPersonas'))) return null

    const familia = await obtenerFamilia(client, id)
    if (!familia) return null

    const tutoresRows = await obtenerTutoresDeFamilia(client, id)
    const hijosRows = await obtenerHijosDeFamilia(client, id)
    // Para vincular como segundo/sucesivo tutor a quien ya tiene usuario.
    const personasVinculables = await obtenerPersonasVinculables(client, id)
    // Equipos del club, para fichar como deportista a un tutor que todavía no
    // tiene ese rol (issue #304) — mismo insert en equipo_deportistas que
    // `añadirDeportistaAEquipo` de la ficha de equipo.
    const equiposRows = await obtenerEquiposDelClub(client)

    // Feature #646: la llave de cada tutor envía el enlace o genera una
    // contraseña temporal; con la verificación en dos pasos, también se
    // puede quitar (techdebt #1056).
    const conEmail = await personasConEmailDeRecuperacion(client, tutoresRows.map((t) => t.persona_id))
    const conSegundoFactor = await personasConSegundoFactor(client, tutoresRows.map((t) => t.persona_id))

    return {
      familia: {
        id: familia.id,
        nombre: nombreAgregadoFamilia(tutoresRows.map((t) => t.primer_apellido)),
        activo: familia.activo,
        observaciones: familia.observaciones,
      },
      tutores: tutoresRows.map((t) => ({
        personaId: t.persona_id,
        usuarioId: t.usuario_id,
        nombre: t.nombre,
        telefono: t.telefono,
        email: t.email,
        username: t.username,
        esContactoPrincipal: t.es_contacto_principal,
        activo: t.activo,
        ultimoLoginEn: t.ultimo_login_en,
        esDeportista: t.es_deportista,
        fechaBaja: t.fecha_baja,
        tieneEmailRecuperacion: conEmail.has(t.persona_id),
        tieneSegundoFactor: conSegundoFactor.has(t.persona_id),
      })),
      hijos: hijosRows.map((h) => ({ id: h.persona_id, nombre: h.nombre })),
      personasVinculables,
      equiposDisponibles: equiposRows.map((e) => ({ id: e.id, nombre: e.nombre, temporadaNombre: e.temporada_nombre })),
    } satisfies DatosFichaFamilia
  }, usuarioId)

  if (!datos) notFound()

  return <FichaFamilia datos={datos} puedeSuprimir={puede(identidad, 'suprimirPersonas')} />
}
