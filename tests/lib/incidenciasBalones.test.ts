import { describe, it, expect, vi } from 'vitest'
import type { PoolClient } from 'pg'

vi.mock('@/lib/notificarIncidencia', () => ({ notificarIncidencia: vi.fn().mockResolvedValue(undefined) }))

import { notificarIncidencia } from '@/lib/notificarIncidencia'
import {
  avisarIncidenciasBalones,
  descripcionIncidenciaBalones,
  faltantesAlIniciar,
  sincronizarBalonesAlCerrar,
  sincronizarBalonesPartido,
  sincronizarBalonesSesion,
  textoBalones,
} from '@/lib/pabellones/incidenciasBalones'

// Feature #267: la lógica pura y qué se le pide a `sincronizar_incidencia_balones()`.
// La función SQL en sí se prueba con la migración aplicada (no hace falta aquí).

function clienteCon(...respuestas: Array<Array<Record<string, unknown>>>) {
  const query = vi.fn()
  for (const rows of respuestas) query.mockResolvedValueOnce({ rows })
  return { client: { query } as unknown as PoolClient, query }
}

const FILA_SESION = {
  tipo_balon: 'v4000',
  balones_recibidos: 8,
  balones_recibidos_confirmado: true,
  balones_perdidos: 0,
  cancha_id: 'cancha-1',
  pabellon_id: 'pab-1',
  equipo: 'Cadete A',
  cancha: 'Cancha 1',
  pabellon: 'Municipal',
  debidos: 10,
}

describe('faltantesAlIniciar', () => {
  it('es lo debido menos lo contado, nunca negativo', () => {
    expect(faltantesAlIniciar(10, 8)).toBe(2)
    expect(faltantesAlIniciar(10, 10)).toBe(0)
    expect(faltantesAlIniciar(10, 12)).toBe(0)
  })
})

describe('textos', () => {
  it('concuerda singular y plural con la etiqueta del tipo', () => {
    expect(textoBalones(1, 'v4000')).toBe('1 balón V4000')
    expect(textoBalones(3, 'v5000')).toBe('3 balones V5000')
  })

  it('describe el momento en que se detectó', () => {
    const base = { faltantes: 2, tipoBalon: 'v4000', contexto: 'Cadete A · Municipal Cancha 1' }
    expect(descripcionIncidenciaBalones({ ...base, origen: 'inicio' })).toBe(
      'Faltan 2 balones V4000 al iniciar el entrenamiento: Cadete A · Municipal Cancha 1.'
    )
    expect(descripcionIncidenciaBalones({ ...base, faltantes: 1, origen: 'fin' })).toContain('Falta 1 balón V4000 al finalizar')
    expect(descripcionIncidenciaBalones({ ...base, origen: 'partido' })).toContain('al cerrar el material del partido')
  })
})

