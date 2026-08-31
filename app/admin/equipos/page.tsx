import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { TIPOS_LIGA, CATEGORIAS, GENEROS } from '@/lib/clasificacionEquipos'
import FormularioEquipo from './FormularioEquipo'
import FilaEquipo from './FilaEquipo'

export default async function PaginaEquipos({
  searchParams,
}: {
  searchParams: Promise<{ tipo_liga?: string; categoria?: string; genero?: string }>
}) {
  const sp = await searchParams
  const tipoLigaFiltro = sp.tipo_liga || ''
  const categoriaFiltro = sp.categoria || ''
  const generoFiltro = sp.genero || ''

  const supabase = await crearClienteSupabaseServidor()

  let consulta = supabase
    .from('equipos')
    .select(`
      id, nombre, tipo_liga, categoria, genero,
      entrenador_principal:perfiles!equipos_entrenador_principal_id_fkey ( nombre ),
      entrenador_secundario:perfiles!equipos_entrenador_secundario_id_fkey ( nombre )
    `)
    .order('nombre')

  if (tipoLigaFiltro) consulta = consulta.eq('tipo_liga', tipoLigaFiltro)
  if (categoriaFiltro) consulta = consulta.eq('categoria', categoriaFiltro)
  if (generoFiltro) consulta = consulta.eq('genero', generoFiltro)

  const { data: equipos, error } = await consulta

  const hayFiltrosActivos = tipoLigaFiltro || categoriaFiltro || generoFiltro

  return (
    <div>
      <h2 className="font-display uppercase tracking-wide font-semibold text-[var(--tinta)] mb-4">Equipos</h2>

      <FormularioEquipo />

      <form method="GET" className="flex flex-wrap items-end gap-2 mt-6 mb-4">
        <div>
          <label className="block text-xs text-gray-500 mb-1">Tipo de liga</label>
          <select name="tipo_liga" defaultValue={tipoLigaFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Todos</option>
            {TIPOS_LIGA.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Categoría</label>
          <select name="categoria" defaultValue={categoriaFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Todas</option>
            {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-gray-500 mb-1">Género</label>
          <select name="genero" defaultValue={generoFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Todos</option>
            {GENEROS.map((g) => <option key={g.valor} value={g.valor}>{g.etiqueta}</option>)}
          </select>
        </div>
        <button type="submit" className="text-sm bg-[var(--verde-oscuro)] text-white rounded-lg px-4 py-1.5 hover:bg-[var(--verde)] transition-colors">
          Filtrar
        </button>
        {hayFiltrosActivos && (
          <a href="/admin/equipos" className="text-xs text-gray-500 hover:underline mb-1.5">
            Quitar filtros
          </a>
        )}
      </form>

      <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y">
        {error && (
          <p className="p-4 text-sm text-[var(--rojo)]">
            No se han podido cargar los equipos: {error.message}
          </p>
        )}

        {!error && equipos?.length === 0 && (
          <p className="p-4 text-sm text-gray-500">
            {hayFiltrosActivos
              ? 'Ningún equipo coincide con estos filtros.'
              : 'Todavía no hay equipos creados. Añade el primero arriba.'}
          </p>
        )}

        {equipos?.map((equipo: any) => (
          <FilaEquipo key={equipo.id} equipo={equipo} />
        ))}
      </div>
    </div>
  )
}
