import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { crearPerfilDePrueba } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'
import { comoUsuarioSinConfirmar } from '../setup/rlsDePrueba'

// Feature #774: `visitas_web_publica` solo la toca el camino de sistema (la
// ruta pública que suma y Ajustes › KPI, que lee tras comprobar el permiso).
// Un admin con sesión no la lee ni la escribe. La fila de prueba va en un
// día lejano para no tocar los recuentos reales.

const limpieza = registroDeLimpieza()
const DIA = '2001-02-03'
let admin: string

beforeAll(async () => {
  admin = limpieza.usuario(await crearPerfilDePrueba(`rls-774-admin-${randomUUID()}@test.local`, { rol: 'admin' }))
  await conTransaccionPropietario((client) =>
    client.query("insert into visitas_web_publica (pagina, dia, total) values ('partidos', $1, 1) on conflict do nothing", [DIA])
  )
})

afterAll(async () => {
  await conTransaccionPropietario((client) => client.query('delete from visitas_web_publica where dia = $1', [DIA]))
  await limpieza.limpiar()
})

describe('RLS real: visitas_web_publica', () => {
  it('su única política para app_voleibol es la del camino de sistema, envuelta en (select …)', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ politica: string; cmd: string; qual: string; with_check: string }>(
        `select policyname as politica, cmd, qual, with_check from pg_policies
          where schemaname = 'public' and tablename = 'visitas_web_publica' and 'app_voleibol' = any(roles)`
      )
    )
    expect(rows.map((r) => [r.politica, r.cmd])).toEqual([['Solo el camino de sistema', 'ALL']])
    expect(rows[0].qual).toMatch(/^\(\s*SELECT (public\.)?app_es_sistema\(\)/)
    expect(rows[0].with_check).toMatch(/^\(\s*SELECT (public\.)?app_es_sistema\(\)/)
  })

  it('un admin con sesión no ve la fila; el camino de sistema sí', async () => {
    const consulta = 'select count(*)::int as total from visitas_web_publica where dia = $1'
    const comoAdmin = await comoUsuarioSinConfirmar(admin, (client) => client.query<{ total: number }>(consulta, [DIA]))
    const comoSistema = await conTransaccionSistema((client) => client.query<{ total: number }>(consulta, [DIA]))
    expect(comoAdmin.rows[0].total).toBe(0)
    expect(comoSistema.rows[0].total).toBe(1)
  })

  it('un admin con sesión no puede sumar, modificar ni borrar', async () => {
    await expect(
      comoUsuarioSinConfirmar(admin, (client) =>
        client.query("insert into visitas_web_publica (pagina, dia, total) values ('clasificacion', $1, 1)", [DIA])
      )
    ).rejects.toThrow(/row-level security/)

    const cambios = await comoUsuarioSinConfirmar(admin, async (client) => ({
      modificadas: (await client.query('update visitas_web_publica set total = total + 1 where dia = $1', [DIA])).rowCount,
      borradas: (await client.query('delete from visitas_web_publica where dia = $1', [DIA])).rowCount,
    }))
    expect(cambios).toEqual({ modificadas: 0, borradas: 0 })
  })
})
