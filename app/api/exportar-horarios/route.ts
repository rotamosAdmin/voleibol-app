import { NextResponse } from 'next/server'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { fechaHoyEnZonaClub } from '@/lib/zonaHoraria'
import { nombreDia } from '@/lib/diasSemana'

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

export async function GET() {
  const supabase = await crearClienteSupabaseServidor()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { data: perfil } = await supabase.from('perfiles').select('rol').eq('id', user.id).single()
  if (perfil?.rol !== 'admin') {
    return NextResponse.json({ error: 'Solo un administrador puede exportar' }, { status: 403 })
  }

  const { fechaISO: hoy } = fechaHoyEnZonaClub()

  const { data: horarios, error } = await supabase
    .from('horarios_recurrentes')
    .select(`
      dia_semana, hora_inicio, duracion_minutos, vigente_desde, vigente_hasta,
      equipos ( nombre ),
      canchas ( nombre, pabellones ( nombre ) ),
      perfiles ( nombre )
    `)
    .order('dia_semana')
    .order('hora_inicio')

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const activos = (horarios ?? []).filter(
    (h: any) => h.vigente_desde <= hoy && (!h.vigente_hasta || h.vigente_hasta >= hoy)
  )

  const cabecera = ['equipo', 'dia_semana', 'hora_inicio', 'hora_fin', 'pabellon', 'cancha', 'entrenador']
  const filas = activos.map((h: any) => {
    const inicio = h.hora_inicio.slice(0, 5)
    const fin = minutosAHora(aMinutos(inicio) + (h.duracion_minutos ?? 90))
    return [
      celda(h.equipos?.nombre ?? ''),
      celda(nombreDia(h.dia_semana)),
      celda(inicio),
      celda(fin),
      celda(h.canchas?.pabellones?.nombre ?? ''),
      celda(h.canchas?.nombre ?? ''),
      celda(h.perfiles?.nombre ?? ''),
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
