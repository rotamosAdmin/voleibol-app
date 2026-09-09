import { NextResponse } from 'next/server'
import { cerrarSesionesVencidas } from '@/lib/cerrarSesionesVencidas'

// Endpoint de mantenimiento (issue #32): cierra sesiones vencidas hace más
// de 60 minutos. No depende de sesión de usuario ni de quién lo invoca —
// solo del secreto compartido — para que el disparador (hoy un workflow
// programado de GitHub Actions) sea sustituible por cualquier otro cron
// HTTP sin tocar este fichero.
export async function POST(peticion: Request) {
  const secreto = process.env.CRON_SECRET
  const cabecera = peticion.headers.get('authorization')

  if (!secreto || cabecera !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const cerradas = await cerrarSesionesVencidas()
    return NextResponse.json({ ok: true, cerradas: cerradas.length })
  } catch (error) {
    console.error('Error al cerrar sesiones vencidas:', error)
    return NextResponse.json(
      { error: 'No se ha podido cerrar las sesiones vencidas: ' + (error as Error).message },
      { status: 500 }
    )
  }
}
