/**
 * Esqueleto de carga de los `loading.tsx` (techdebt #900): una cabecera y
 * unos bloques `bg-line/40`, sin sombras ni animación — se ve al instante en
 * la navegación mientras el servidor termina. Server Component.
 */
export default function EsqueletoCarga() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:py-12" role="status" aria-label="Cargando">
      <div className="h-9 w-2/3 max-w-sm rounded-lg bg-line/40" />
      <div className="mt-2 h-4 w-1/2 max-w-xs rounded-lg bg-line/40" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="h-32 rounded-lg border border-line bg-line/40" />
        <div className="h-32 rounded-lg border border-line bg-line/40" />
      </div>
      <div className="mt-4 h-56 rounded-lg border border-line bg-line/40" />
      <span className="sr-only">Cargando…</span>
    </div>
  )
}
