import Link from 'next/link'
import { ChevronRight, FileText } from 'lucide-react'
import PageHeader from '@/components/ui/PageHeader'
import FilaPrivacidadMas from '@/components/ui/FilaPrivacidadMas'

export type EnlaceMas = { href: string; titulo: string; descripcion: string; icon: React.ReactNode }

/**
 * Pantalla «Más» de móvil de Admin y Entrenador (issues #321 y #335, mockup
 * `F056_Admin_Mobile_More.png`): fila icono + título + descripción +
 * `ChevronRight` por cada entrada, la fila de Privacidad (feature #863) y, si
 * el rol la necesita, una fila final propia (`filaFinal`, p. ej. «Cerrar
 * sesión» en Admin). Cada área decide qué entradas ve; aquí solo se pintan.
 */
export default function PantallaMas({
  subtitulo,
  enlaces,
  filaFinal,
}: {
  subtitulo: string
  enlaces: EnlaceMas[]
  filaFinal?: React.ReactNode
}) {
  return (
    <div className="space-y-6">
      <PageHeader titulo="Más" subtitulo={subtitulo} />

      <div className="flex flex-col gap-2">
        {enlaces.map((enlace) => (
          <Link
            key={enlace.href}
            href={enlace.href}
            className="flex items-center gap-3 rounded-lg border border-line bg-surface p-3 hover:bg-marfil"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-club/10 text-club">
              {enlace.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-body text-sm font-semibold text-ink">{enlace.titulo}</span>
              <span className="block truncate font-body text-xs text-text-secondary">{enlace.descripcion}</span>
            </span>
            <ChevronRight size={18} className="shrink-0 text-club" aria-hidden="true" />
          </Link>
        ))}

        {/* Feature #863: la política se abre en una modal, no en otra página. */}
        <FilaPrivacidadMas icono={<FileText size={20} strokeWidth={1.75} />} />

        {filaFinal}
      </div>
    </div>
  )
}
