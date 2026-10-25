import { NextResponse } from 'next/server'
import { autorizadoComoCron } from '@/lib/auth/secretoCron'
import { purgarDatosVencidos } from '@/lib/compliance/purgarDatosVencidos'
import { datosSeguros } from '@/lib/actions/erroresBD'

// Endpoint de mantenimiento (feature #585): aplica los plazos de
// conservación de compliance/09. Mismo patrón que
// /api/cerrar-sesiones-vencidas: sin sesión de usuario, solo el secreto
// compartido, para que el disparador (hoy un workflow de GitHub Actions que lanza cron-job.org)
// sea sustituible por cualquier otro cron HTTP sin tocar este fichero.
export async function POST(peticion: Request) {
  if (!autorizadoComoCron(peticion)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const purgado = await purgarDatosVencidos()
    return NextResponse.json({ ok: true, purgado })
  } catch (error) {
    console.error('Error al purgar los datos vencidos:', datosSeguros(error))
    return NextResponse.json(
      { error: 'No se han podido purgar los datos vencidos. Inténtalo de nuevo.' },
      { status: 500 }
    )
  }
}
