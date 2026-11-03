import { abrirImagen } from '@/lib/recodificarImagen'

/** Lado máximo de un escudo guardado (se pinta a 20-64 px; el doble para pantallas de alta densidad). */
export const LADO_ESCUDO = 128

/**
 * Escudo como PNG de `LADO_ESCUDO` px de lado como máximo, sin ampliar los
 * pequeños — antes solo en `scripts/web-publica/generarDatos.ts` (#728);
 * desde la techdebt #738 también al guardar los de las federaciones
 * (lib/competiciones/escudosGuardados.ts). Lanza si `sharp` no reconoce la
 * imagen.
 */
export async function normalizarEscudo(entrada: Buffer | ArrayBuffer): Promise<Buffer> {
  return abrirImagen(Buffer.from(entrada as ArrayBuffer))
    .resize(LADO_ESCUDO, LADO_ESCUDO, { fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer()
}
