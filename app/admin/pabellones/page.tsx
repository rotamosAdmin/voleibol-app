import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { ordenarCanchas } from '@/lib/ordenarCanchas'
import FormularioPabellon from './FormularioPabellon'
import FilaPabellon from './FilaPabellon'

export default async function PaginaPabellones() {
  const supabase = await crearClienteSupabaseServidor()

  const [{ data: pabellones, error }, { data: perdidosEntrenos }, { data: noDevueltosPartidos }] = await Promise.all([
    supabase
      .from('pabellones')
      .select('id, nombre, direccion, canchas(id, nombre, balones_v4000, balones_v5000)')
      .order('nombre'),
    supabase.from('sesiones').select('cancha_id, tipo_balon, balones_perdidos'),
    supabase.from('partidos').select('cancha_id, tipo_balon, balones_no_devueltos'),
  ])

  // Sumamos, por cancha Y por tipo de balón, todo lo perdido en
  // entrenamientos y partidos, para calcular cuántos quedan disponibles
  // ahora mismo de cada tipo.
  const perdidosV4000 = new Map<string, number>()
  const perdidosV5000 = new Map<string, number>()

  function sumar(mapa: Map<string, number>, canchaId: string, cantidad: number) {
    mapa.set(canchaId, (mapa.get(canchaId) ?? 0) + cantidad)
  }

  for (const s of perdidosEntrenos ?? []) {
    const mapa = s.tipo_balon === 'v5000' ? perdidosV5000 : perdidosV4000
    sumar(mapa, s.cancha_id, s.balones_perdidos ?? 0)
  }
  for (const p of noDevueltosPartidos ?? []) {
    const mapa = p.tipo_balon === 'v5000' ? perdidosV5000 : perdidosV4000
    sumar(mapa, p.cancha_id, p.balones_no_devueltos ?? 0)
  }

  const pabellonesConDisponibles = (pabellones ?? []).map((pabellon) => ({
    ...pabellon,
    canchas: ordenarCanchas(pabellon.canchas).map((cancha) => ({
      ...cancha,
      disponiblesV4000: cancha.balones_v4000 - (perdidosV4000.get(cancha.id) ?? 0),
      disponiblesV5000: cancha.balones_v5000 - (perdidosV5000.get(cancha.id) ?? 0),
    })),
  }))

  return (
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-4">Pabellones y canchas</h2>

      <FormularioPabellon />

      <div className="mt-6 space-y-4">
        {error && (
          <p className="text-sm text-[var(--rojo)]">
            No se han podido cargar los pabellones: {error.message}
          </p>
        )}

        {!error && pabellonesConDisponibles.length === 0 && (
          <p className="text-sm text-gray-500">
            Todavía no hay pabellones creados. Añade el primero arriba.
          </p>
        )}

        {pabellonesConDisponibles.map((pabellon) => (
          <FilaPabellon key={pabellon.id} pabellon={pabellon} />
        ))}
      </div>
    </div>
  )
}

