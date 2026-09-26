import { NextResponse } from 'next/server'
import { sincronizarCompeticionesActivas } from '@/lib/competiciones/sincronizarCompeticionesActivas'

// Endpoint de mantenimiento (issue #491): sincroniza todas las competiciones
// activas. Mismo patrón que app/api/cerrar-sesiones-vencidas/route.ts (issue
// #32) — no depende de sesión de usuario ni de quién lo invoca, solo del
// secreto compartido, para que el disparador (hoy un workflow programado de
// GitHub Actions) sea sustituible por cualquier otro cron HTTP sin tocar
// este fichero.
export async function POST(peticion: Request) {
  const secreto = process.env.CRON_SECRET
  const cabecera = peticion.headers.get('authorization')

  if (!secreto || cabecera !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const resultados = await sincronizarCompeticionesActivas()
    const errores = resultados.filter((r) => !r.resultado.ok).length
    return NextResponse.json({ ok: true, sincronizadas: resultados.length, errores })
  } catch (error) {
    console.error('Error al actualizar competiciones:', error)
    return NextResponse.json(
      { error: 'No se han podido actualizar las competiciones: ' + (error as Error).message },
      { status: 500 }
    )
  }
}
