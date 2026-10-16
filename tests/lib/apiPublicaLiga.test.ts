import { describe, it, expect } from 'vitest'
import {
  serializarClasificacion,
  serializarJornadas,
  serializarResultados,
  type EntradaEdicion,
  type EntradaEquipo,
  type EntradaFilaClasificacion,
  type EntradaJornada,
} from '@/lib/ligas/apiPublica'

// Feature #834: contrato de la API pública de liga. Puro: lo que importa es
// la lista blanca de campos — nada de personas ni de ids internos.

const EDICION: EntradaEdicion = {
  ligaId: 'liga-1',
  ligaNombre: 'Liga de prueba',
  temporadaId: 'temp-1',
  temporadaNombre: '2034-2035',
  setsPartido: 3,
  puntosSet: 25,
  puntosSetDecisivo: 15,
  diferenciaMinima: 2,
  duracionPartidoMin: 60,
}

const EQUIPOS: EntradaEquipo[] = [
  { id: 'a', nombre: 'Equipo A', clubNombre: 'Club A' },
  { id: 'b', nombre: 'Equipo B', clubNombre: 'Club B' },
]

// Entradas con campos de más (como los que traen las vistas internas): no deben salir.
const JORNADAS = [
  {
    numero: 1,
    fecha: '2034-11-10',
    pabellonNombre: 'Pabellón Norte',
    pabellonDireccion: 'Calle Mayor 1',
    ligaPabellonId: 'interno',
    partidos: [
      { id: 'p1', localId: 'a', visitanteId: 'b', hora: '10:00', cancha: 'Pista A', estado: 'finalizado', setsLocal: 2, setsVisitante: 0, sets: [{ local: 25, visitante: 20 }, { local: 25, visitante: 18 }], ausenteId: 'a', arbitro: 'Persona' },
      { id: 'p2', localId: 'b', visitanteId: 'a', hora: '11:00', cancha: 'Pista A', estado: 'pendiente', setsLocal: null, setsVisitante: null, sets: [] },
      { id: 'p3', localId: 'b', visitanteId: 'a', hora: '12:00', cancha: 'Pista A', estado: 'no_jugado', setsLocal: null, setsVisitante: null, sets: [] },
      { id: 'p4', localId: 'a', visitanteId: 'b', hora: '13:00', cancha: 'Pista A', estado: 'en_curso', setsLocal: 1, setsVisitante: 0, sets: [{ local: 25, visitante: 10 }] },
    ],
  },
] as unknown as EntradaJornada[]

describe('serializarJornadas', () => {
  const r = serializarJornadas(EDICION, JORNADAS, EQUIPOS)

  it('lleva la edición y sus reglas', () => {
    expect(r.liga).toEqual({ id: 'liga-1', nombre: 'Liga de prueba' })
    expect(r.temporada).toEqual({ id: 'temp-1', nombre: '2034-2035' })
    expect(r.reglas).toEqual({ setsPartido: 3, puntosSet: 25, puntosSetDecisivo: 15, diferenciaMinima: 2, duracionPartidoMin: 60 })
  })

  it('incluye todos los partidos, también anulados, con sus equipos y club', () => {
    const [j] = r.jornadas
    expect(j.pabellon).toEqual({ nombre: 'Pabellón Norte', direccion: 'Calle Mayor 1' })
    expect(j.partidos.map((p) => p.estado)).toEqual(['finalizado', 'pendiente', 'no_jugado', 'en_curso'])
    expect(j.partidos[0].local).toEqual({ id: 'a', nombre: 'Equipo A', club: 'Club A' })
    expect(j.partidos[0].visitante).toEqual({ id: 'b', nombre: 'Equipo B', club: 'Club B' })
  })

  it('solo expone las claves de la lista blanca', () => {
    const [j] = r.jornadas
    expect(Object.keys(j).sort()).toEqual(['fecha', 'numero', 'pabellon', 'partidos'])
    expect(Object.keys(j.partidos[0]).sort()).toEqual(['cancha', 'estado', 'hora', 'id', 'local', 'visitante'])
    expect(JSON.stringify(r)).not.toMatch(/arbitro|ausente|interno|Persona/)
  })
})

describe('serializarResultados', () => {
  const r = serializarResultados(EDICION, JORNADAS, EQUIPOS)

  it('solo los partidos finalizados, con el marcador y los puntos de cada set', () => {
    expect(r.jornadas[0].resultados).toEqual([
      {
        id: 'p1',
        local: { id: 'a', nombre: 'Equipo A', club: 'Club A' },
        visitante: { id: 'b', nombre: 'Equipo B', club: 'Club B' },
        setsLocal: 2,
        setsVisitante: 0,
        sets: [{ local: 25, visitante: 20 }, { local: 25, visitante: 18 }],
      },
    ])
  })

  it('una jornada sin finalizados sale con la lista vacía', () => {
    const sinResultados = serializarResultados(EDICION, [{ ...JORNADAS[0], partidos: [] }], EQUIPOS)
    expect(sinResultados.jornadas).toEqual([{ numero: 1, fecha: '2034-11-10', resultados: [] }])
  })

  it('no filtra datos internos', () => {
    expect(JSON.stringify(r)).not.toMatch(/arbitro|ausente|interno|Persona/)
  })
})

describe('serializarClasificacion', () => {
  const fila = (participanteId: string, posicion: number): EntradaFilaClasificacion & { empatePendiente: boolean } => ({
    participanteId,
    posicion,
    empatePendiente: true,
    puntos: 3,
    jugados: 1,
    ganados: 1,
    perdidos: 0,
    ganados3: 1,
    ganados2: 0,
    perdidos1: 0,
    perdidos0: 0,
    setsFavor: 2,
    setsContra: 0,
    puntosFavor: 50,
    puntosContra: 38,
  })

  it('conserva la posición compartida y las columnas de la clasificación, sin empatePendiente', () => {
    const r = serializarClasificacion(EDICION, [fila('a', 1), fila('b', 1)], EQUIPOS)
    expect(r.clasificacion.map((f) => f.posicion)).toEqual([1, 1])
    expect(r.clasificacion[0]).toEqual({
      posicion: 1,
      equipo: { id: 'a', nombre: 'Equipo A', club: 'Club A' },
      puntos: 3,
      jugados: 1,
      ganados: 1,
      perdidos: 0,
      ganados3: 1,
      ganados2: 0,
      perdidos1: 0,
      perdidos0: 0,
      setsFavor: 2,
      setsContra: 0,
      puntosFavor: 50,
      puntosContra: 38,
    })
    expect(JSON.stringify(r)).not.toMatch(/empatePendiente|participanteId/)
  })
})
