import { NextResponse } from 'next/server'
import { actualizarPartidosJugados } from '@/lib/competiciones/actualizarPartidosJugados'

// Endpoint de mantenimiento (feature #601): busca el resultado de los
// partidos ya jugados a los 120, 150 y 180 minutos de empezar y avisa en
// Operaciones de los que siguen sin él. Mismo patrón que
// app/api/actualizar-competiciones/route.ts (issue #491): sin sesión de
// usuario, solo el secreto compartido, para que el disparador (hoy
// .github/workflows/actualizar-partidos-jugados.yml, cada ~10 minutos) sea
// sustituible por cualquier otro cron HTTP sin tocar este fichero.
export async function POST(peticion: Request) {
  const secreto = process.env.CRON_SECRET
  const cabecera = peticion.headers.get('authorization')

  if (!secreto || cabecera !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 })
  }

  try {
    const { sincronizadas, errores, alertas } = await actualizarPartidosJugados()
    return NextResponse.json({ ok: true, sincronizadas, errores, alertas: alertas.length })
  } catch (error) {
    console.error('Error al actualizar los partidos jugados:', error)
    return NextResponse.json(
      { error: 'No se han podido actualizar los partidos jugados: ' + (error as Error).message },
      { status: 500 }
    )
  }
}
