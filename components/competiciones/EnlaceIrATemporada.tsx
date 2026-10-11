import Link from 'next/link'

/**
 * «Ir a la temporada» tras un error porque faltan los datos del club de un
 * organizador (feature #751) — en las pantallas que no son esa temporada:
 * «Hoy en el club», Partidos y la importación de dirección de Pabellones.
 */
export default function EnlaceIrATemporada({ href }: { href: string }) {
  return (
    <Link href={href} className="font-semibold text-club hover:underline">
      Ir a la temporada
    </Link>
  )
}
