import Link from 'next/link'
import { notFound } from 'next/navigation'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { TIPOS_LIGA, CATEGORIAS, GENEROS, etiquetaDe, claseTipoLiga } from '@/lib/clasificacionEquipos'
import FormularioHorarioEquipo from './FormularioHorarioEquipo'
import FilaHorarioEquipo from './FilaHorarioEquipo'
import EditarEntrenadoresEquipo from './EditarEntrenadoresEquipo'
import FilaEntrenamientoPuntual from './FilaEntrenamientoPuntual'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

function aMinutos(horaHHMM: string): number {
  const [h, m] = horaHHMM.split(':').map(Number)
  return h * 60 + m
}
function minutosAHora(totalMinutos: number): string {
  const minutosEnDia = ((totalMinutos % 1440) + 1440) % 1440
  const horas = Math.floor(minutosEnDia / 60)
  const minutos = minutosEnDia % 60
  return `${String(horas).padStart(2, '0')}:${String(minutos).padStart(2, '0')}`
}

const ETIQUETA_ESTADO: Record<string, { texto: string; clase: string }> = {
  pendiente: { texto: 'Pendiente', clase: 'bg-blue-50 text-blue-700' },
  en_curso: { texto: 'En curso', clase: 'bg-blue-50 text-blue-700' },
  finalizada: { texto: 'Finalizado', clase: 'bg-gray-100 text-gray-500' },
  cancelada: { texto: 'Cancelado', clase: 'bg-red-50 text-[var(--rojo)]' },
}

