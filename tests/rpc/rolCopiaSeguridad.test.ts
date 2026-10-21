import { describe, it, expect } from 'vitest'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Techdebt #903: el workflow de copia de seguridad hace `pg_dump` de `public`
// con el rol `copia_seguridad` (migración 1793400000000_903-rol-copia-seguridad).
// Una tabla que no pueda leer haría fallar la copia de cada noche, y una que
// pueda escribir rompería la promesa de solo lectura. Se comprueba sobre el
// catálogo, sin conectar con el rol: en Supabase `postgres` no puede hacer
// `SET ROLE` a un rol del que no es miembro.

const ROL = 'copia_seguridad'

describe('rol de solo lectura copia_seguridad (techdebt #903)', () => {
  it('salta RLS y no tiene más atributos que ese', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query(
        `select rolbypassrls, rolsuper, rolcreaterole, rolcreatedb, rolinherit
           from pg_roles where rolname = $1`,
        [ROL]
      )
    )
    expect(rows).toEqual([
      { rolbypassrls: true, rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolinherit: false },
    ])
  })

  it('lee todas las tablas, vistas y secuencias de public y no escribe en ninguna', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ objeto: string; lee: boolean; escribe: boolean }>(
        `select c.relname as objeto,
                has_table_privilege($1, c.oid, 'SELECT') as lee,
                has_table_privilege($1, c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE') as escribe
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S')`,
        [ROL]
      )
    )
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.filter((r) => !r.lee).map((r) => r.objeto)).toEqual([])
    expect(rows.filter((r) => r.escribe).map((r) => r.objeto)).toEqual([])
  })

  it('las tablas que creen las migraciones futuras también son legibles', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ objtype: string }>(
        `select d.defaclobjtype as objtype
           from pg_default_acl d
           join pg_namespace n on n.oid = d.defaclnamespace
          where n.nspname = 'public'
            and d.defaclrole = 'postgres'::regrole
            and exists (
              select 1 from aclexplode(d.defaclacl) a
               where a.grantee = $1::regrole and a.privilege_type = 'SELECT'
            )
          order by 1`,
        [ROL]
      )
    )
    expect(rows.map((r) => r.objtype)).toEqual(['S', 'r'])
  })
})
