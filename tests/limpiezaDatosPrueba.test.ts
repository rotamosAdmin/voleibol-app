import { describe, it, expect, afterAll } from 'vitest'
import { randomUUID } from 'crypto'
import { borrarUsuariosDePrueba, crearPerfilDePrueba, idDeUsuarioDePrueba } from './setup/seedUsuarios'
import { registroDeLimpieza } from './setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from './setup/conTransaccionPropietario'

// Techdebt #727: la limpieza borra en lote. Estos tests cubren lo que el
// borrado en lote no puede perder respecto al de fila a fila.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function contar(sql: string, params: unknown[]): Promise<number> {
  const { rows } = await conTransaccionPropietario((client) => client.query<{ n: number }>(sql, params))
  return Number(rows[0].n)
}

describe('registroDeLimpieza / borrarUsuariosDePrueba (en lote)', () => {
  it('limpiar() borra varios usuarios, sus personas y su auditoría en una pasada', async () => {
    const registro = registroDeLimpieza()
    const ids: string[] = []
    for (let i = 0; i < 3; i++) {
      ids.push(limpieza.usuario(registro.usuario(await crearPerfilDePrueba(`limpieza-727-${randomUUID()}@test.local`))))
    }
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ persona_id: string }>('select persona_id from usuarios where id = any($1::uuid[])', [ids])
    )
    const personaIds = rows.map((r) => r.persona_id)
    expect(personaIds).toHaveLength(3)

    await registro.limpiar()

    expect(await contar('select count(*) as n from usuarios where id = any($1::uuid[])', [ids])).toBe(0)
    expect(await contar('select count(*) as n from personas where id = any($1::uuid[])', [personaIds])).toBe(0)
    expect(
      await contar('select count(*) as n from auditoria_datos_personales where persona_id = any($1::uuid[])', [personaIds])
    ).toBe(0)
  })

  it('nunca borra a un usuario base de USUARIOS_PRUEBA, aunque vaya en el mismo lote', async () => {
    const idAdmin = await idDeUsuarioDePrueba('admin')
    const idPrueba = limpieza.usuario(await crearPerfilDePrueba(`limpieza-727-${randomUUID()}@test.local`))

    await borrarUsuariosDePrueba([idAdmin, idPrueba])

    expect(await contar('select count(*) as n from usuarios where id = $1', [idAdmin])).toBe(1)
    expect(await contar('select count(*) as n from usuarios where id = $1', [idPrueba])).toBe(0)
  })
})
