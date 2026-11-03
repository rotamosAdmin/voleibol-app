'use client'

import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { activarSegundoFactor, prepararSegundoFactor } from '@/lib/actions/segundoFactor'
import type { CodigoQr } from '@/lib/auth/codigoQr'
import { navegarConCargaCompleta } from '@/lib/navegacionCompleta'
import CampoCodigoSegundoFactor from './CampoCodigoSegundoFactor'
import CodigosRecuperacion from './CodigosRecuperacion'

const ERROR_DE_CONEXION = 'No se ha podido completar. Comprueba la conexión e inténtalo de nuevo.'

type AltaSegundoFactorProps = {
  /** A dónde ir tras guardar los códigos, con carga completa (la pantalla obligatoria vuelve a "/"); sin él, se queda. */
  destinoAlTerminar?: string
  /** Rótulo del botón final. */
  textoTerminar: string
  /** Al empezar el alta: quien lo pinta lo mantiene aunque la recarga ya dé la verificación por activada. */
  onEmpezado?: () => void
  onTerminado?: () => void
}

/**
 * Alta de la verificación en dos pasos (techdebt #1056), en Mi cuenta y en
 * la pantalla obligatoria /configurar-verificacion: QR (o la clave para
 * escribirla), primer código de la app y los códigos de recuperación.
 */
export default function AltaSegundoFactor({ destinoAlTerminar, textoTerminar, onEmpezado, onTerminado }: AltaSegundoFactorProps) {
  const [alta, setAlta] = useState<{ secreto: string; qr: CodigoQr } | null>(null)
  const [codigos, setCodigos] = useState<string[] | null>(null)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(false)

  async function ejecutar(paso: () => Promise<void>) {
    setError(null)
    setCargando(true)
    try {
      await paso()
    } catch {
      setError(ERROR_DE_CONEXION)
    } finally {
      setCargando(false)
    }
  }

  const empezar = () =>
    ejecutar(async () => {
      const resultado = await prepararSegundoFactor()
      if (!resultado.ok) return setError(resultado.error)
      setAlta({ secreto: resultado.secreto, qr: resultado.qr })
      onEmpezado?.()
    })

  const activar = (evento: React.FormEvent) => {
    evento.preventDefault()
    return ejecutar(async () => {
      const resultado = await activarSegundoFactor(codigo)
      if (resultado.ok) setCodigos(resultado.codigos)
      else setError(resultado.error)
    })
  }

  function terminar() {
    if (destinoAlTerminar) navegarConCargaCompleta(destinoAlTerminar)
    onTerminado?.()
  }

  if (codigos) {
    return (
      <div className="flex flex-col gap-4">
        <p role="status" className="flex items-center gap-2 text-sm font-semibold font-body text-success">
          <ShieldCheck size={18} aria-hidden="true" />
          Verificación en dos pasos activada
        </p>
        <CodigosRecuperacion codigos={codigos} />
        <PrimaryButton type="button" onClick={terminar} className="w-full sm:w-fit">
          {textoTerminar}
        </PrimaryButton>
      </div>
    )
  }

  if (!alta) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm font-body text-text-secondary">
          Necesitas una app de autenticación en el móvil, como Google Authenticator o Microsoft Authenticator.
        </p>
        {error && <p role="alert" className="text-sm font-body text-danger">{error}</p>}
        <PrimaryButton type="button" onClick={empezar} disabled={cargando}>
          {cargando ? 'Preparando…' : 'Configurar'}
        </PrimaryButton>
      </div>
    )
  }

  const margen = 4
  const lado = alta.qr.tamano + margen * 2
  return (
    <form onSubmit={activar} className="flex flex-col gap-4">
      <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm font-body text-ink">
        <li>Abre la app de autenticación del móvil y añade una cuenta nueva.</li>
        <li>Escanea este código QR.</li>
      </ol>
      <svg
        role="img"
        aria-label="Código QR para la app de autenticación"
        viewBox={`0 0 ${lado} ${lado}`}
        shapeRendering="crispEdges"
        className="h-64 w-64 max-w-full self-center rounded-lg border border-line"
      >
        <rect width={lado} height={lado} className="fill-surface" />
        <path d={alta.qr.path} transform={`translate(${margen} ${margen})`} className="fill-ink" />
      </svg>
      <p className="text-sm font-body text-text-secondary">
        ¿No puedes escanearlo? Escribe esta clave en la app:{' '}
        <span className="break-all font-medium tracking-wider text-ink">{alta.secreto.match(/.{1,4}/g)?.join(' ')}</span>
      </p>
      <ol start={3} className="list-decimal pl-5 text-sm font-body text-ink">
        <li>Escribe el código de 6 cifras que te muestra la app.</li>
      </ol>
      <CampoCodigoSegundoFactor id="alta-segundo-factor-codigo" valor={codigo} onCambio={setCodigo} />
      {error && <p role="alert" className="text-sm font-body text-danger">{error}</p>}
      <PrimaryButton type="submit" disabled={cargando} className="w-full sm:w-fit">
        {cargando ? 'Activando…' : 'Activar'}
      </PrimaryButton>
    </form>
  )
}
