import Link from 'next/link'
import { notFound } from 'next/navigation'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { comprobarPermiso, exigirPermiso } from '@/lib/auth/permisos'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { TIPOS_LIGA, CATEGORIAS, GENEROS } from '@/lib/clasificacionEquipos'
import FormularioEquipo from './FormularioEquipo'
import FilaEquipo from './FilaEquipo'

export default async function PaginaEquipos({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tipo_liga?: string; categoria?: string; genero?: string }>
}) {
  await exigirPermiso('gestionarDeportivo')
  const { id: temporadaId } = await params
  const sp = await searchParams
  const tipoLigaFiltro = sp.tipo_liga || ''
  const categoriaFiltro = sp.categoria || ''
  const generoFiltro = sp.genero || ''

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) notFound()

  const { temporada, equipos, error } = await conTransaccion(async (client) => {
    if (!(await comprobarPermiso(client, 'gestionarDeportivo'))) {
      return { temporada: null, equipos: [] as any[], error: { message: 'Solo un administrador puede ver esto' } }
    }

    const { rows: temporadaRows } = await client.query<{ nombre: string }>('select nombre from temporadas where id = $1', [temporadaId])
    const temporada = temporadaRows[0] ?? null
    if (!temporada) return { temporada: null, equipos: [] as any[], error: null as { message: string } | null }

    const condiciones: string[] = ['eq.temporada_id = $1']
    const parametros: string[] = [temporadaId]
    if (tipoLigaFiltro) { parametros.push(tipoLigaFiltro); condiciones.push(`tipo_liga = $${parametros.length}`) }
    if (categoriaFiltro) { parametros.push(categoriaFiltro); condiciones.push(`categoria = $${parametros.length}`) }
    if (generoFiltro) { parametros.push(generoFiltro); condiciones.push(`genero = $${parametros.length}`) }

    const { rows } = await client.query(
      `select
         eq.id, eq.nombre, eq.tipo_liga, eq.categoria, eq.genero,
         ppp.nombre as entrenador_principal_nombre, psp.nombre as entrenador_secundario_nombre
       from equipos eq
       left join usuarios pp on pp.id = eq.entrenador_principal_id
       left join personas ppp on ppp.id = pp.persona_id
       left join usuarios ps on ps.id = eq.entrenador_secundario_id
       left join personas psp on psp.id = ps.persona_id
       where ${condiciones.join(' and ')}
       order by eq.nombre`,
      parametros
    )
    const equipos = rows.map((fila: any) => ({
      id: fila.id,
      nombre: fila.nombre,
      tipo_liga: fila.tipo_liga,
      categoria: fila.categoria,
      genero: fila.genero,
      entrenador_principal: fila.entrenador_principal_nombre ? { nombre: fila.entrenador_principal_nombre } : null,
      entrenador_secundario: fila.entrenador_secundario_nombre ? { nombre: fila.entrenador_secundario_nombre } : null,
    }))
    return { temporada, equipos, error: null as { message: string } | null }
  }, usuarioId)

  if (!temporada && !error) notFound()

  const hayFiltrosActivos = tipoLigaFiltro || categoriaFiltro || generoFiltro
  const hrefBase = `/admin/temporadas/${temporadaId}/equipos`

  return (
    <div>
      <Link href={`/admin/temporadas/${temporadaId}`} className="text-xs text-text-secondary hover:underline">← Volver a la temporada</Link>

      <h2 className="font-display uppercase tracking-wide font-semibold text-ink mt-2 mb-4">
        Equipos{temporada ? ` · ${temporada.nombre}` : ''}
      </h2>

      <FormularioEquipo temporadaId={temporadaId} />

      <form method="GET" className="flex flex-wrap items-end gap-2 mt-6 mb-4">
        <div>
          <label className="block text-xs text-text-secondary mb-1">Tipo de liga</label>
          <select name="tipo_liga" defaultValue={tipoLigaFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Todos</option>
            {TIPOS_LIGA.map((t) => <option key={t.valor} value={t.valor}>{t.etiqueta}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-text-secondary mb-1">Categoría</label>
          <select name="categoria" defaultValue={categoriaFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Todas</option>
            {CATEGORIAS.map((c) => <option key={c.valor} value={c.valor}>{c.etiqueta}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs text-text-secondary mb-1">Género</label>
          <select name="genero" defaultValue={generoFiltro} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
            <option value="">Todos</option>
            {GENEROS.map((g) => <option key={g.valor} value={g.valor}>{g.etiqueta}</option>)}
          </select>
        </div>
        <button type="submit" className="text-sm bg-club text-white rounded-lg px-4 py-1.5 hover:bg-club/90 transition-colors">
          Filtrar
        </button>
        {hayFiltrosActivos && (
          <a href={hrefBase} className="text-xs text-text-secondary hover:underline mb-1.5">
            Quitar filtros
          </a>
        )}
      </form>

      <div className="bg-white border border-[#DCEAD1] rounded-xl divide-y">
        {error && (
          <p className="p-4 text-sm text-danger">
            No se han podido cargar los equipos: {error.message}
          </p>
        )}

        {!error && equipos?.length === 0 && (
          <p className="p-4 text-sm text-text-secondary">
            {hayFiltrosActivos
              ? 'Ningún equipo coincide con estos filtros.'
              : 'Todavía no hay equipos creados. Añade el primero arriba.'}
          </p>
        )}

        {equipos?.map((equipo: any) => (
          <FilaEquipo key={equipo.id} equipo={equipo} temporadaId={temporadaId} />
        ))}
      </div>
    </div>
  )
}
