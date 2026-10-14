import { describe, it, expect } from 'vitest'
import {
  buscarFilaEquipo,
  hayJornadasDisputadas,
  marcarResultadosManuales,
  mismoRival,
  normalizarNombreEquipo,
} from '@/lib/competiciones/filaRivalClasificacion'

// Feature #799: localizar al rival en la clasificación (posición, análisis y asterisco).
const FILAS = [
  { equipoNombre: 'CV Collado Villalba', clubIdExterno: '10', equipoId: 'eq-propio', partidosJugados: 3 },
  { equipoNombre: 'CV LEGANÉS', clubIdExterno: '20', equipoId: null, partidosJugados: 3 },
  { equipoNombre: 'Voley Torrejón A', clubIdExterno: '30', equipoId: null, partidosJugados: 2 },
  { equipoNombre: 'Voley Torrejón B', clubIdExterno: '30', equipoId: null, partidosJugados: 2 },
  { equipoNombre: 'Club Alcobendas', clubIdExterno: '40', equipoId: null, partidosJugados: 3 },
]

describe('normalizarNombreEquipo', () => {
  it('ignora tildes, mayúsculas y espacios de más', () => {
    expect(normalizarNombreEquipo('  CV   Leganés ')).toBe('cv leganes')
  })
})

describe('buscarFilaEquipo', () => {
  it('por nombre, aunque cambien tildes o mayúsculas', () => {
    expect(buscarFilaEquipo(FILAS, 'Cv Leganes', null)?.clubIdExterno).toBe('20')
  })

  it('si el nombre no coincide, por id de club cuando el club tiene un solo equipo', () => {
    expect(buscarFilaEquipo(FILAS, 'ALCOBENDAS', '40')?.equipoNombre).toBe('Club Alcobendas')
  })

  it('no adivina entre dos equipos del mismo club', () => {
    expect(buscarFilaEquipo(FILAS, 'Torrejón', '30')).toBeNull()
    expect(buscarFilaEquipo(FILAS, 'Voley Torrejón B', '30')?.equipoNombre).toBe('Voley Torrejón B')
  })

  it('sin coincidencia, null', () => {
    expect(buscarFilaEquipo(FILAS, 'Otro', null)).toBeNull()
  })
})

describe('mismoRival', () => {
  it('mismo nombre normalizado', () => {
    expect(mismoRival({ rival: 'CV Leganés', rivalClubIdExterno: null }, { rival: 'cv leganes', rivalClubIdExterno: '20' }, FILAS)).toBe(true)
  })

  it('mismo club solo si tiene un único equipo en la clasificación', () => {
    expect(mismoRival({ rival: 'Leganés', rivalClubIdExterno: '20' }, { rival: 'CV Leganés', rivalClubIdExterno: '20' }, FILAS)).toBe(true)
    expect(mismoRival({ rival: 'Torrejón A', rivalClubIdExterno: '30' }, { rival: 'Torrejón B', rivalClubIdExterno: '30' }, FILAS)).toBe(false)
  })
})

describe('hayJornadasDisputadas', () => {
  it('algún equipo con partidos jugados', () => {
    expect(hayJornadasDisputadas(FILAS)).toBe(true)
    expect(hayJornadasDisputadas(FILAS.map((f) => ({ ...f, partidosJugados: 0 })))).toBe(false)
    expect(hayJornadasDisputadas([])).toBe(false)
  })
})

describe('marcarResultadosManuales', () => {
  it('marca nuestra fila y la del rival de cada partido manual', () => {
    const marcadas = marcarResultadosManuales(FILAS, [{ rival: 'CV Leganés', rivalClubIdExterno: '20' }])
    expect(marcadas.filter((f) => f.faltaResultadoManual).map((f) => f.equipoNombre)).toEqual(['CV Collado Villalba', 'CV LEGANÉS'])
  })

  it('sin partidos manuales no marca ninguna', () => {
    expect(marcarResultadosManuales(FILAS, []).some((f) => f.faltaResultadoManual)).toBe(false)
  })
})
