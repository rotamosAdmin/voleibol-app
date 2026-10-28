import { describe, it, expect, afterAll } from 'vitest'
import { Pool, type PoolClient } from 'pg'
import { DATABASE_URL_PROPIETARIO } from '../setup/config'

// Techdebt #913: lo que la base garantiza por sí misma (docs/DATABASE.md
// §«Convenciones para tablas nuevas» y §«Pabellón efectivo»). Cada caso
// escribe con la conexión de dueño en una transacción que acaba en
// ROLLBACK: no queda ninguna fila.

const pool = new Pool({ connectionString: DATABASE_URL_PROPIETARIO, max: 1 })
afterAll(() => pool.end())

async function deshaciendo<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    return await fn(client)
  } finally {
    await client.query('ROLLBACK')
    client.release()
  }
}

const uno = async <T = string>(client: PoolClient, sql: string, valores: unknown[] = []): Promise<T> =>
  Object.values((await client.query(sql, valores)).rows[0] ?? { valor: null })[0] as T

describe('updated_at / actualizado_en', () => {
  it('toda tabla de public con la columna tiene el trigger fijar_updated_at con su nombre', async () => {
    const { rows } = await pool.query<{ tabla: string; columna: string; trigger: string | null }>(
      `select c.table_name as tabla, c.column_name as columna,
              (select pg_get_triggerdef(t.oid)
                 from pg_trigger t
                where t.tgrelid = format('public.%I', c.table_name)::regclass
                  and t.tgfoid = 'public.fijar_updated_at'::regproc
                  and not t.tgisinternal) as trigger
         from information_schema.columns c
         join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
        where c.table_schema = 'public' and tb.table_type = 'BASE TABLE'
          and c.column_name in ('updated_at', 'actualizado_en')
        order by 1`
    )
    expect(rows.length).toBeGreaterThanOrEqual(11)
    const malas = rows.filter(
      (r) => !r.trigger || !r.trigger.includes('BEFORE UPDATE') || !r.trigger.includes(`fijar_updated_at('${r.columna}')`)
    )
    expect(malas.map((r) => `${r.tabla}.${r.columna}`)).toEqual([])
  })

  it('un UPDATE que no toca la columna la pone a now(); uno que la escribe conserva su valor', async () => {
    const resultado = await deshaciendo(async (client) => {
      const id = await uno(
        client,
        `insert into patrocinadores (nombre, logo_url, web, orden, updated_at)
         values ('Patrocinador 913', 'x', 'https://913.test', 2147483000, '2000-01-01') returning id`
      )
      await client.query(`update patrocinadores set nombre = 'Patrocinador 913 bis' where id = $1`, [id])
      const trasCambio = await uno<boolean>(client, 'select updated_at = now() from patrocinadores where id = $1', [id])
      await client.query(`update patrocinadores set updated_at = '1999-01-01' where id = $1`, [id])
      const explicito = await uno<string>(client, `select updated_at::date::text from patrocinadores where id = $1`, [id])

      await client.query(
        `insert into configuracion_alertas (codigo, activa) values ('acta_irregular', true)
         on conflict (club_id, codigo) do update set actualizado_en = '2000-01-01'`
      )
      await client.query(`update configuracion_alertas set activa = not activa where codigo = 'acta_irregular'`)
      const actualizadoEn = await uno<boolean>(client, `select bool_and(actualizado_en = now()) from configuracion_alertas where codigo = 'acta_irregular'`)
      return { trasCambio, explicito, actualizadoEn }
    })
    expect(resultado).toEqual({ trasCambio: true, explicito: '1999-01-01', actualizadoEn: true })
  })
})

describe('pabellón efectivo', () => {
  it('es el de la cancha y, sin cancha, el del evento', async () => {
    const resultado = await deshaciendo(async (client) => {
      const pabellonCancha = await uno(client, `insert into pabellones (nombre) values ('Pabellón 913 A ' || gen_random_uuid()) returning id`)
      const pabellonEvento = await uno(client, `insert into pabellones (nombre) values ('Pabellón 913 B ' || gen_random_uuid()) returning id`)
      const cancha = await uno(client, `insert into canchas (pabellon_id, nombre) values ($1, 'Cancha 913') returning id`, [pabellonCancha])
      const efectivo = (canchaId: string | null, pabellonId: string | null) =>
        uno<string | null>(client, 'select pabellon_efectivo($1::uuid, $2::uuid)', [canchaId, pabellonId])
      return {
        conCancha: (await efectivo(cancha, pabellonEvento)) === pabellonCancha,
        sinCancha: (await efectivo(null, pabellonEvento)) === pabellonEvento,
        sinNada: await efectivo(null, null),
      }
    })
    expect(resultado).toEqual({ conCancha: true, sinCancha: true, sinNada: null })
  })
})

