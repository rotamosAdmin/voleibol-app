import { Client } from 'pg'
import { crearUsuariosDePrueba } from './seedUsuarios'
import { prepararClubPiloto } from './clubPiloto'
import { DATABASE_URL_PROPIETARIO } from './config'

/** Conexión de dueño de un solo uso: el pool de conTransaccionPropietario dejaría conexiones vivas al acabar la pasada. */
async function consultarPropietario<T extends Record<string, unknown>>(sql: string, parametros: unknown[] = []): Promise<T[]> {
  const client = new Client({ connectionString: DATABASE_URL_PROPIETARIO })
  await client.connect()
  try {
    return (await client.query<T>(sql, parametros)).rows
  } finally {
    await client.end()
  }
}

export default async function globalSetup() {
  // Antes que los usuarios: crearUsuariosDePrueba() registra su acuse de la
  // política vigente, que en una base nueva publica prepararClubPiloto().
  await prepararClubPiloto()
  await crearUsuariosDePrueba()
  const [{ inicio }] = await consultarPropietario<{ inicio: string }>('select now()::text as inicio')

  // Feature #637: `clienteComo()`/`peticionComo()`/`accionComo()` y las
  // llamadas directas a `crearSesion()` abren una sesión real por cada
  // petición simulada (~500 por pasada), y las de los usuarios base de
  // USUARIOS_PRUEBA no caen nunca (esos usuarios no se borran). Se borran
  // al terminar la pasada, acotadas a usuarios @test.local para no cerrar
  // la sesión de nadie que esté usando la app en local a la vez.
  return async () => {
    await consultarPropietario(
      `delete from sesiones_autenticacion
        where creado_en >= $1
          and usuario_id in (select id from usuarios where email like '%@test.local')`,
      [inicio]
    )
  }
}
