import { describe, it, expect } from 'vitest'
import { mapaSesionesPorOcurrencia } from '@/lib/calendario/construirSemanaCuadrante'
import { type SesionMaterializada } from '@/lib/calendario/tiposSemanaCuadrante'
import { ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Regresión de la issue #700: `fecha_hora` llega como texto en UTC
// (lib/db/pool.ts no parsea TIMESTAMPTZ), y la clave se construía con
// slice(0, 10) — el día en UTC, no en Europe/Madrid.

function sesion(fechaHora: string): SesionMaterializada {
  return {
    id: 'sesion-1',
    evento_id: 'evento-1',
    estado: 'cancelada',
    motivo_cancelacion: null,
    horario_planificado_id: 'horario-1',
    fecha_hora: fechaHora,
    entrenador_real_id: null,
    duracion_minutos: 90,
  }
}

describe('mapaSesionesPorOcurrencia', () => {
  it('a las 00:30 en Madrid con horario de verano (22:30 UTC del día anterior), la clave usa el día de Madrid', () => {
    const mapa = mapaSesionesPorOcurrencia([sesion('2026-10-06 22:30:00+00')], zona)

    expect([...mapa.keys()]).toEqual(['horario-1_2026-10-07'])
  })

  it('a las 00:30 en Madrid con horario de invierno (23:30 UTC del día anterior), la clave usa el día de Madrid', () => {
    const mapa = mapaSesionesPorOcurrencia([sesion('2026-12-01 23:30:00+00')], zona)

    expect([...mapa.keys()]).toEqual(['horario-1_2026-12-02'])
  })

  it('fuera de la madrugada, la clave es el mismo día', () => {
    const mapa = mapaSesionesPorOcurrencia([sesion('2026-10-07 08:00:00+00')], zona)

    expect(mapa.get('horario-1_2026-10-07')?.id).toBe('sesion-1')
  })
})
