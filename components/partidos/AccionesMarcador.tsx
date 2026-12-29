'use client'

import { useCallback, useEffect, useState } from 'react'
import { Pencil, Radio } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import { puedeTenerMarcador, type PartidoConMarcador } from '@/lib/marcador/plazos'
import type { SituacionMarcador } from '@/lib/actions/marcador'
import { useMarcador } from './ProveedorMarcador'

const CLASE_ENLACE =
  'flex h-11 items-center justify-center gap-1.5 rounded-lg bg-club px-4 font-body font-medium text-white transition-colors hover:bg-club/90'

type AccionesMarcadorProps = {
  partido: PartidoConMarcador
  /** Separación con lo de alrededor: sin botones no se pinta nada. */
  className?: string
}

/**
 * «Anotar», «Seguir en directo» y «Anotar yo» de un partido (feature #1109,
 * sin mockup): botones de 44 px a todo el ancho. Qué sale lo decide el
 * servidor al montarse y cada vez que se vuelve a la pantalla (al anotar se
 * abre otra pestaña); así un marcador lento no retrasa la página.
 */
export default function AccionesMarcador({ partido, className = '' }: AccionesMarcadorProps) {
  const marcador = useMarcador()
  const [situacion, setSituacion] = useState<SituacionMarcador | null>(null)
  const [abriendo, setAbriendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Si el navegador no deja abrir la pestaña, el enlace para abrirla a mano.
  const [enlaceAnotar, setEnlaceAnotar] = useState<string | null>(null)

  const { id, estado, fechaPorConfirmar, rival } = partido
  const fechaHora = new Date(partido.fechaHora).getTime()

  const consultar = useCallback(async () => {
    if (!marcador || !puedeTenerMarcador({ id, estado, fechaPorConfirmar, rival, fechaHora: new Date(fechaHora) }, new Date())) return null
    // Sin respuesta no hay botones: el resto del partido se ve igual.
    return marcador.consultar(id).catch(() => null)
  }, [marcador, id, estado, fechaPorConfirmar, rival, fechaHora])

  useEffect(() => {
    let vigente = true
    const actualizar = () => {
      if (document.visibilityState !== 'visible') return
      void consultar().then((nueva) => {
        if (vigente) setSituacion(nueva)
      })
    }
    actualizar()
    document.addEventListener('visibilitychange', actualizar)
    return () => {
      vigente = false
      document.removeEventListener('visibilitychange', actualizar)
    }
  }, [consultar])

  async function anotar() {
    if (!marcador) return
    // Se abre ya, con la pulsación: tras esperar al servidor, Safari la bloquea.
    const pestana = window.open('', '_blank')
    if (pestana) pestana.opener = null
    setAbriendo(true)
    setError(null)
    setEnlaceAnotar(null)
    const resultado = await marcador
      .anotar(id)
      .catch(() => ({ ok: false as const, error: 'No se ha podido abrir el marcador. Inténtalo de nuevo.' }))
    setAbriendo(false)
    if (resultado.ok) {
      if (pestana && !pestana.closed) pestana.location.replace(resultado.url)
      else setEnlaceAnotar(resultado.url)
      return
    }
    pestana?.close()
    setError(resultado.error)
    // Puede haber dejado de poderse (ya hay resultado): los botones se ponen al día.
    setSituacion(await consultar())
  }

  const seguir = situacion?.enlaceSeguir
  if (!situacion?.anotar && !seguir && !error && !enlaceAnotar) return null

  const BotonAnotar = situacion?.anotar === 'relevo' ? SecondaryButton : PrimaryButton
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {seguir && (
        <a href={seguir} target="_blank" rel="noopener noreferrer" className={CLASE_ENLACE}>
          <Radio size={18} strokeWidth={1.75} aria-hidden="true" />
          Seguir en directo
        </a>
      )}
      {enlaceAnotar ? (
        <a href={enlaceAnotar} target="_blank" rel="noopener noreferrer" className={CLASE_ENLACE}>
          <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
          Abrir el marcador
        </a>
      ) : (
        situacion?.anotar && (
          <BotonAnotar type="button" onClick={anotar} disabled={abriendo} className="flex w-full items-center justify-center gap-1.5">
            <Pencil size={18} strokeWidth={1.75} aria-hidden="true" />
            {abriendo ? 'Abriendo…' : situacion.anotar === 'relevo' ? 'Anotar yo' : 'Anotar'}
          </BotonAnotar>
        )
      )}
      {error && (
        <p role="alert" className="font-body text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  )
}