describe('sincronizarBalonesSesion', () => {
  it('al iniciar, pide la incidencia por lo que falta frente a lo debido', async () => {
    const { client, query } = clienteCon([{ id: 's1', ...FILA_SESION }], [{ id: 'inc-1' }])
    const id = await sincronizarBalonesSesion(client, { sesionId: 's1', origen: 'inicio' })
    expect(id).toBe('inc-1')
    const [, params] = query.mock.calls[1]
    expect(params.slice(0, 7)).toEqual(['s1', null, 'inicio', 'cancha-1', 'pab-1', 'v4000', 2])
    expect(params[7]).toContain('Faltan 2 balones V4000 al iniciar el entrenamiento')
  })

  it('al iniciar con todos los balones, pide retirar la incidencia (0 faltantes, sin descripción)', async () => {
    const { client, query } = clienteCon([{ id: 's1', ...FILA_SESION, balones_recibidos: 10 }], [{ id: null }])
    expect(await sincronizarBalonesSesion(client, { sesionId: 's1', origen: 'inicio' })).toBeNull()
    const [, params] = query.mock.calls[1]
    expect(params[6]).toBe(0)
    expect(params[7]).toBeNull()
  })

  it('al iniciar sin contador todavía, no hace nada', async () => {
    const { client, query } = clienteCon([{ id: 's1', ...FILA_SESION, balones_recibidos: null }])
    expect(await sincronizarBalonesSesion(client, { sesionId: 's1', origen: 'inicio' })).toBeNull()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('al iniciar sin recuento del entrenador (solo el ajuste automático), no hace nada', async () => {
    const { client, query } = clienteCon([{ id: 's1', ...FILA_SESION, balones_recibidos_confirmado: false }])
    expect(await sincronizarBalonesSesion(client, { sesionId: 's1', origen: 'inicio' })).toBeNull()
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('al finalizar, los faltantes son los perdidos', async () => {
    const { client, query } = clienteCon([{ id: 's1', ...FILA_SESION, balones_perdidos: 3 }], [{ id: 'inc-2' }])
    expect(await sincronizarBalonesSesion(client, { sesionId: 's1', origen: 'fin' })).toBe('inc-2')
    expect(query.mock.calls[1][1].slice(0, 7)).toEqual(['s1', null, 'fin', 'cancha-1', 'pab-1', 'v4000', 3])
  })

  it('en un entrenamiento fusionado suma las dos pistas y cuelga de la principal', async () => {
    const { client, query } = clienteCon(
      [
        { id: 's1', ...FILA_SESION, balones_perdidos: 1 },
        { id: 's2', ...FILA_SESION, cancha_id: 'cancha-2', balones_perdidos: 2 },
      ],
      [{ id: 'inc-3' }]
    )
    await sincronizarBalonesSesion(client, { sesionId: 's1', parejaId: 's2', origen: 'fin' })
    expect(query.mock.calls[0][1]).toEqual([['s1', 's2']])
    expect(query.mock.calls[1][1].slice(0, 7)).toEqual(['s1', null, 'fin', 'cancha-1', 'pab-1', 'v4000', 3])
  })

  it('sin cancha asignada no hay inventario que mantener', async () => {
    const { client, query } = clienteCon([{ id: 's1', ...FILA_SESION, cancha_id: null }])
    expect(await sincronizarBalonesSesion(client, { sesionId: 's1', origen: 'fin' })).toBeNull()
    expect(query).toHaveBeenCalledTimes(1)
  })
})

describe('sincronizarBalonesAlCerrar', () => {
  // Bugfix #887: la incidencia de inicio se sincroniza al cerrar, con el recuento final.
  it('sincroniza lo que faltaba al iniciar y lo perdido, y devuelve las dos creadas', async () => {
    const fila = { id: 's1', ...FILA_SESION, balones_recibidos: 7, balones_perdidos: 2 }
    const { client, query } = clienteCon([fila], [{ id: 'inc-inicio' }], [fila], [{ id: 'inc-fin' }])
    expect(await sincronizarBalonesAlCerrar(client, { sesionId: 's1', parejaId: null })).toEqual(['inc-inicio', 'inc-fin'])
    expect(query.mock.calls[1][1].slice(0, 7)).toEqual(['s1', null, 'inicio', 'cancha-1', 'pab-1', 'v4000', 3])
    expect(query.mock.calls[3][1].slice(0, 7)).toEqual(['s1', null, 'fin', 'cancha-1', 'pab-1', 'v4000', 2])
  })
})

describe('sincronizarBalonesPartido', () => {
  it('los balones no devueltos del partido local abren la incidencia', async () => {
    const { client, query } = clienteCon(
      [{ tipo_balon: 'v5000', balones_no_devueltos: 2, cancha_id: 'c1', pabellon_id: 'p1', equipo: 'Senior', rival: 'Rival', cancha: 'Cancha 1', pabellon: 'Municipal' }],
      [{ id: 'inc-4' }]
    )
    expect(await sincronizarBalonesPartido(client, 'partido-1')).toBe('inc-4')
    expect(query.mock.calls[1][1].slice(0, 7)).toEqual([null, 'partido-1', 'partido', 'c1', 'p1', 'v5000', 2])
  })

  it('un partido de visitante no genera nada', async () => {
    const { client, query } = clienteCon([])
    expect(await sincronizarBalonesPartido(client, 'partido-1')).toBeNull()
    expect(query).toHaveBeenCalledTimes(1)
  })
})

describe('avisarIncidenciasBalones', () => {
  it('avisa solo de las incidencias creadas', () => {
    vi.mocked(notificarIncidencia).mockClear()
    avisarIncidenciasBalones(['inc-1', null, undefined])
    expect(notificarIncidencia).toHaveBeenCalledTimes(1)
    expect(notificarIncidencia).toHaveBeenCalledWith('inc-1')
  })
})
