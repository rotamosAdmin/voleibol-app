import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import type { PoolClient } from 'pg'
import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { consultarTextoLegalVigente, extraerPrimeraCapa, obtenerTextoLegalVigente } from '@/lib/textosLegales'

// Feature #577 (épica #572): textos legales versionados contra la BD local
// real (migración 577-textos-legales). Las filas son inmutables — ni
// siquiera los tests pueden borrarlas —, así que todo lo que inserta un test
// va dentro de una transacción que se deshace al final (`sinConfirmar`).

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

async function insertarVersion(client: PoolClient, version: number, vigenteDesde: string) {
  await client.query(
    `insert into textos_legales (tipo, version, contenido, vigente_desde) values ('privacidad', $1, $2, $3::timestamptz)`,
    [version, `Texto de prueba v${version}`, vigenteDesde],
  )
}

// Techdebt #784: en la base local, la versión 4 sembrada por la migración
// 903-politica-privacidad-v4; en la de CI (nueva, migraciones sin datos del
// club piloto), la versión 1 que publica tests/setup/clubPiloto.ts con la
// misma plantilla. El contenido es el mismo en las dos.
describe('textos_legales — versión vigente del club piloto', () => {
  it('el club piloto tiene publicada la política, rellena con sus datos y sin marcadores', async () => {
    const texto = await obtenerTextoLegalVigente('privacidad')

    expect(texto).not.toBeNull()
    // Texto de la versión 4 (techdebt #903): el de la 3 (#733, nombre de la
    // aplicación en el §1; #675, cambio de email en el §3) más las copias de
    // seguridad en el §5, §6 y §9.
    expect(texto!.contenido).toContain('confirmación de un cambio de email de la cuenta')
    expect(texto!.contenido).toContain('La aplicación, **Rotamos**, la desarrolla y mantiene')
    expect(texto!.contenido).toContain('copias de seguridad, cifradas (Backblaze, en los Países Bajos, UE)')
    expect(texto!.contenido).toContain('Las copias de seguridad se borran solas a los 30 días')
    expect(texto!.contenido).toMatch(/^## Información básica sobre protección de datos/)
    expect(texto!.contenido).toContain('CIF G80696065')
    expect(texto!.contenido).toContain('Calle las Águedas, 295, 28400 Collado Villalba, Madrid')
    expect(texto!.contenido).not.toContain('{{')
    // Texto ISO, no Date (lib/db/pool.ts): la página lo formatea con new Date().
    expect(typeof texto!.vigenteDesde).toBe('string')
    expect(Number.isNaN(new Date(texto!.vigenteDesde).getTime())).toBe(false)
  })

  it('sin DPD, omite la línea del delegado de protección de datos', async () => {
    const texto = await obtenerTextoLegalVigente('privacidad')

    expect(texto!.contenido).not.toContain('Delegado de protección de datos')
  })

  it('sin retornos de carro: con saltos LF, como Producción', async () => {
    // Techdebt #664: una copia de trabajo de Windows con CRLF sembraba `\r\n`
    // (docs/CI.md, "Saltos de línea en las migraciones"). Desde la #784
    // también vale para la que publica la base de los tests desde la
    // plantilla .md.
    const texto = await obtenerTextoLegalVigente('privacidad')

    expect(texto!.contenido).not.toContain('\r')
  })

  it('el hash es el sha256 del contenido', async () => {
    const texto = await obtenerTextoLegalVigente('privacidad')

    expect(texto!.hash).toBe(createHash('sha256').update(texto!.contenido, 'utf8').digest('hex'))
  })
})

describe('textos_legales — inmutabilidad', () => {
  it('rechaza modificar una versión', async () => {
    await expect(
      sinConfirmar((client) => client.query(`update textos_legales set contenido = 'otro' where version = 1`)),
    ).rejects.toThrow(/inmutable/)
  })

  it('rechaza borrar una versión', async () => {
    await expect(sinConfirmar((client) => client.query(`delete from textos_legales where version = 1`))).rejects.toThrow(
      /inmutable/,
    )
  })

  it('el hash lo fija la BD, no quien inserta', async () => {
    const hash = await sinConfirmar(async (client) => {
      const { rows } = await client.query<{ hash: string }>(
        `insert into textos_legales (tipo, version, contenido, hash) values ('privacidad', 900, 'abc', 'falso') returning hash`,
      )
      return rows[0].hash
    })

    expect(hash).toBe(createHash('sha256').update('abc', 'utf8').digest('hex'))
  })

  it('no admite dos veces el mismo número de versión', async () => {
    await expect(
      sinConfirmar((client) => insertarVersion(client, 1, '2026-01-01T00:00:00+01:00')),
    ).rejects.toThrow(/textos_legales_club_tipo_version_key/)
  })
})

describe('consultarTextoLegalVigente', () => {
  it('una versión nueva ya vigente sustituye a la anterior', async () => {
    const vigente = await sinConfirmar(async (client) => {
      await insertarVersion(client, 901, new Date(Date.now() - 1000).toISOString())
      return consultarTextoLegalVigente(client, 'privacidad')
    })

    expect(vigente?.version).toBe(901)
  })

  it('una versión con vigencia futura todavía no cuenta', async () => {
    const { antes, despues } = await sinConfirmar(async (client) => {
      const antes = await consultarTextoLegalVigente(client, 'privacidad')
      await insertarVersion(client, 902, '2999-01-01T00:00:00+01:00')
      return { antes, despues: await consultarTextoLegalVigente(client, 'privacidad') }
    })

    expect(antes).not.toBeNull()
    expect(despues?.version).toBe(antes!.version)
  })
})

describe('extraerPrimeraCapa', () => {
  const contenido = [
    '## Información básica sobre protección de datos',
    '',
    '| | |',
    '|---|---|',
    '| **Responsable** | Club X (`Club X`), CIF G1. |',
    '| **Derechos** | Escribiendo a `a@b.es`. |',
    '| **Más información** | En esta página. |',
    '',
    '---',
    '',
    '## 1. ¿Quién es el responsable del tratamiento?',
    '',
    '| Finalidad | Legitimación |',
    '|---|---|',
    '| Otra tabla | No entra |',
  ].join('\n')

  it('devuelve las filas de la tabla "Información básica" sin Markdown en línea', () => {
    expect(extraerPrimeraCapa(contenido)).toEqual([
      { etiqueta: 'Responsable', valor: 'Club X (Club X), CIF G1.' },
      { etiqueta: 'Derechos', valor: 'Escribiendo a a@b.es.' },
    ])
  })

  it('sin la sección, devuelve una lista vacía', () => {
    expect(extraerPrimeraCapa('## Otra cosa\n\n| a | b |')).toEqual([])
  })

  it('con el texto real sembrado, saca responsable, finalidad, legitimación, destinatarios y derechos', async () => {
    const texto = await obtenerTextoLegalVigente('privacidad')

    expect(extraerPrimeraCapa(texto!.contenido).map((fila) => fila.etiqueta)).toEqual([
      'Responsable',
      'Finalidad',
      'Legitimación',
      'Destinatarios',
      'Derechos',
    ])
  })
})
