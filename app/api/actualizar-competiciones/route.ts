import { NextResponse } from 'next/server'
import { autorizadoComoCron } from '@/lib/auth/secretoCron'
import { sincronizarCompeticionesActivas } from '@/lib/competiciones/sincronizarCompeticionesActivas'
import { datosSeguros } from '@/lib/actions/erroresBD'

// Endpoint de mantenimiento (issue #491): sincroniza todas las competiciones
// activas. Mismo patrón que app/api/cerrar-sesiones-vencidas/route.ts (issue
// #32) — no depende de sesión de usuario ni de quién lo invoca, solo del
// secreto compartido, para que el disparador (hoy un workflow de GitHub
// Actions que lanza cron-job.org cada día) sea sustituible por cualquier otro
// cron HTTP sin tocar este fichero.

// En Collado, el club con más equipos, la sincronización tarda ~80 s: se fija
// el límite en vez de depender del que Vercel aplique por defecto.
export const maxDuration = 300

export async function POST(peticion: Request) {
  if (!autorizadoComoCron(peticion)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const resultados = await sincronizarCompeticionesActivas()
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
