import { respuestaApiLiga } from '@/lib/ligas/respuestaApiLiga'

// API pública de solo lectura (feature #834, `RUTAS_PUBLICAS` de proxy.ts).
export async function GET(_peticion: Request, { params }: { params: Promise<{ liga: string; edicion: string }> }) {
  return respuestaApiLiga('clasificacion', params)
}
