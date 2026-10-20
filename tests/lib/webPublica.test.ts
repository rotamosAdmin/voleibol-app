import { describe, it, expect, afterEach, vi } from 'vitest'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'
import { resolverIntervaloPartidos } from '@/lib/partidos/intervaloPartidos'
import { partidosDelIntervalo } from '@/lib/webPublica/partidosDelIntervalo'
import { esDatosWebPublicaValidos, VERSION_FORMATO_WEB_PUBLICA } from '@/lib/webPublica/formato'
import { slugsWebPublica } from '@/lib/webPublica/slugs'
import { nombreFicheroEscudo, urlEscudo } from '@/lib/competiciones/urlEscudo'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #728: lógica pura de la web pública (sin base de datos).

function partido(id: string, fechaHora: string): PartidoAdmin {
  return { id, fechaHora } as PartidoAdmin
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('partidosDelIntervalo', () => {
  // Semana del lunes 26 de octubre de 2026: el domingo 25 cambia CEST → CET.
  const SEMANA = resolverIntervaloPartidos('semana', '2026-10-26', '2026-10-26')
  const PARTIDOS = [
    partido('domingo-anterior-noche', new Date(construirFechaHora(zona, '2026-10-25', '23:30')).toISOString()),
    partido('lunes-madrugada', new Date(construirFechaHora(zona, '2026-10-26', '00:15')).toISOString()),
    partido('domingo-noche', new Date(construirFechaHora(zona, '2026-11-01', '23:45')).toISOString()),
    partido('lunes-siguiente', new Date(construirFechaHora(zona, '2026-11-02', '00:00')).toISOString()),
  ]

  it('de lunes 00:00 a domingo 23:59 en hora de Madrid, como obtenerPartidosAdmin', () => {
    expect(partidosDelIntervalo(PARTIDOS, SEMANA, zona).map((p) => p.id)).toEqual(['lunes-madrugada', 'domingo-noche'])
  })

  it('mes: del día 1 al último día', () => {
    const NOVIEMBRE = resolverIntervaloPartidos('mes', '2026-11-15', '2026-10-26')
    expect(partidosDelIntervalo(PARTIDOS, NOVIEMBRE, zona).map((p) => p.id)).toEqual(['domingo-noche', 'lunes-siguiente'])
  })

  it('temporada: todos', () => {
    expect(partidosDelIntervalo(PARTIDOS, { intervalo: 'temporada' }, zona)).toHaveLength(4)
  })
})

describe('esDatosWebPublicaValidos', () => {
  const VALIDOS = {
    version: VERSION_FORMATO_WEB_PUBLICA,
    generadoEn: '2026-10-10T10:00:00.000Z',
    club: { nombre: 'Club', nombreCorto: 'Club', escudoUrl: null, paleta: null },
    temporadaNombre: '2026-2027',
    equipos: [],
    partidos: [],
    clasificaciones: [],
  }

  it('acepta un datos.json de esta versión', () => {
    expect(esDatosWebPublicaValidos(VALIDOS)).toBe(true)
  })

  it('rechaza otra versión del formato, un fichero a medias o algo que no es un objeto', () => {
    expect(esDatosWebPublicaValidos({ ...VALIDOS, version: VERSION_FORMATO_WEB_PUBLICA + 1 })).toBe(false)
    expect(esDatosWebPublicaValidos({ ...VALIDOS, partidos: undefined })).toBe(false)
    expect(esDatosWebPublicaValidos(null)).toBe(false)
    expect(esDatosWebPublicaValidos('texto')).toBe(false)
  })
})

describe('slugsWebPublica', () => {
  it('lee los slugs de WEB_PUBLICA_SLUGS, separados por comas', () => {
    vi.stubEnv('WEB_PUBLICA_SLUGS', 'cv-collado-villalba, otro-club')
    expect(slugsWebPublica()).toEqual([{ club: 'cv-collado-villalba' }, { club: 'otro-club' }])
  })

  it('falla sin slugs o con un slug que no sirve como carpeta de una URL', () => {
    vi.stubEnv('WEB_PUBLICA_SLUGS', '')
    expect(() => slugsWebPublica()).toThrow(/WEB_PUBLICA_SLUGS/)
    vi.stubEnv('WEB_PUBLICA_SLUGS', 'Club Villalba')
    expect(() => slugsWebPublica()).toThrow(/no válido/)
  })
})

describe('urlEscudo', () => {
  it('en la app, el proxy /api/escudos', () => {
    expect(urlEscudo('fmvb', '123')).toBe('/api/escudos/fmvb/123')
  })

  it('en la web pública, el fichero PNG descargado en la carpeta del club', () => {
    vi.stubEnv('NEXT_PUBLIC_WEB_PUBLICA', '1')
    expect(urlEscudo('fmvb', '123')).toBe('escudos/fmvb-123.png')
  })

  it('el nombre del fichero no admite nada que se salga de la carpeta', () => {
    expect(nombreFicheroEscudo('fmvb', '../123')).toBe('fmvb-.._123.png')
  })
})
