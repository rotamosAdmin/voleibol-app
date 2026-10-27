'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { Share, Smartphone } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  CLAVE_AVISO_INSTALAR_DESCARTADO,
  avisoDescartadoReciente,
  esDispositivoIos,
  esSafariIos,
} from '@/lib/instalarApp'

/** Evento no estándar de Chrome/Android que permite lanzar el aviso nativo de instalación. */
type EventoInstalacion = Event & { prompt: () => Promise<void> }

type Modo = 'oculto' | 'nativo' | 'ios'

const SIN_SUSCRIPCION = () => () => {}

function leerDescarte(): string | null {
  try {
    return localStorage.getItem(CLAVE_AVISO_INSTALAR_DESCARTADO)
  } catch {
    return null
  }
}

function yaInstalada(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

/**
 * Aviso para instalar la aplicación en el móvil (feature #1020). Solo en
 * móvil (`md:hidden`) y mientras no esté instalada ni se haya descartado en
 * los últimos 30 días. En Android/Chrome lanza el aviso nativo; en iOS Safari,
 * que no permite instalar con un botón, explica «Compartir › Añadir a pantalla
 * de inicio». En los demás navegadores no se muestra. Lo monta `AppLayout`
 * (pantallas con sesión) y `AuthLayout` (login). El nombre con el que queda
 * instalada es el de Ajustes › Identidad (`app/manifest.ts`).
 */
export default function AvisoInstalarApp({ className = '' }: { className?: string }) {
  // Lo que solo el navegador sabe, sin parpadeo de hidratación: en el servidor
  // no se avisa de nada.
  const puedeAvisar = useSyncExternalStore(SIN_SUSCRIPCION, () => !yaInstalada() && !avisoDescartadoReciente(leerDescarte(), Date.now()), () => false)
  const enSafariIos = useSyncExternalStore(
    SIN_SUSCRIPCION,
    () => esDispositivoIos(navigator.userAgent, navigator.maxTouchPoints) && esSafariIos(navigator.userAgent),
    () => false
  )
  const [oculto, setOculto] = useState(false)
  const [evento, setEvento] = useState<EventoInstalacion | null>(null)

  useEffect(() => {
    if (!puedeAvisar) return

    function alOfrecerInstalacion(e: Event) {
      e.preventDefault()
      setEvento(e as EventoInstalacion)
    }
    const alInstalar = () => setOculto(true)
    window.addEventListener('beforeinstallprompt', alOfrecerInstalacion)
    window.addEventListener('appinstalled', alInstalar)
    return () => {
      window.removeEventListener('beforeinstallprompt', alOfrecerInstalacion)
      window.removeEventListener('appinstalled', alInstalar)
    }
  }, [puedeAvisar])

  const modo: Modo = !puedeAvisar || oculto ? 'oculto' : evento ? 'nativo' : enSafariIos ? 'ios' : 'oculto'
  if (modo === 'oculto') return null

  function descartar() {
    try {
      localStorage.setItem(CLAVE_AVISO_INSTALAR_DESCARTADO, String(Date.now()))
    } catch {
      // Sin almacenamiento (ventana privada): el aviso volverá en la próxima carga.
    }
    setOculto(true)
  }

  async function instalar() {
    if (!evento) return
    // El navegador solo deja lanzar el aviso una vez por evento.
    setEvento(null)
    setOculto(true)
    await evento.prompt()
  }

  return (
    <section
      aria-label="Instalar la aplicación"
      className={`flex items-start gap-3 rounded-lg border border-line bg-surface p-3 md:hidden ${className}`}
    >
      <Smartphone size={24} strokeWidth={1.75} className="mt-0.5 shrink-0 text-club" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <p className="font-display text-sm font-bold uppercase tracking-wide text-ink">Instala la aplicación</p>
          {modo === 'ios' ? (
            <p className="text-sm font-body text-text-secondary">
              Pulsa{' '}
              <Share size={14} strokeWidth={1.75} className="inline align-text-bottom text-club" aria-label="Compartir" /> y
              elige «Añadir a pantalla de inicio» para abrirla como una app.
            </p>
          ) : (
            <p className="text-sm font-body text-text-secondary">Accede a la aplicación como app con acceso directo desde el móvil.</p>
          )}
        </div>
        <div className="flex gap-2">
          {modo === 'nativo' && (
            <PrimaryButton type="button" onClick={instalar} className="flex-1 text-sm">
              Instalar
            </PrimaryButton>
          )}
          <SecondaryButton type="button" onClick={descartar} className="flex-1 text-sm">
            Ahora no
          </SecondaryButton>
        </div>
      </div>
    </section>
  )
}
