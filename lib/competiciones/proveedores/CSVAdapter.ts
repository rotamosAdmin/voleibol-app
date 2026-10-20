import { construirFechaHora } from '@/lib/zonaHoraria'
import type {
  ClasificacionDTO,
  CompeticionCatalogoDTO,
  CompetitionProvider,
  CompetitionRef,
  FixtureDTO,
  ResultadoDTO,
} from './CompetitionProvider'

// Parser de CSV sencillo, admite campos entre comillas con el separador
// dentro. Copiado de app/api/importar-horarios/route.ts (issue #358: mismo
// patrón que la importación de horarios, confirmado por el usuario) — esa
// ruta no está en el alcance de archivos de esta issue, así que se duplica
// aquí en vez de extraerlo a un módulo compartido.
function parsearCSV(texto: string, separador: string): string[][] {
  const filas: string[][] = []
  let fila: string[] = []
  let campo = ''
  let dentroComillas = false

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i]
    if (dentroComillas) {
      if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++ }
      else if (c === '"') { dentroComillas = false }
      else { campo += c }
    } else {
      if (c === '"') dentroComillas = true
      else if (c === separador) { fila.push(campo); campo = '' }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && texto[i + 1] === '\n') i++
        fila.push(campo); campo = ''
        if (fila.some((v) => v !== '')) filas.push(fila)
        fila = []
      } else { campo += c }
    }
  }
  if (campo !== '' || fila.length > 0) { fila.push(campo); filas.push(fila) }
  return filas
}

function detectarSeparador(texto: string): string {
  const primeraLinea = texto.split(/\r?\n/)[0] ?? ''
  const puntosYComa = (primeraLinea.match(/;/g) ?? []).length
  const comas = (primeraLinea.match(/,/g) ?? []).length
  return puntosYComa >= comas ? ';' : ','
}

const COLUMNAS = ['external_id', 'jornada', 'rival', 'es_local', 'fecha', 'hora', 'lugar', 'jugado'] as const

type FilaPartidoCSV = {
  externalId: string
  rival: string
  fechaHoraISO: string
  esLocal: boolean
  jornada: string | null
  lugar: string | null
  jugado: boolean
}

// Adaptador CSV (issue #358): una importación de calendario de partidos
// subido por el admin, mismo patrón que la importación de horarios
// planificados (app/api/importar-horarios/route.ts). El CSV se recibe ya
// cargado en el constructor — la interfaz CompetitionProvider no lleva
// parámetro de contenido (ver decisión de diseño en el plan de la #358).
//
// Sin catálogo (listCompetitions) ni clasificación (getStandings): el admin
// ya crea la fila de `competiciones` a mano y sube el CSV para
// sincronizarla; una tabla de clasificación no encaja en el mismo formato
// fila-por-partido sin inventar un segundo CSV que la issue no pide.
export class CSVAdapter implements CompetitionProvider {
  private readonly filas: FilaPartidoCSV[]

  /** `zona`: la del club; fecha y hora del CSV son hora de pared del club. */
  constructor(contenidoCSV: string, zona: string) {
    this.filas = CSVAdapter.parsear(contenidoCSV, zona)
  }

  private static parsear(contenidoCSV: string, zona: string): FilaPartidoCSV[] {
    const textoLimpio = contenidoCSV.replace(/^﻿/, '')
    const separador = detectarSeparador(textoLimpio)
    const filas = parsearCSV(textoLimpio, separador)
    if (filas.length < 2) {
      throw new Error('El CSV está vacío o no tiene filas de datos.')
    }

    const cabecera = filas[0].map((c) => c.trim().toLowerCase())
    const indices = COLUMNAS.map((c) => cabecera.indexOf(c))
    if (indices.some((i) => i === -1)) {
      throw new Error(`La cabecera del CSV debe tener exactamente estas columnas: ${COLUMNAS.join(', ')}`)
    }

    return filas.slice(1).map((cols, idx) => {
      const numeroFila = idx + 2 // +2: la fila 1 es la cabecera, 1-indexado para el usuario
      const valor = (nombreColumna: (typeof COLUMNAS)[number]) =>
        (cols[indices[COLUMNAS.indexOf(nombreColumna)]] ?? '').trim()

      const externalId = valor('external_id')
      const rival = valor('rival')
      const esLocalTexto = valor('es_local').toLowerCase()
      const fecha = valor('fecha')
      const hora = valor('hora')
      const lugar = valor('lugar')
      const jugadoTexto = valor('jugado').toLowerCase()

      if (!externalId || !rival || !fecha || !hora) {
        throw new Error(`Fila ${numeroFila}: faltan datos en alguna columna obligatoria (external_id, rival, fecha, hora).`)
      }
      if (esLocalTexto !== 'local' && esLocalTexto !== 'visitante') {
        throw new Error(`Fila ${numeroFila}: "es_local" debe ser "local" o "visitante".`)
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
        throw new Error(`Fila ${numeroFila}: "fecha" debe tener formato YYYY-MM-DD.`)
      }
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) {
        throw new Error(`Fila ${numeroFila}: "hora" debe tener formato HH:MM.`)
      }
      const esLocal = esLocalTexto === 'local'
      if (!esLocal && !lugar) {
        throw new Error(`Fila ${numeroFila}: un partido de visitante necesita "lugar".`)
      }
      if (jugadoTexto !== '' && jugadoTexto !== 'si' && jugadoTexto !== 'no') {
        throw new Error(`Fila ${numeroFila}: "jugado" debe ser "si", "no" o estar vacío.`)
      }

      return {
        externalId,
        rival,
        fechaHoraISO: construirFechaHora(zona, fecha, hora),
        esLocal,
        jornada: valor('jornada') || null,
        // Feature #634: opcional de local, pero si viene se conserva.
        lugar: lugar || null,
        jugado: jugadoTexto === 'si',
      }
    })
  }

  async listCompetitions(_temporadaExterna: string): Promise<CompeticionCatalogoDTO[]> {
    return []
  }

  async getFixtures(_ref: CompetitionRef): Promise<FixtureDTO[]> {
    return this.filas.map(({ externalId, rival, fechaHoraISO, esLocal, jornada, lugar }) => ({
      externalId,
      rival,
      fechaHoraISO,
      esLocal,
      jornada,
      lugar,
      // Issue #460: el CSV no trae ids de club de ningún proveedor federado
      // — sin escudo, como los partidos manuales.
      clubIdExterno: null,
      rivalClubIdExterno: null,
    }))
  }

  async getResults(_ref: CompetitionRef): Promise<ResultadoDTO[]> {
    return this.filas.filter((f) => f.jugado).map(({ externalId }) => ({ externalId, estado: 'finalizado' as const }))
  }

  async getStandings(_ref: CompetitionRef): Promise<ClasificacionDTO[]> {
    return []
  }
}
