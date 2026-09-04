import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import FormularioHorario from './FormularioHorario'
import FilaHorario from './FilaHorario'
import { ordenarPabellonesConCanchas } from '@/lib/ordenarCanchas'

export default async function PaginaHorarios() {
  const supabase = await crearClienteSupabaseServidor()

  const [{ data: equipos }, { data: pabellones }, { data: entrenadores }, { data: horarios, error }] =
    await Promise.all([
      supabase.from('equipos').select('id, nombre').order('nombre'),
      supabase.from('pabellones').select('id, nombre, canchas(id, nombre)').order('nombre'),
      supabase.from('perfiles').select('id, nombre').eq('rol', 'entrenador').eq('activo', true).order('nombre'),
      supabase
        .from('horarios_recurrentes')
        .select(`
          id, dia_semana, hora_inicio,
          equipo_id, cancha_id, entrenador_habitual_id,
          equipos ( nombre ),
          canchas ( nombre, pabellones ( nombre ) ),
          perfiles ( nombre )
        `)
        .order('dia_semana')
        .order('hora_inicio'),
    ])

  const pabellonesOrdenados = ordenarPabellonesConCanchas(pabellones ?? [])

  return (
    <div>
      <h2 className="text-base font-medium mb-4">Horarios planificados</h2>

      <FormularioHorario
        equipos={equipos ?? []}
        pabellones={pabellonesOrdenados}
        entrenadores={entrenadores ?? []}
      />

      <div className="mt-6 bg-white border border-gray-200 rounded-lg divide-y">
        {error && (
          <p className="p-4 text-sm text-red-600">
            No se han podido cargar los horarios: {error.message}
          </p>
        )}

        {!error && horarios?.length === 0 && (
          <p className="p-4 text-sm text-gray-500">
            Todavía no hay horarios creados. Añade el primero arriba.
          </p>
        )}

        {horarios?.map((horario) => (
          <FilaHorario
            key={horario.id}
            horario={horario as any}
            equipos={equipos ?? []}
            pabellones={pabellonesOrdenados}
            entrenadores={entrenadores ?? []}
          />
        ))}
      </div>
    </div>
  )
}
