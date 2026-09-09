import { redirect } from 'next/navigation'
import Link from 'next/link'
import { Calendar, Plus, TriangleAlert } from 'lucide-react'
import BotonCerrarSesion from './BotonCerrarSesion'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'

export default async function LayoutEntrenador({ children }: { children: React.ReactNode }) {
  const usuarioId = await obtenerUsuarioActual()

  let nombre: string | null = null
  if (usuarioId) {
    const perfil = await conTransaccion(async (client) => {
      const { rows } = await client.query<{ nombre: string; email: string; rol: string }>(
        'select nombre, email, rol from perfiles where id = $1',
        [usuarioId]
      )
      return rows[0] ?? null
    }, usuarioId)

    if (perfil?.rol === 'admin') redirect('/admin')

    nombre = perfil?.nombre ?? perfil?.email ?? null
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--verde-claro)' }}>
      <header
        className="relative overflow-hidden border-t-[3px]"
        style={{
          background: 'linear-gradient(135deg, var(--verde-oscuro), var(--verde))',
          borderTopColor: 'var(--rojo)',
        }}
      >
        {/* Patrón de red de voleibol, tomado del escudo — muy sutil */}
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.08]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(45deg, #fff 0px, #fff 1px, transparent 1px, transparent 16px), repeating-linear-gradient(-45deg, #fff 0px, #fff 1px, transparent 1px, transparent 16px)',
          }}
        />

        <div className="relative px-4 py-3 md:px-8 md:py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/entrenador" className="flex items-center gap-3 min-w-0">
            <span className="shrink-0 w-11 h-11 rounded-full bg-white flex items-center justify-center shadow-sm overflow-hidden">
              <img src="/escudo.png" alt="Escudo del club" width={40} height={40} className="object-contain" />
            </span>
            <span className="min-w-0 text-white leading-tight">
              <span className="block font-display uppercase text-[11px] tracking-[0.12em] text-white/80 truncate">
                Club Voleibol
              </span>
              <span className="block font-display uppercase text-base md:text-lg font-semibold tracking-wide truncate">
                Collado Villalba
              </span>
              {nombre && (
                <span className="block text-sm font-medium text-white truncate">
                  Hola, {nombre}
                </span>
              )}
            </span>
          </Link>

          <div className="flex gap-2 flex-wrap sm:justify-end">
            <Link
              href="/entrenador/cuadrante"
              className="text-xs md:text-sm font-medium text-white border border-white/40 bg-white/10 rounded-full px-3 py-1.5 hover:bg-white/20 transition-colors flex items-center gap-1.5"
            >
              <Calendar size={16} aria-hidden="true" />
              Cuadrante
            </Link>
            <Link
              href="/entrenador/puntual"
              className="text-xs md:text-sm font-medium text-white border border-white/40 bg-white/10 rounded-full px-3 py-1.5 hover:bg-white/20 transition-colors flex items-center gap-1.5"
            >
              <Plus size={16} aria-hidden="true" />
              <span className="hidden sm:inline">Entrenamiento</span> puntual
            </Link>
            <Link
              href="/entrenador/incidencia/nueva"
              className="text-xs md:text-sm font-medium text-white border border-white/40 bg-white/10 rounded-full px-3 py-1.5 hover:bg-white/20 transition-colors flex items-center gap-1.5"
            >
              <TriangleAlert size={16} aria-hidden="true" />
              <span className="hidden sm:inline">Incidencia</span> general
            </Link>
            <BotonCerrarSesion />
          </div>
        </div>
      </header>

      <div className="flex-1">{children}</div>
    </div>
  )
}
