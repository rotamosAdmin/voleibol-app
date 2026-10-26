import { notFound } from 'next/navigation'
import { FileText } from 'lucide-react'
import AppHeader from '@/components/ui/AppHeader'
import PageHeader from '@/components/ui/PageHeader'
import ContenidoActaPartidoLiga from '@/components/ligas/ContenidoActaPartidoLiga'
import { cssPaleta } from '@/lib/paletaClub'
import { paletaDeLiga } from '@/lib/ligas/coloresLiga'
import { obtenerClubActual } from '@/lib/club'
import { obtenerActaPublicaLiga } from '@/lib/ligas/actaPublicaLiga'
import { diaHora } from '@/lib/formatoFecha'

export const metadata = { title: 'Acta del partido' }

/**
 * Acta pública de un partido de liga (feature #966): la URL permanente que
 * enlaza la API pública (`/resultados`, campo `acta`) para webs de terceros.
 * Ruta pública (`RUTAS_PUBLICAS` de proxy.ts), sin sesión ni token. Mismo
 * contenido que el acta de la web pública: equipos, horas, sets con los
 * puntos uno a uno y tiempos muertos, sin datos de personas. Solo de un
 * partido finalizado; si no, 404. Como `/privacidad`, solo la cabecera, sin
 * navegación de ningún rol. El marco es el de la liga (feature #1026):
 * logotipo, nombre y colores suyos —o los de serie—, nunca los del club
 * organizador, aunque tenga su paleta personalizada.
 */
export default async function PaginaActaPublicaLiga({ params }: { params: Promise<{ partido: string }> }) {
  const { partido } = await params
  const [club, datos] = await Promise.all([obtenerClubActual(), obtenerActaPublicaLiga(partido)])
  if (!datos) notFound()
  const { acta } = datos

  return (
    <div className="flex min-h-screen flex-col bg-marfil">
      {/* Va después del <style> de la paleta del club (layout): a igual especificidad, gana la de la liga. */}
      <style id="paleta-liga">{cssPaleta(paletaDeLiga(datos.ligaColores))}</style>
      <AppHeader
        club={{ nombre: datos.ligaNombre, nombreCorto: datos.ligaNombre, escudoUrl: datos.ligaLogoUrl, escudoAlt: `Logotipo de ${datos.ligaNombre}` }}
      />
      <main className="mx-auto w-full max-w-3xl space-y-6 p-4 md:p-6">
        <PageHeader
          titulo="Acta del partido"
          subtitulo={`${datos.ligaNombre} · Jornada ${datos.jornadaNumero} · ${diaHora(datos.fechaHora, club.zonaHoraria)}`}
          icono={<FileText size={32} strokeWidth={1.75} className="text-club" aria-hidden="true" />}
        />

        <section className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-wide text-ink">
              {acta.localNombre} - {acta.visitanteNombre}
            </h2>
            <p className="font-body text-sm text-text-secondary">
              {datos.pabellonNombre} · {datos.canchaNombre}
            </p>
          </div>
          <ContenidoActaPartidoLiga acta={acta} />
        </section>
      </main>
    </div>
  )
}
