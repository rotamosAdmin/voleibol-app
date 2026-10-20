import type { MetadataRoute } from 'next'

// La app no se indexa (techdebt #891): solo tiene el login y pantallas con
// sesión. La web pública de partidos es otro despliegue (GitHub Pages).
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', disallow: '/' } }
}
