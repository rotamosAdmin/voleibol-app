import { describe, it, expect } from 'vitest'
import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { consultarTextoLegalVigente } from '@/lib/textosLegales'
import { consultarAcusePendiente } from '@/lib/acuseTextosLegales'
import { cambiarEmailProteccionDatos } from '@/lib/compliance/emailProteccionDatos'
import { validarEmailProteccionDatos } from '@/lib/compliance/validarEmailProteccionDatos'

// Feature #879: el email de protección de datos se cambia desde Ajustes. Las
// versiones de textos_legales son inmutables (no se pueden borrar ni en los
// tests), así que todo va dentro de una transacción que se deshace.

class Deshacer<T> extends Error {
  constructor(readonly resultado: T) {
    super('deshacer')
  }
}

async function sinConfirmar<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  try {
    await conTransaccionSistema(async (client) => {
      throw new Deshacer(await fn(client))
    })
  } catch (error) {
    if (error instanceof Deshacer) return error.resultado as T
    throw error
  }
  throw new Error('inalcanzable')
}

async function emailActual(client: PoolClient) {
  const { rows } = await client.query<{ email: string | null }>(`select email_proteccion_datos as email from clubes limit 1`)
  return rows[0].email
}

describe('validarEmailProteccionDatos', () => {
  it('normaliza a minúsculas y sin espacios', () => {
    expect(validarEmailProteccionDatos('  Datos@Club.ES ')).toEqual({ ok: true, email: 'datos@club.es' })
  })

  it.each([[''], ['   '], [null], ['sin-arroba'], ['a@']])('rechaza %j', (entrada) => {
    expect(validarEmailProteccionDatos(entrada).ok).toBe(false)
  })
})

describe('cambiarEmailProteccionDatos', () => {
  it('sin cambios no toca nada ni publica versión', async () => {
    const resultado = await sinConfirmar(async (client) => {
      const actual = (await emailActual(client))!
      const antes = await consultarTextoLegalVigente(client, 'privacidad')
      const r = await cambiarEmailProteccionDatos(client, actual)
      return { r, antes, despues: await consultarTextoLegalVigente(client, 'privacidad') }
    })

    expect(resultado.r).toEqual({ cambiado: false, versionPublicada: null })
    expect(resultado.despues!.id).toBe(resultado.antes!.id)
  })

  it('cambia la columna y publica la versión siguiente con el email nuevo en lugar del antiguo', async () => {
    const r = await sinConfirmar(async (client) => {
      const anterior = (await emailActual(client))!
      const antes = (await consultarTextoLegalVigente(client, 'privacidad'))!
      const resultado = await cambiarEmailProteccionDatos(client, 'nuevo-dpd@879.test')
      const despues = (await consultarTextoLegalVigente(client, 'privacidad'))!
      return { anterior, antes, resultado, despues, email: await emailActual(client) }
    })

    expect(r.email).toBe('nuevo-dpd@879.test')
    expect(r.resultado).toEqual({ cambiado: true, versionPublicada: r.antes.version + 1 })
    expect(r.despues.version).toBe(r.antes.version + 1)
    expect(r.despues.contenido).toContain('nuevo-dpd@879.test')
    expect(r.despues.contenido).not.toContain(r.anterior)
    expect(r.despues.contenido).toBe(r.antes.contenido.split(r.anterior).join('nuevo-dpd@879.test'))
    expect(r.despues.hash).not.toBe(r.antes.hash)
  })

  it('si el texto vigente no lleva el email anterior, solo cambia la columna', async () => {
    const r = await sinConfirmar(async (client) => {
      await client.query(`update clubes set email_proteccion_datos = 'otro@879.test'`)
      const resultado = await cambiarEmailProteccionDatos(client, 'nuevo-dpd@879.test')
      return { resultado, email: await emailActual(client) }
    })

    expect(r.resultado).toEqual({ cambiado: true, versionPublicada: null })
    expect(r.email).toBe('nuevo-dpd@879.test')
  })

  it('la versión nueva deja el acuse pendiente para quien ya había acusado la anterior', async () => {
    const pendiente = await sinConfirmar(async (client) => {
      const { rows } = await client.query<{ id: string }>(`select id from usuarios limit 1`)
      const usuarioId = rows[0].id
      const vigente = (await consultarTextoLegalVigente(client, 'privacidad'))!
      await client.query(
        `insert into aceptaciones_textos_legales (usuario_id, texto_legal_id) values ($1, $2) on conflict do nothing`,
        [usuarioId, vigente.id],
      )
      const antes = await consultarAcusePendiente(client, usuarioId)
      await cambiarEmailProteccionDatos(client, 'nuevo-dpd@879.test')
      return { antes: antes?.propio ?? false, despues: (await consultarAcusePendiente(client, usuarioId))?.propio ?? false }
    })

    expect(pendiente).toEqual({ antes: false, despues: true })
  })
})
