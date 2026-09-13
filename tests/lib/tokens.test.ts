import { randomUUID } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { crearToken, consumirToken, type TipoTokenCredencial } from '@/lib/auth/tokens'
import { hashToken } from '@/lib/auth/tokenHash'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { borrarUsuarioDePrueba, crearPerfilDePrueba as crearPerfilDePruebaBase } from '../setup/seedUsuarios'

function crearPerfilDePrueba(prefijo: string): Promise<string> {
  return crearPerfilDePruebaBase(`${prefijo}-${randomUUID()}@test.local`)
}

describe.each<TipoTokenCredencial>(['recuperacion', 'invitacion'])('crearToken / consumirToken (%s)', (tipo) => {
  it('crea un token, lo consume una vez y rechaza el segundo intento', async () => {
    const perfilId = await crearPerfilDePrueba(`token-${tipo}`)

    const token = await crearToken(perfilId, tipo)

    expect(await consumirToken(token, tipo)).toBe(perfilId)
    expect(await consumirToken(token, tipo)).toBeNull()

    await borrarUsuarioDePrueba(perfilId)
  })

  it('un token del otro tipo no se consume', async () => {
    const perfilId = await crearPerfilDePrueba(`token-otro-tipo-${tipo}`)
    const otroTipo: TipoTokenCredencial = tipo === 'recuperacion' ? 'invitacion' : 'recuperacion'

    const token = await crearToken(perfilId, tipo)

    expect(await consumirToken(token, otroTipo)).toBeNull()
    expect(await consumirToken(token, tipo)).toBe(perfilId)

    await borrarUsuarioDePrueba(perfilId)
  })
})

describe('consumirToken', () => {
  it('un token expirado no se consume', async () => {
    const perfilId = await crearPerfilDePrueba('token-expirado')
    const tokenPlano = randomUUID()

    await conTransaccion(async (client) => {
      await client.query(
        `insert into tokens_credencial (usuario_id, tipo, token_hash, expira_en)
         values ($1, 'recuperacion', $2, now() - interval '1 hour')`,
        [perfilId, hashToken(tokenPlano)]
      )
    })

    expect(await consumirToken(tokenPlano, 'recuperacion')).toBeNull()

    await borrarUsuarioDePrueba(perfilId)
  })

  it('un token que no existe no se consume', async () => {
    expect(await consumirToken(randomUUID(), 'recuperacion')).toBeNull()
  })
})