describe('vistas', () => {
  // Sin `security_invoker`, una vista corre con los permisos de su dueño y
  // se salta el RLS. Las de la web pública son la excepción a propósito: las
  // lee el rol `web_publica`, sin sesión, y ya filtran lo publicable. Las
  // `*_completas` (techdebt #1041) también: dan las columnas de contacto que
  // `app_voleibol` no puede leer de la tabla y filtran por rol en la propia
  // vista (docs/DATABASE.md §«Row Level Security»).
  it('toda vista de public, salvo las web_publica_* y las de contacto, usa security_invoker', async () => {
    const { rows } = await pool.query<{ vista: string; invoker: boolean }>(
      `select c.relname as vista, coalesce('security_invoker=true' = any(c.reloptions), false) as invoker
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'v' and c.relname not like 'web\\_publica\\_%'
          and c.relname not in ('personas_completas', 'usuarios_completos')
        order by 1`
    )
    expect(rows.map((r) => r.vista)).toEqual(expect.arrayContaining(['partidos_detalle', 'sesiones_detalle']))
    expect(rows.filter((r) => !r.invoker).map((r) => r.vista)).toEqual([])
  })
})

describe('incidencias ↔ operaciones', () => {
  it('borrar la operación de una incidencia borra también la incidencia', async () => {
    const quedan = await deshaciendo(async (client) => {
      const pabellon = await uno(client, `insert into pabellones (nombre) values ('Pabellón 913 ' || gen_random_uuid()) returning id`)
      const incidencia = await uno(
        client,
        `select crear_incidencia('material', 'Incidencia 913', null, p_pabellon_id => $1) as id`,
        [pabellon]
      )
      await client.query('delete from operaciones where id = (select operacion_id from incidencias where id = $1)', [incidencia])
      return uno<number>(client, 'select count(*)::int from incidencias where id = $1', [incidencia])
    })
    expect(quedan).toBe(0)
  })

  // Techdebt #996: operaciones es la única fuente de lo común; incidencias
  // solo guarda lo propio y nada copia de una tabla a la otra.
  // `tipo` coincide en nombre pero no es una copia: en incidencias es el
  // subtipo (red, poste…), en operaciones el discriminador de la bandeja.
  it('incidencias no repite ninguna columna de operaciones (salvo el id y tipo)', async () => {
    const repetidas = await deshaciendo((client) =>
      client
        .query<{ columna: string }>(
          `select i.column_name as columna
             from information_schema.columns i
             join information_schema.columns o
               on o.table_schema = 'public' and o.table_name = 'operaciones' and o.column_name = i.column_name
            where i.table_schema = 'public' and i.table_name = 'incidencias' and i.column_name not in ('id', 'tipo')
            order by 1`
        )
        .then((r) => r.rows.map((f) => f.columna))
    )
    expect(repetidas).toEqual([])
  })

  it('ningún trigger de incidencias escribe en operaciones', async () => {
    const triggers = await deshaciendo((client) =>
      client
        .query<{ trigger: string }>(
          `select t.tgname as trigger
             from pg_trigger t
             join pg_proc p on p.oid = t.tgfoid
            where t.tgrelid = 'public.incidencias'::regclass and not t.tgisinternal
              and p.prosrc ~* 'operaciones'`
        )
        .then((r) => r.rows.map((f) => f.trigger))
    )
    expect(triggers).toEqual([])
  })
})

describe('eventos.tipo', () => {
  it("admite entrenamiento, partido y torneo; ya no 'reunion' ni 'otro'", async () => {
    const rechazados = await deshaciendo(async (client) => {
      const equipo = await uno(client, `insert into equipos (nombre) values ('Equipo 913 ' || gen_random_uuid()) returning id`)
      const salida: Record<string, string | null> = {}
      for (const tipo of ['entrenamiento', 'partido', 'torneo', 'reunion', 'otro']) {
        await client.query('SAVEPOINT caso')
        try {
          await client.query(`insert into eventos (tipo, equipo_id, fecha_hora) values ($1, $2, '2033-03-01T10:00:00Z')`, [tipo, equipo])
          salida[tipo] = null
        } catch (error) {
          salida[tipo] = (error as { constraint?: string }).constraint ?? String(error)
        }
        await client.query('ROLLBACK TO SAVEPOINT caso')
      }
      return salida
    })
    expect(rechazados).toEqual({
      entrenamiento: null,
      partido: null,
      torneo: null,
      reunion: 'eventos_tipo_check',
      otro: 'eventos_tipo_check',
    })
  })
})
