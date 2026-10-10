import WebPublicaClub from '@/components/webPublica/WebPublicaClub'
import { slugsWebPublica } from '@/lib/webPublica/slugs'

export const dynamicParams = false

export function generateStaticParams() {
  return slugsWebPublica()
}

/** Pestaña Clasificación de la web pública de un club (feature #728, `/<slug>/clasificacion/`). */
export default async function PaginaClasificacionWebPublica({ params }: { params: Promise<{ club: string }> }) {
  const { club } = await params
  return <WebPublicaClub slug={club} pagina="clasificacion" />
}
