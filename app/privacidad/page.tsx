import Link from 'next/link'
import { ArrowLeft, FileText } from 'lucide-react'
import AppHeader from '@/components/ui/AppHeader'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import { obtenerClubActual } from '@/lib/club'
import { obtenerTextoLegalVigente } from '@/lib/textosLegales'
import ContenidoTextoLegal from './ContenidoTextoLegal'

function formatearFechaVersion(fecha: string): string {
  return new Date(fecha).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', year: 'numeric' })
}

/**
 * Política de privacidad del club (feature #577, épica #572) — versión
 * vigente de `textos_legales`. Una sola ruta pública (`RUTAS_PUBLICAS` de
 * proxy.ts) para quien todavía no tiene sesión (enlace de `AuthLayout`) y
 * para quien ya está dentro (sidebar, "Más" y pie de Deportista/Familia):
 * por eso no monta `AppLayout` con navegación de ningún rol, solo la
 * cabecera institucional. "Volver" va a `/`, que ya decide entre login y la
 * home de cada rol.
 */
export default async function PaginaPrivacidad() {
  const [club, texto] = await Promise.all([obtenerClubActual(), obtenerTextoLegalVigente('privacidad')])

  return (
    <div className="flex min-h-screen flex-col bg-marfil">
      <AppHeader nombreClub={club.nombre} />
      <main className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
        <Link href="/" className="inline-flex items-center gap-1 font-body text-sm text-club hover:underline">
          <ArrowLeft size={16} aria-hidden="true" />
          Volver
        </Link>

        <PageHeader
          titulo="Política de privacidad"
          subtitulo={
            texto ? `Última actualización: ${formatearFechaVersion(texto.vigenteDesde)} · Versión ${texto.version}` : undefined
          }
        />

        {texto ? (
          <ContenidoTextoLegal contenido={texto.contenido} />
        ) : (
          <EmptyState
            icono={<FileText size={48} className="text-club" />}
            titulo="Política no publicada"
            descripcion="El club todavía no ha publicado su política de privacidad."
          />
        )}
      </main>
    </div>
  )
}
