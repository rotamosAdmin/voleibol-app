'use client'

import { useEffect, useRef, useState } from 'react'

type LogoPatrocinadorProps = {
  logoUrl: string
  /** Texto alternativo de la imagen. */
  alt: string
  /** Lo que se lee en su lugar si la imagen no carga. */
  textoSiFalla: string
}

/**
 * Logotipo de un patrocinador (feature #816). El logotipo es obligatorio
 * (`patrocinadores.logo_url not null`), pero el archivo puede no cargar
 * (borrado del bucket, URL rota): en vez del icono de imagen rota del
 * navegador, un texto — el nombre, en el login, el pie y la modal de la
 * cabecera; un aviso, en Ajustes. Mismo patrón `onError` que `EscudoEquipo`
 * de `ClasificacionCard`; además, al montar se comprueba si la imagen ya
 * había fallado antes de hidratarse (login y pie llegan por streaming y el
 * `onError` del navegador puede adelantarse a React).
 *
 * Usado por `CarruselPatrocinadores`, `BotonPatrocinadores` y
 * `PestanaPatrocinadores`.
 */
export default function LogoPatrocinador({ logoUrl, alt, textoSiFalla }: LogoPatrocinadorProps) {
  const [fallo, setFallo] = useState(false)
  const ref = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const img = ref.current
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) setFallo(true)
  }, [])

  // Si cambia el logotipo (se edita en Ajustes), se vuelve a intentar.
  const [urlAnterior, setUrlAnterior] = useState(logoUrl)
  if (urlAnterior !== logoUrl) {
    setUrlAnterior(logoUrl)
    setFallo(false)
  }

  if (fallo) {
    return (
      <span className="line-clamp-2 break-words text-center font-body text-sm font-semibold text-text-secondary">
        {textoSiFalla}
      </span>
    )
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- logotipo guardado en Storage
    <img
      ref={ref}
      src={logoUrl}
      alt={alt}
      className="max-h-full max-w-full object-contain"
      onError={() => setFallo(true)}
    />
  )
}
