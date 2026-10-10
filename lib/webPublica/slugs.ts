/**
 * Clubes de la web pública (feature #728) para los que se generan páginas:
 * `WEB_PUBLICA_SLUGS`, separados por comas, al compilar
 * (`npm run build:web-publica`). En GitHub Actions sale del secreto
 * `WEB_PUBLICA_CLUBES` (ver docs/CI.md); los slugs no son secretos, las
 * conexiones sí, por eso la compilación solo recibe los slugs.
 */
export function slugsWebPublica(): { club: string }[] {
  const slugs = (process.env.WEB_PUBLICA_SLUGS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (slugs.length === 0) throw new Error('Falta WEB_PUBLICA_SLUGS (slugs de los clubes de la web pública, separados por comas).')
  for (const slug of slugs) {
    if (!/^[a-z0-9-]+$/.test(slug)) throw new Error(`Slug no válido en WEB_PUBLICA_SLUGS: "${slug}" (solo minúsculas, números y guiones).`)
  }
  return slugs.map((club) => ({ club }))
}
