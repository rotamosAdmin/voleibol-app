import type { PoolClient } from 'pg'

/** Límites del plan gratuito de Supabase con los que se compara el uso. */
export const LIMITE_BASE_BYTES = 500 * 1024 * 1024
export const LIMITE_ARCHIVOS_BYTES = 1024 * 1024 * 1024

/** A partir de este porcentaje del límite, el uso se marca como cercano al límite. */
export const PORCENTAJE_AVISO = 80

export type TablaAlmacenamiento = { tabla: string; bytes: number; filas: number }
export type BucketAlmacenamiento = { bucket: string; bytes: number; archivos: number }

export type UsoAlmacenamiento = {
  baseBytes: number
  /** Las tablas más grandes, de mayor a menor. */
  tablas: TablaAlmacenamiento[]
  /** `null` si Storage no se puede consultar (p. ej. en una base sin Supabase). */
  buckets: BucketAlmacenamiento[] | null
}

type FilaUso = {
  base_bytes: number | string
  tablas: { tabla: string; bytes: number | string; filas: number | string }[]
  buckets: { bucket: string; bytes: number | string; archivos: number }[] | null
}

/**
 * Tamaño de la base, sus tablas más grandes y cada bucket (techdebt #914),
 * para comprobar que las reglas de conservación bastan. Solo el admin
 * (`uso_almacenamiento()` lo exige).
 */
export async function obtenerUsoAlmacenamiento(client: PoolClient): Promise<UsoAlmacenamiento> {
  const { rows } = await client.query<{ uso: FilaUso }>('select uso_almacenamiento() as uso')
  const { base_bytes, tablas, buckets } = rows[0].uso
  return {
    baseBytes: Number(base_bytes),
    tablas: tablas.map((t) => ({ tabla: t.tabla, bytes: Number(t.bytes), filas: Number(t.filas) })),
    buckets: buckets?.map((b) => ({ bucket: b.bucket, bytes: Number(b.bytes), archivos: b.archivos })) ?? null,
  }
}

const formatoNumero = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 })

/** «512 KB», «12,3 MB», «1 GB». */
export function formatearTamano(bytes: number): string {
  const unidades = ['B', 'KB', 'MB', 'GB']
  let valor = bytes
  let unidad = 0
  while (valor >= 1024 && unidad < unidades.length - 1) {
    valor /= 1024
    unidad++
  }
  return `${formatoNumero.format(valor)} ${unidades[unidad]}`
}

/** Porcentaje entero del límite, redondeado hacia arriba para no mostrar 0 % con algo ocupado. */
export function porcentajeDelLimite(bytes: number, limite: number): number {
  return bytes <= 0 ? 0 : Math.ceil((bytes / limite) * 100)
}
