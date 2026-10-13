import { describe, it, expect } from 'vitest'
import {
  agruparCompeticiones,
  filtrarCompeticiones,
  filtroEstadoDe,
  grupoDe,
  mensajeErrorSincronizacion,
  resumenCompeticiones,
  type CompeticionRow,
} from '@/lib/temporadas/competicionesDeTemporada'

// Feature #754: recuento por estado, agrupación por competición y filtros del
// bloque y el listado de competiciones de la temporada.

function competicion(id: string, datos: Partial<CompeticionRow> = {}): CompeticionRow {
  return {
    id,
    equipoId: `equipo-${id}`,
    equipoNombre: `Equipo ${id}`,
    proveedorId: 'prov-fmvb',
    proveedorNombre: 'FMVB',
    proveedorCode: 'fmvb',
    proveedorEscudo: '/organizadores/fmvb.png',
    externalId: `ext-${id}`,
    categoria: null,
    genero: null,
    division: null,
    grupo: null,
    nombre: `Liga ${id}`,
    tipoCompeticion: null,
    estadoSync: 'sincronizado',
    ultimaSincronizacionEn: null,
    ultimoError: null,
    tienePartidoFinalizado: false,
    creadaEn: '2026-09-01T00:00:00.000Z',
    modalidad: 'pista',
    setsPorPartido: 5,
    fechaFin: null,
    terminada: false,
    ...datos,
  }
}

describe('resumenCompeticiones', () => {
  it('cuenta el total y cada estado real de estado_sync', () => {
    const resumen = resumenCompeticiones([
      competicion('a'),
      competicion('b'),
      competicion('c', { estadoSync: 'pendiente' }),
      competicion('d', { estadoSync: 'error' }),
    ])
    expect(resumen).toEqual({ total: 4, sincronizadas: 2, pendientes: 1, errores: 1 })
  })

  it('sin competiciones, todo a cero', () => {
    expect(resumenCompeticiones([])).toEqual({ total: 0, sincronizadas: 0, pendientes: 0, errores: 0 })
  })
})

describe('agruparCompeticiones', () => {
  it('junta las filas con el mismo organizador y external_id, con sus equipos por nombre', () => {
    const grupos = agruparCompeticiones([
      competicion('1', { externalId: 'x', equipoNombre: 'Senior B' }),
      competicion('2', { externalId: 'x', equipoNombre: 'Senior A', estadoSync: 'error' }),
      competicion('3', { externalId: 'y' }),
    ])
    expect(grupos).toHaveLength(2)
    const x = grupos.find((g) => g.clave === 'prov-fmvb|x')!
    expect(x.competiciones.map((c) => c.equipoNombre)).toEqual(['Senior A', 'Senior B'])
    expect(x.conError).toBe(true)
    expect(grupos.find((g) => g.clave === 'prov-fmvb|y')!.conError).toBe(false)
  })

  it('el mismo external_id de organizadores distintos son competiciones distintas', () => {
    const grupos = agruparCompeticiones([
      competicion('1', { externalId: 'x' }),
      competicion('2', { externalId: 'x', proveedorId: 'prov-rfevb', proveedorNombre: 'RFEVB' }),
    ])
    expect(grupos).toHaveLength(2)
  })

  it('ordena de la configurada más recientemente (su fila más nueva) a la más antigua', () => {
    const grupos = agruparCompeticiones([
      competicion('1', { externalId: 'vieja', creadaEn: '2026-09-01T00:00:00.000Z' }),
      competicion('2', { externalId: 'mixta', creadaEn: '2026-08-01T00:00:00.000Z' }),
      competicion('3', { externalId: 'mixta', creadaEn: '2026-09-10T00:00:00.000Z' }),
      competicion('4', { externalId: 'nueva', creadaEn: '2026-09-05T00:00:00.000Z' }),
    ])
    expect(grupos.map((g) => g.clave)).toEqual(['prov-fmvb|mixta', 'prov-fmvb|nueva', 'prov-fmvb|vieja'])
  })
})

describe('grupoDe', () => {
  it('devuelve las filas de la misma competición, incluida la pedida', () => {
    const a = competicion('a', { externalId: 'x', equipoNombre: 'B' })
    const b = competicion('b', { externalId: 'x', equipoNombre: 'A' })
    const c = competicion('c')
    expect(grupoDe([a, b, c], a).map((f) => f.id)).toEqual(['b', 'a'])
    expect(grupoDe([a, b, c], c).map((f) => f.id)).toEqual(['c'])
  })
})

describe('filtrarCompeticiones', () => {
  const filas = [
    competicion('1', { equipoId: 'e1', equipoNombre: 'Infantil A', nombre: 'Liga Norte' }),
    competicion('2', { equipoId: 'e2', proveedorId: 'prov-manual', nombre: 'Torneo', estadoSync: 'pendiente' }),
    competicion('3', { equipoId: 'e2', estadoSync: 'error', nombre: 'Copa' }),
  ]
  const sinFiltros = { busqueda: '', equipo: '', organizador: '', estado: '' }

  it('sin filtros, todas', () => {
    expect(filtrarCompeticiones(filas, sinFiltros)).toHaveLength(3)
  })

  it('por equipo, organizador y estado, combinados', () => {
    expect(filtrarCompeticiones(filas, { ...sinFiltros, equipo: 'e2' }).map((c) => c.id)).toEqual(['2', '3'])
    expect(filtrarCompeticiones(filas, { ...sinFiltros, organizador: 'prov-manual' }).map((c) => c.id)).toEqual(['2'])
    expect(filtrarCompeticiones(filas, { ...sinFiltros, equipo: 'e2', estado: 'error' }).map((c) => c.id)).toEqual(['3'])
  })

  it('la búsqueda mira la competición y el equipo, sin distinguir mayúsculas', () => {
    expect(filtrarCompeticiones(filas, { ...sinFiltros, busqueda: 'norte' }).map((c) => c.id)).toEqual(['1'])
    expect(filtrarCompeticiones(filas, { ...sinFiltros, busqueda: 'INFANTIL' }).map((c) => c.id)).toEqual(['1'])
  })
})

describe('filtroEstadoDe', () => {
  it('acepta solo los estados reales', () => {
    expect(filtroEstadoDe('error')).toBe('error')
    expect(filtroEstadoDe('pendiente')).toBe('pendiente')
    expect(filtroEstadoDe('activas')).toBe('')
    expect(filtroEstadoDe(undefined)).toBe('')
  })
})

describe('mensajeErrorSincronizacion', () => {
  it('sin error, null', () => {
    expect(mensajeErrorSincronizacion(null)).toBeNull()
  })

  it('quita las URLs y compacta los espacios', () => {
    expect(mensajeErrorSincronizacion('Fallo   al leer https://intranet.example.org/api?id=1&token=x\n(500)')).toBe(
      'Fallo al leer el organizador (500)'
    )
  })

  it('recorta los mensajes largos', () => {
    const mensaje = mensajeErrorSincronizacion('a'.repeat(500))!
    expect(mensaje.length).toBeLessThanOrEqual(240)
    expect(mensaje.endsWith('…')).toBe(true)
  })
})
