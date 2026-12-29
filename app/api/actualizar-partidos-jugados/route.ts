import { NextResponse } from 'next/server'
import { autorizadoComoCron } from '@/lib/auth/secretoCron'
import { actualizarPartidosJugados } from '@/lib/competiciones/actualizarPartidosJugados'
import { recogerMarcadoresPendientes } from '@/lib/marcador/recogida'
import { datosSeguros } from '@/lib/actions/erroresBD'

// Endpoint de mantenimiento (feature #601): busca el resultado de los
// partidos ya jugados a los 120, 150 y 180 minutos de empezar y avisa en
// Operaciones de los que siguen sin él. Mismo patrón que
// app/api/actualizar-competiciones/route.ts (issue #491): sin sesión de
// usuario, solo el secreto compartido, para que el disparador (hoy
// cron-job.org, cada 10 minutos los fines de semana) sea sustituible por cualquier otro cron HTTP sin tocar este fichero.
export async function POST(peticion: Request) {
  if (!autorizadoComoCron(peticion)) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    // Feature #1110: no lanza nunca y, si el marcador no contesta, lo deja para la próxima vez.
    await recogerMarcadoresPendientes()
    const { sincronizadas, errores, alertas } = await actualizarPartidosJugados()
    return NextResponse.json({ ok: true, sincronizadas, errores, alertas: alertas.length })
  } catch (error) {
    console.error('Error al actualizar los partidos jugados:', datosSeguros(error))
    return NextResponse.json(
      { error: 'No se han podido actualizar los partidos jugados. Inténtalo de nuevo.' },
      { status: 500 }
    )
  }
}
