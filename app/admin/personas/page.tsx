import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso, puede } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { personasConEmailDeRecuperacion } from '@/lib/auth/recuperacion'
import { personasConSegundoFactor } from '@/lib/auth/segundoFactor'
import {
  obtenerArbitrosListado,
  obtenerDeportistasListado,
  obtenerDeportistasSeleccionables,
  obtenerEntrenadoresListado,
  obtenerFamiliasListado,
  type DeportistaSeleccionable,
} from '@/lib/personas/listadoPersonas'
import { obtenerPersonasVinculables, type PersonaVinculable } from '@/lib/personas/personasVinculables'
import PersonasExplorer, { type Arbitro, type Entrenador, type Deportista, type Familia } from './PersonasExplorer'

export default async function PaginaPersonas() {
  const identidad = await exigirPermiso('gestionarPersonas')
  const usuarioId = await obtenerUsuarioActual()

  const datos = usuarioId
    ? await conTransaccion(async (client) => {
        if (!(await comprobarPermiso(client, 'gestionarPersonas'))) {
          return { entrenadores: [] as Entrenador[], arbitros: [] as Arbitro[], deportistas: [] as Deportista[], familias: [] as Familia[], error: { message: 'No tienes permiso para ver esto' } }
        }

        const entrenadores = await obtenerEntrenadoresListado(client)
        const arbitros = await obtenerArbitrosListado(client)
        const deportistas = await obtenerDeportistasListado(client)

        // Feature #646: la llave envía el enlace si hay algún email de
        // destino (propio, de contacto o de los tutores) y, si no, genera una
        // contraseña temporal. Con la verificación en dos pasos activa, a su
        // lado va la de quitarla (techdebt #1056).
        const personaIds = [...entrenadores.map((e) => e.persona_id), ...arbitros.map((a) => a.persona_id), ...deportistas.map((d) => d.id)]
        const conEmail = await personasConEmailDeRecuperacion(client, personaIds)
        const conSegundoFactor = await personasConSegundoFactor(client, personaIds)
        for (const e of entrenadores) Object.assign(e, { tiene_email_recuperacion: conEmail.has(e.persona_id), tiene_segundo_factor: conSegundoFactor.has(e.persona_id) })
        for (const a of arbitros) Object.assign(a, { tiene_email_recuperacion: conEmail.has(a.persona_id), tiene_segundo_factor: conSegundoFactor.has(a.persona_id) })
        for (const d of deportistas) Object.assign(d, { tiene_email_recuperacion: conEmail.has(d.id), tiene_segundo_factor: conSegundoFactor.has(d.id) })

        const familias = await obtenerFamiliasListado(client)
        const deportistasDisponibles = await obtenerDeportistasSeleccionables(client)
        const personasVinculables = await obtenerPersonasVinculables(client)

        return { entrenadores, arbitros, deportistas, familias, deportistasDisponibles, personasVinculables, error: null as { message: string } | null }
      }, usuarioId)
    : {
        entrenadores: [] as Entrenador[],
        arbitros: [] as Arbitro[],
        deportistas: [] as Deportista[],
        familias: [] as Familia[],
        deportistasDisponibles: [] as DeportistaSeleccionable[],
        personasVinculables: [] as PersonaVinculable[],
        error: null as { message: string } | null,
      }

  return (
    <PersonasExplorer
      entrenadoresIniciales={datos.entrenadores}
      arbitrosIniciales={datos.arbitros}
      deportistasIniciales={datos.deportistas}
      familiasIniciales={datos.familias}
      deportistasDisponibles={datos.deportistasDisponibles ?? []}
      personasVinculables={datos.personasVinculables ?? []}
      puedeAltaAdministracion={puede(identidad, 'gestionarAdministradores')}
      puedeImportarDeportistas={puede(identidad, 'gestionarDeportivo')}
      error={datos.error?.message ?? null}
    />
  )
}
