import { NextResponse } from 'next/server'
import { autorizadoComoCron } from '@/lib/auth/secretoCron'
import { esGrupoSincronizacion, sincronizarCompeticionesActivas } from '@/lib/competiciones/sincronizarCompeticionesActivas'
import { recogerMarcadoresPendientes } from '@/lib/marcador/recogida'
import { datosSeguros } from '@/lib/actions/erroresBD'

// Endpoint de mantenimiento (issue #491): sincroniza todas las competiciones
// activas. Mismo patrón que app/api/cerrar-sesiones-vencidas/route.ts (issue
// #32) — no depende de sesión de usuario ni de quién lo invoca, solo del
// secreto compartido, para que el disparador (hoy un workflow de GitHub
// Actions que lanza cron-job.org cada día) sea sustituible por cualquier otro
// cron HTTP sin tocar este fichero.
//
// `?grupo=clupik` sincroniza solo las competiciones de Clupik (cada día a las
// 16:00); sin él, el resto (a las 03:15). Feature #1062.

// En Collado, el club con más equipos, la sincronización tarda ~80 s: se fija
// el límite en vez de depender del que Vercel aplique por defecto.
export const maxDuration = 300

export async function POST(peticion: Request) {
  if (!autorizadoComoCron(peticion)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  const grupo = new URL(peticion.url).searchParams.get('grupo') ?? 'general'
  if (!esGrupoSincronizacion(grupo)) {
    return NextResponse.json({ error: 'Grupo de competiciones no válido.' }, { status: 400 })
  }

  try {
    // Feature #1110: también recoge lo que dejó el marcador en directo, que lo borra a los 30 días; no lanza nunca y, si el marcador no contesta, lo deja para la próxima vez.
    await recogerMarcadoresPendientes()
    const resultados = await sincronizarCompeticionesActivas(grupo)
    const errores = resultados.filter((r) => !r.resultado.ok).length
    return NextResponse.json({ ok: true, sincronizadas: resultados.length, errores })
  } catch (error) {
    console.error('Error al actualizar competiciones:', datosSeguros(error))
    return NextResponse.json(
      { error: 'No se han podido actualizar las competiciones. Inténtalo de nuevo.' },
      { status: 500 }
    )
  }
}
