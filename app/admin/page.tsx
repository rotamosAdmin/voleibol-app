import Link from 'next/link'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'

const ACCESOS = [
  { href: '/admin/equipos', etiqueta: 'Equipos', descripcion: 'Alta, edición y entrenadores de cada equipo' },
  { href: '/admin/pabellones', etiqueta: 'Pabellones y canchas', descripcion: 'Instalaciones y balones asignados' },
  { href: '/admin/cuadrante', etiqueta: 'Cuadrante', descripcion: 'Vista semanal de todos los entrenamientos' },
  { href: '/admin/entrenadores', etiqueta: 'Entrenadores', descripcion: 'Altas, contraseñas y estado de cada cuenta' },
  { href: '/admin/estadisticas', etiqueta: 'Estadísticas', descripcion: 'Balones perdidos, cumplimiento y reasignaciones' },
  { href: '/admin/incidencias', etiqueta: 'Incidencias', descripcion: 'Ver y resolver lo reportado por los entrenadores' },
]

export default async function PaginaResumen() {
  const supabase = await crearClienteSupabaseServidor()

  const [{ count: equipos }, { count: pabellones }, { count: entrenadores }, { count: incidenciasAbiertas }] =
    await Promise.all([
      supabase.from('equipos').select('id', { count: 'exact', head: true }),
      supabase.from('pabellones').select('id', { count: 'exact', head: true }),
      supabase.from('perfiles').select('id', { count: 'exact', head: true }).eq('rol', 'entrenador').eq('activo', true),
      supabase.from('incidencias').select('id', { count: 'exact', head: true }).eq('estado', 'abierta'),
    ])

  return (
    <div>
      <h2 className="font-display uppercase text-xl font-semibold tracking-wide text-[var(--tinta)] mb-1">
        Resumen
      </h2>
      <p className="text-sm text-gray-500 mb-6">Un vistazo rápido antes de entrar en el detalle.</p>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Equipos</p>
          <p className="font-display text-3xl font-semibold text-[var(--tinta)]">{equipos ?? 0}</p>
        </div>
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Pabellones</p>
          <p className="font-display text-3xl font-semibold text-[var(--tinta)]">{pabellones ?? 0}</p>
        </div>
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Entrenadores activos</p>
          <p className="font-display text-3xl font-semibold text-[var(--tinta)]">{entrenadores ?? 0}</p>
        </div>
        <div className="bg-white border border-[#DCEAD1] rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Incidencias abiertas</p>
          <p className={`font-display text-3xl font-semibold ${(incidenciasAbiertas ?? 0) > 0 ? 'text-[var(--rojo)]' : 'text-[var(--tinta)]'}`}>
            {incidenciasAbiertas ?? 0}
          </p>
        </div>
      </div>

      <p className="text-sm font-medium text-[var(--tinta)] mb-2">Ir a…</p>
      <div className="grid sm:grid-cols-2 gap-3">
        {ACCESOS.map((acceso) => (
          <Link
            key={acceso.href}
            href={acceso.href}
            className="bg-white border border-[#DCEAD1] rounded-xl p-4 hover:border-[var(--verde)] hover:shadow-sm transition-all"
          >
            <p className="text-sm font-medium text-[var(--tinta)]">{acceso.etiqueta}</p>
            <p className="text-xs text-gray-500 mt-0.5">{acceso.descripcion}</p>
          </Link>
        ))}
      </div>
    </div>
  )
}
