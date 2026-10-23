import { describe, it, expect, afterAll } from 'vitest'
import { randomUUID } from 'crypto'
import { borrarUsuariosDePrueba, crearPerfilDePrueba, idDeUsuarioDePrueba } from './setup/seedUsuarios'
import { registroDeLimpieza, restosDeLigasDePrueba, borrarLigasDePrueba, LOGO_URL_LIGA_DE_PRUEBA } from './setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from './setup/conTransaccionPropietario'

// Techdebt #727: la limpieza borra en lote. Estos tests cubren lo que el
// borrado en lote no puede perder respecto al de fila a fila.

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

async function contar(sql: string, params: unknown[]): Promise<number> {
  const { rows } = await conTransaccionPropietario((client) => client.query<{ n: number }>(sql, params))
  return Number(rows[0].n)
}

async function crearLigaDePrueba(logoUrl: string | null): Promise<string> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ id: string }>(
      `insert into proveedores_competicion (code, nombre, tipo, adaptador, activo, logo_url)
       values ($1, $2, 'liga', 'liga', true, $3) returning id`,
      [`liga-${randomUUID().slice(0, 8)}`, `Liga de prueba ${randomUUID()}`, logoUrl]
    )
  )
  return limpieza.liga(rows[0].id)
}

// Bugfix #948: un fallo en un paso de limpiar() no deja sin borrar lo que viene después.
describe('registroDeLimpieza: limpiar() resistente a fallos', () => {
  it('borra la liga aunque falle el borrado de equipos, y relanza el error', async () => {
    const registro = registroDeLimpieza()
    const ligaId = registro.liga(await crearLigaDePrueba(LOGO_URL_LIGA_DE_PRUEBA))
    registro.equipo('no-es-un-uuid') // hace fallar el paso de equipos

    await expect(registro.limpiar()).rejects.toThrow()

    expect(await contar('select count(*) as n from proveedores_competicion where id = $1', [ligaId])).toBe(0)
  })
})

describe('restos de ligas de prueba (npm run limpiar:restos-prueba)', () => {
  it('solo reconoce las ligas con el logo ficticio y las borra', async () => {
    const deTest = await crearLigaDePrueba(LOGO_URL_LIGA_DE_PRUEBA)
    const otra = await crearLigaDePrueba(null)

    const ids = (await restosDeLigasDePrueba()).map((r) => r.id)
    expect(ids).toContain(deTest)
    expect(ids).not.toContain(otra)

    await borrarLigasDePrueba([deTest])

    expect(await contar('select count(*) as n from proveedores_competicion where id = $1', [deTest])).toBe(0)
    expect(await contar('select count(*) as n from proveedores_competicion where id = $1', [otra])).toBe(1)
  })
})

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
