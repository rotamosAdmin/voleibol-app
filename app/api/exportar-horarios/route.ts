import { NextResponse } from 'next/server'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso } from '@/lib/auth/permisos'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { nombreDia } from '@/lib/diasSemana'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerZonaClub } from '@/lib/club'

function minutosAHora(totalMinutos: number): string {
  const minutosEnDia = ((totalMinutos % 1440) + 1440) % 1440
  const horas = Math.floor(minutosEnDia / 60)
  const minutos = minutosEnDia % 60
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`
}
function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}

// Envuelve en comillas y escapa comillas internas, por si algún nombre
// tiene comas o comillas dentro
function celda(valor: string): string {
  return `"${valor.replace(/"/g, '""')}"`
}

type FilaExportacion = {
  dia_semana: number
  hora_inicio: string
  duracion_minutos: number | null
  vigente_desde: string
  vigente_hasta: string | null
  equipo_nombre: string | null
  cancha_nombre: string | null
  pabellon_nombre: string | null
  entrenador_nombre: string | null
}

export async function GET() {
  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const resultado = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) return { esAdmin: false as const }

    const { rows: horarios } = await client.query<FilaExportacion>(
      `select hr.dia_semana, hr.hora_inicio, hr.duracion_minutos,
              hr.vigente_desde::text as vigente_desde, hr.vigente_hasta::text as vigente_hasta,
              eq.nombre as equipo_nombre,
              c.nombre as cancha_nombre,
              pab.nombre as pabellon_nombre,
              pp.nombre as entrenador_nombre
         from horarios_planificados hr
         left join equipos eq on eq.id = hr.equipo_id
         left join canchas c on c.id = hr.cancha_id
         left join pabellones pab on pab.id = c.pabellon_id
         left join usuarios pu on pu.id = hr.entrenador_habitual_id
         left join personas pp on pp.id = pu.persona_id
        order by hr.dia_semana, hr.hora_inicio`
    )
    return { esAdmin: true as const, horarios }
  }, usuarioId)

  if (!resultado.esAdmin) {
    return NextResponse.json({ error: 'Solo un administrador puede exportar' }, { status: 403 })
  }

  const zona = await obtenerZonaClub()
  const { fechaISO: hoy } = fechaHoyEnZonaClub(zona)

  const activos = resultado.horarios.filter(
    (h) => h.vigente_desde <= hoy && (!h.vigente_hasta || h.vigente_hasta >= hoy)
  )

  const cabecera = ['equipo', 'dia_semana', 'hora_inicio', 'hora_fin', 'pabellon', 'cancha', 'entrenador']
  const filas = activos.map((h) => {
    const inicio = h.hora_inicio.slice(0, 5)
    const fin = minutosAHora(aMinutos(inicio) + (h.duracion_minutos ?? 90))
    return [
      celda(h.equipo_nombre ?? ''),
      celda(nombreDia(h.dia_semana)),
      celda(inicio),
      celda(fin),
      celda(h.pabellon_nombre ?? ''),
      celda(h.cancha_nombre ?? ''),
      celda(h.entrenador_nombre ?? ''),
    ].join(';')
  })

  const csv = '\uFEFF' + [cabecera.join(';'), ...filas].join('\r\n')

  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="horarios_planificados_${hoy}.csv"`,
    },
  })
}
