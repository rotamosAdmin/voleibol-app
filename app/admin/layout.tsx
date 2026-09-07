import { redirect } from 'next/navigation'
import Link from 'next/link'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import BotonCerrarSesionAdmin from './BotonCerrarSesionAdmin'

const ENLACES = [
  { href: '/admin', etiqueta: 'Resumen' },
  { href: '/admin/equipos', etiqueta: 'Equipos' },
  { href: '/admin/pabellones', etiqueta: 'Pabellones y canchas' },
  { href: '/admin/cuadrante', etiqueta: 'Cuadrante' },
  { href: '/admin/entrenadores', etiqueta: 'Entrenadores' },
  { href: '/admin/reasignaciones', etiqueta: 'Reasignaciones' },
  { href: '/admin/estadisticas', etiqueta: 'Estadísticas' },
  { href: '/admin/incidencias', etiqueta: 'Incidencias' },
]

export default async function LayoutAdmin({ children }: { children: React.ReactNode }) {
  const supabase = await crearClienteSupabaseServidor()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const perfil = await conTransaccion(async (client) => {
    const { rows } = await client.query<{ rol: string }>('select rol from perfiles where id = $1', [user.id])
    return rows[0] ?? null
  }, user.id)

  if (perfil?.rol !== 'admin') redirect('/')

  return (
    <div className="min-h-screen" style={{ backgroundColor: 'var(--verde-claro)' }}>
      <header
        className="relative overflow-hidden border-t-[3px]"
        style={{
          background: 'linear-gradient(135deg, var(--verde-oscuro), var(--verde))',
          borderTopColor: 'var(--rojo)',
        }}
      >
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.08]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, #fff 0px, #fff 1px, transparent 1px, transparent 16px), repeating-linear-gradient(-45deg, #fff 0px, #fff 1px, transparent 1px, transparent 16px)',
          }}
        />

        <div className="relative px-4 md:px-6 py-3 flex justify-between items-center gap-3">
          <Link href="/admin" className="flex items-center gap-3 min-w-0">
            <span className="shrink-0 w-10 h-10 rounded-full bg-white flex items-center justify-center shadow-sm overflow-hidden">
              <img src="/escudo.png" alt="Escudo del club" width={36} height={36} className="object-contain" />
            </span>
            <span className="min-w-0 text-white leading-tight">
              <span className="block font-display uppercase text-[10px] tracking-[0.12em] text-white/80 truncate">
                Club Voleibol · Collado Villalba
              </span>
              <span className="block font-display uppercase text-base font-semibold tracking-wide truncate">
                Gestión Club · Admin
              </span>
            </span>
          </Link>

          <BotonCerrarSesionAdmin />
        </div>
      </header>

      <div className="flex">
        <nav className="w-56 shrink-0 bg-white border-r border-[#DCEAD1] min-h-[calc(100vh-61px)] p-4">
          <ul className="space-y-1">
            {ENLACES.map((enlace) => (
              <li key={enlace.href}>
                <Link
                  href={enlace.href}
                  className="block text-sm text-gray-700 hover:bg-[var(--verde-claro)] hover:text-[var(--verde-oscuro)] rounded-lg px-3 py-2 transition-colors"
                >
                  {enlace.etiqueta}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  )
}
