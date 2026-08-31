import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import FormularioEntrenador from './FormularioEntrenador'
import FilaEntrenador from './FilaEntrenador'

export default async function PaginaEntrenadores() {
  const supabase = await crearClienteSupabaseServidor()

  const { data: entrenadores, error } = await supabase
    .from('perfiles')
    .select('id, nombre, email, activo')
    .eq('rol', 'entrenador')
    .order('nombre')

  return (
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-4">Entrenadores</h2>

      <FormularioEntrenador />

      <div className="mt-6 bg-white border border-[#DCEAD1] rounded-xl divide-y">
        {error && (
          <p className="p-4 text-sm text-[var(--rojo)]">
            No se han podido cargar los entrenadores: {error.message}
          </p>
        )}

        {!error && entrenadores?.length === 0 && (
          <p className="p-4 text-sm text-gray-500">
            Todavía no hay entrenadores invitados. Invita al primero arriba.
          </p>
        )}

        {entrenadores?.map((entrenador) => (
          <FilaEntrenador key={entrenador.id} entrenador={entrenador} />
        ))}
      </div>
    </div>
  )
}
