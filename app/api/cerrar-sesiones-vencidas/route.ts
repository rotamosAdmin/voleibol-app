import { NextResponse } from 'next/server'
import { autorizadoComoCron } from '@/lib/auth/secretoCron'
import { cerrarSesionesVencidas } from '@/lib/cerrarSesionesVencidas'
import { datosSeguros } from '@/lib/actions/erroresBD'

// Endpoint de mantenimiento (issue #32): cierra sesiones vencidas hace más
// de 60 minutos. No depende de sesión de usuario ni de quién lo invoca —
// solo del secreto compartido — para que el disparador (hoy un workflow
// programado de GitHub Actions) sea sustituible por cualquier otro cron
// HTTP sin tocar este fichero.
export async function POST(peticion: Request) {
  if (!autorizadoComoCron(peticion)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const cerradas = await cerrarSesionesVencidas()
    return NextResponse.json({ ok: true, cerradas: cerradas.length })
  } catch (error) {
    console.error('Error al cerrar sesiones vencidas:', datosSeguros(error))
    return NextResponse.json(
      { error: 'No se ha podido cerrar las sesiones vencidas. Inténtalo de nuevo.' },
      { status: 500 }
    )
  }
}
