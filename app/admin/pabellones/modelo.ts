import type { TipoPabellon } from '@/lib/pabellones/tipos'
import type { BalonesAsignados } from '@/lib/pabellones/tiposBalon'
import type { ItemChecklist } from '@/lib/pabellones/checklist'

/** Cancha con lo que quedan de balones: lo calcula `page.tsx` (asignados − perdidos en entrenamientos y partidos). */
export type CanchaPabellon = {
  id: string
  nombre: string
  balones: BalonesAsignados
  disponibles: Partial<Record<string, number>>
  disponible: boolean
  cierre_fecha_fin: string | null
  efectivamenteDisponible: boolean
}

/** Feature #267: incidencia de material abierta por balones que faltan en una cancha del pabellón. */
export type IncidenciaBalonesPabellon = {
  id: string
  canchaId: string
  tipoBalon: string
  faltantes: number
  descripcion: string
  fecha: string
}

export type PabellonPantalla = {
  id: string
  nombre: string
  direccion: string | null
  disponible: boolean
  cierre_fecha_fin: string | null
  sede_partidos: boolean
  proveedor_direccion_id: string | null
  proveedor_direccion_nombre: string | null
  pabellon_externo_id: string | null
  tipo: TipoPabellon
  descripcion: string | null
  imagen_url: string | null
  canchas: CanchaPabellon[]
  /** Feature #450: elementos de la checklist de cierre del pabellón. */
  checklist: ItemChecklist[]
  /** Feature #267: incidencias de balones abiertas del pabellón (se resuelven en Operaciones). */
  incidenciasBalones: IncidenciaBalonesPabellon[]
}
