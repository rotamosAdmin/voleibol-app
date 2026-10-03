import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { crearToken, consumirToken, type TipoTokenCredencial } from '@/lib/auth/tokens'
import { hashToken } from '@/lib/auth/tokenHash'
import { crearPerfilDePrueba as crearPerfilDePruebaBase } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

function crearPerfilDePrueba(prefijo: string): Promise<string> {
  return crearPerfilDePruebaBase(`${prefijo}-${randomUUID()}@test.local`).then((id) => limpieza.usuario(id))
}

describe.each<TipoTokenCredencial>(['recuperacion', 'invitacion'])('crearToken / consumirToken (%s)', (tipo) => {
  it('crea un token, lo consume una vez y rechaza el segundo intento', async () => {
    const perfilId = await crearPerfilDePrueba(`token-${tipo}`)

    const token = await crearToken(perfilId, tipo)

    expect(await consumirToken(token, tipo)).toBe(perfilId)
    expect(await consumirToken(token, tipo)).toBeNull()
  })

  it('un token del otro tipo no se consume', async () => {
    const perfilId = await crearPerfilDePrueba(`token-otro-tipo-${tipo}`)
    const otroTipo: TipoTokenCredencial = tipo === 'recuperacion' ? 'invitacion' : 'recuperacion'

    const token = await crearToken(perfilId, tipo)

    expect(await consumirToken(token, otroTipo)).toBeNull()
    expect(await consumirToken(token, tipo)).toBe(perfilId)
  })
})

describe('consumirToken', () => {
  it('un token expirado no se consume', async () => {
    const perfilId = await crearPerfilDePrueba('token-expirado')
    const tokenPlano = randomUUID()

    await conTransaccionPropietario(async (client) => {
      await client.query(
        `insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en)
         values ($1, 'recuperacion', $2, now() - interval '1 hour')`,
        [perfilId, hashToken(tokenPlano)]
      )
    })

    expect(await consumirToken(tokenPlano, 'recuperacion')).toBeNull()
  })

  it('un token que no existe no se consume', async () => {
    expect(await consumirToken(randomUUID(), 'recuperacion')).toBeNull()
  })
})
