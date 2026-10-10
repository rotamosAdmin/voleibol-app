import WebPublicaClub from '@/components/webPublica/WebPublicaClub'
import { slugsWebPublica } from '@/lib/webPublica/slugs'

export const dynamicParams = false

export function generateStaticParams() {
  return slugsWebPublica()
}

/** Pestaña Partidos de la web pública de un club (feature #728, `/<slug>/`). */
export default async function PaginaPartidosWebPublica({ params }: { params: Promise<{ club: string }> }) {
  const { club } = await params
  return <WebPublicaClub slug={club} pagina="partidos" />
}