export default async function PaginaDetalleEquipo({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await crearClienteSupabaseServidor()

  const [
    { data: equipo, error },
    { data: horarios },
    { data: puntuales },
    { data: pabellones },
    { data: entrenadores },
  ] = await Promise.all([
    supabase
      .from('equipos')
      .select(`
        id, nombre, tipo_liga, categoria, genero,
        entrenador_principal_id, entrenador_secundario_id,
        entrenador_principal:perfiles!equipos_entrenador_principal_id_fkey ( nombre ),
        entrenador_secundario:perfiles!equipos_entrenador_secundario_id_fkey ( nombre )
      `)
      .eq('id', id)
      .single(),
    supabase
      .from('horarios_recurrentes')
      .select(`
        id, dia_semana, hora_inicio, duracion_minutos, cancha_id, entrenador_habitual_id,
        canchas ( nombre, pabellones ( nombre ) ),
        perfiles ( nombre )
      `)
      .eq('equipo_id', id)
      .order('dia_semana'),
    supabase
      .from('sesiones')
      .select(`
        id, fecha_hora, duracion_minutos, estado, balones_perdidos,
        canchas ( nombre, pabellones ( nombre ) ),
        entrenador_real:perfiles!sesiones_entrenador_real_id_fkey ( nombre ),
        incidencias ( id, estado )
      `)
      .eq('equipo_id', id)
      .is('horario_recurrente_id', null)
      .order('fecha_hora', { ascending: false })
      .limit(30),
    supabase.from('pabellones').select('id, nombre, canchas(id, nombre)').order('nombre'),
    supabase.from('perfiles').select('id, nombre').eq('rol', 'entrenador').eq('activo', true).order('nombre'),
  ])

  if (error || !equipo) notFound()

  const pabellonesOrdenados = ordenarPabellonesConCanchas(pabellones ?? [])

  return (
    <div>
      <Link href="/admin/equipos" className="text-xs text-gray-500 hover:underline">← Volver a equipos</Link>

      <div className="flex items-center gap-2 flex-wrap mt-2 mb-1">
        <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)]">{equipo.nombre}</h2>
        <span className={`text-xs rounded-md px-2 py-0.5 ${claseTipoLiga(equipo.tipo_liga)}`}>
          {etiquetaDe(TIPOS_LIGA, equipo.tipo_liga)}
        </span>
        <span className="text-xs bg-gray-100 text-gray-600 rounded-md px-2 py-0.5">{etiquetaDe(CATEGORIAS, equipo.categoria)}</span>
        <span className="text-xs bg-gray-100 text-gray-600 rounded-md px-2 py-0.5">{etiquetaDe(GENEROS, equipo.genero)}</span>
      </div>

      <div className="mb-6">
        <p className="text-sm text-gray-600">
          Entrenador principal: <span className="font-medium">{(equipo as any).entrenador_principal?.nombre ?? 'Sin asignar'}</span>
          {(equipo as any).entrenador_secundario?.nombre && (
            <> · Segundo: <span className="font-medium">{(equipo as any).entrenador_secundario.nombre}</span></>
          )}
        </p>
        <div className="mt-2">
          <EditarEntrenadoresEquipo
            equipoId={equipo.id}
            entrenadores={entrenadores ?? []}
            principalActual={equipo.entrenador_principal_id}
            segundoActual={equipo.entrenador_secundario_id}
          />
        </div>
      </div>

      <p className="text-sm font-medium mb-2">Horario de entrenamiento planificado</p>
      <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y mb-2">
        {(!horarios || horarios.length === 0) && (
          <p className="p-4 text-sm text-gray-400">Este equipo todavía no tiene horarios planificados configurados.</p>
        )}
        {horarios?.map((h: any) => (
          <FilaHorarioEquipo
            key={h.id}
            horario={h}
            pabellones={pabellonesOrdenados as any}
            entrenadores={entrenadores ?? []}
            nombrePabellon={h.canchas?.pabellones?.nombre ?? ''}
            nombreCancha={h.canchas?.nombre ?? ''}
            nombreEntrenador={h.perfiles?.nombre ?? 'Sin entrenador'}
          />
        ))}
      </div>

      <div className="mb-8">
        <FormularioHorarioEquipo
          equipoId={equipo.id}
          pabellones={pabellonesOrdenados as any}
          entrenadores={entrenadores ?? []}
          entrenadorPrincipalId={equipo.entrenador_principal_id}
        />
        <Link href="/admin/cuadrante" className="block text-xs text-gray-400 mt-2 hover:underline">
          Ver el cuadrante completo del día →
        </Link>
      </div>

      <p className="text-sm font-medium mb-2">Entrenamientos puntuales</p>
      <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y">
        {(!puntuales || puntuales.length === 0) && (
          <p className="p-4 text-sm text-gray-400">No hay entrenamientos puntuales registrados para este equipo.</p>
        )}
        {puntuales?.map((s: any) => {
          const etiqueta = ETIQUETA_ESTADO[s.estado] ?? { texto: s.estado, clase: 'bg-gray-100 text-gray-500' }
          const fechaHora = new Date(s.fecha_hora)
          const horaInicioTexto = fechaHora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
          const horaFinTexto = s.duracion_minutos
            ? minutosAHora(aMinutos(horaInicioTexto) + s.duracion_minutos)
            : null
          const fechaHoraTexto =
            fechaHora.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Madrid' }) +
            ` ${horaInicioTexto}${horaFinTexto ? `–${horaFinTexto}` : ''}`
          const nombreUbicacion = `${s.canchas?.pabellones?.nombre ?? ''}${s.canchas?.nombre ? ` · ${s.canchas.nombre}` : ''}`
          const incidenciasAbiertas = (s.incidencias ?? []).filter((i: any) => i.estado === 'abierta').length
          return (
            <FilaEntrenamientoPuntual
              key={s.id}
              sesionId={s.id}
              fechaHoraTexto={fechaHoraTexto}
              duracionMin={s.duracion_minutos ?? null}
              nombreUbicacion={nombreUbicacion}
              nombreEntrenador={s.entrenador_real?.nombre ?? '—'}
              etiquetaTexto={etiqueta.texto}
              etiquetaClase={etiqueta.clase}
              balonesPerdidos={s.balones_perdidos ?? 0}
              incidenciasAbiertas={incidenciasAbiertas}
            />
          )
        })}
      </div>
    </div>
  )
}
