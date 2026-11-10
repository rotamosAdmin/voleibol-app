import type { ReglasCompeticion } from '@/lib/competiciones/reglasCompeticion'
import type { CatalogoOpcion } from '@/lib/temporadas/competicionesDeTemporada'
import type { DatosCompeticion } from '../competicionesCrudActions'

export const PROVEEDOR_MANUAL = 'manual'
export const SIN_SELECCION = ''

export function claveCatalogo(opcion: { temporadaExterna: string; externalId: string }): string {
  return `${opcion.temporadaExterna}||${opcion.externalId}`
}

export function etiquetaCatalogo(opcion: CatalogoOpcion): string {
  const base = [opcion.categoria, opcion.genero, opcion.division, opcion.grupo].filter(Boolean).join(' · ') || opcion.externalId
  // Issue #513: aunque el desplegable de tipo ya filtra por tipo elegido,
  // repetirlo aquí evita que la opción vuelva a ser indistinguible de otra
  // igual de un tipo distinto en cuanto se mira fuera del propio formulario
  // (p. ej. al revisar visualmente antes de confirmar).
  return opcion.tipoCompeticion ? `${opcion.tipoCompeticion} · ${base}` : base
}

type CamposManuales = { categoria: string; genero: string; division: string; grupo: string }

/** Una competición elegida: del catálogo o de la exploración por niveles (con el equipo en el organizador, feature #1063). */
type CompeticionElegida = Omit<CatalogoOpcion, 'proveedorId' | 'tipoCompeticion'> & {
  tipoCompeticion?: string | null
  equipoExterno?: string | null
}

/**
 * Datos que se envían al servidor: con proveedor manual, los campos en texto
 * libre; con catálogo, los de la entrada elegida (el nombre es libre en ambos).
 */
export function datosDeCompeticion(args: {
  esManual: boolean
  equipoId: string
  proveedorId: string
  manual: CamposManuales
  nombre: string
  elegida: CompeticionElegida | null | undefined
  reglas: ReglasCompeticion
}): DatosCompeticion {
  const { esManual, equipoId, proveedorId, manual, nombre, elegida, reglas } = args
  if (esManual) {
    return {
      equipoId,
      proveedorId,
      externalId: null,
      temporadaExterna: null,
      categoria: manual.categoria.trim() || null,
      genero: manual.genero.trim() || null,
      division: manual.division.trim() || null,
      grupo: manual.grupo.trim() || null,
      nombre: nombre.trim() || null,
      tipoCompeticion: null,
      ...reglas,
    }
  }
  return {
    equipoId,
    proveedorId,
    externalId: elegida?.externalId ?? null,
    temporadaExterna: elegida?.temporadaExterna ?? null,
    categoria: elegida?.categoria ?? null,
    genero: elegida?.genero ?? null,
    division: elegida?.division ?? null,
    grupo: elegida?.grupo ?? null,
    nombre: nombre.trim() || null,
    tipoCompeticion: elegida?.tipoCompeticion ?? null,
    equipoExterno: elegida?.equipoExterno ?? null,
    ...reglas,
  }
}
