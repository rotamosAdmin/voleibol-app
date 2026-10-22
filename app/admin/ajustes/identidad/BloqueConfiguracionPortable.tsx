'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Download, Info, Upload } from 'lucide-react'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  ERROR_FORMATO_CONFIGURACION,
  TAMANO_MAXIMO_FICHERO_CONFIGURACION_MB,
  type RespuestaImportarConfiguracion,
} from '@/lib/importarConfiguracion'
import { exportarConfiguracionClub } from './actions'
import ModalImportarConfiguracion, { type EstadoImportacion } from './ModalImportarConfiguracion'

const ERROR_CONEXION_IMPORTAR = 'No se ha podido importar la configuración. Comprueba la conexión e inténtalo de nuevo.'

async function enviarImportacion(modo: 'previsualizar' | 'aplicar', configuracion: unknown): Promise<RespuestaImportarConfiguracion> {
  const respuesta = await fetch('/api/club/importar-configuracion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ modo, configuracion }),
  })
  return respuesta.json()
}

/**
 * Configuración portable de Ajustes › Identidad (mockup
 * `docs/mockups/adjustments/Identidad_Desktop.png`, franja sobre "Guardar
 * cambios"). "Exportar configuración" (feature #677) descarga el JSON de
 * lib/configuracionPortable.ts con los valores guardados de Identidad,
 * Apariencia y General: si hay cambios pendientes, se avisa de que no van
 * incluidos. "Importar configuración" (issue #725, no está en el mockup)
 * carga uno de esos archivos: resumen de cambios y confirmación en
 * `ModalImportarConfiguracion`; con cambios pendientes, bloqueado (decisión
 * de alcance: se guardan o descartan antes).
 */
export default function BloqueConfiguracionPortable({ hayCambios }: { hayCambios: boolean }) {
  const router = useRouter()
  const entrada = useRef<HTMLInputElement>(null)
  const [exportando, setExportando] = useState(false)
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [importacion, setImportacion] = useState<{ nombreArchivo: string; configuracion: unknown; estado: EstadoImportacion } | null>(null)
  const [aplicando, setAplicando] = useState(false)
  const [errorAplicar, setErrorAplicar] = useState<string | null>(null)
  const [resultado, setResultado] = useState<{ texto: string; avisos: string[] } | null>(null)

  async function exportar() {
    if (exportando) return
    setExportando(true)
    setError(null)
    setResultado(null)
    try {
      const resultado = await exportarConfiguracionClub()
      if (!resultado.ok) {
        setError(resultado.error)
        return
      }
      const url = URL.createObjectURL(new Blob([resultado.contenido], { type: 'application/json' }))
      const enlace = document.createElement('a')
      enlace.href = url
      enlace.download = resultado.nombreArchivo
      enlace.click()
      URL.revokeObjectURL(url)
    } catch {
      setError('No se ha podido exportar la configuración. Comprueba la conexión e inténtalo de nuevo.')
    } finally {
      setExportando(false)
    }
  }

  async function elegirArchivo(archivo: File) {
    setError(null)
    setResultado(null)
    setErrorAplicar(null)
    const abrir = (estado: EstadoImportacion, configuracion: unknown = null) =>
      setImportacion({ nombreArchivo: archivo.name, configuracion, estado })

    if (archivo.size > TAMANO_MAXIMO_FICHERO_CONFIGURACION_MB * 1024 * 1024) {
      abrir({ tipo: 'error', error: `El archivo supera el máximo de ${TAMANO_MAXIMO_FICHERO_CONFIGURACION_MB} MB.`, errores: [] })
      return
    }
    setLeyendo(true)
    try {
      let configuracion: unknown
      try {
        configuracion = JSON.parse(await archivo.text())
      } catch {
        abrir({ tipo: 'error', error: ERROR_FORMATO_CONFIGURACION, errores: [] })
        return
      }
      const respuesta = await enviarImportacion('previsualizar', configuracion)
      abrir(
        respuesta.ok
          ? { tipo: 'resumen', cambios: respuesta.cambios ?? [], avisos: respuesta.avisos }
          : { tipo: 'error', error: respuesta.error, errores: respuesta.errores ?? [] },
        configuracion
      )
    } catch {
      setError(ERROR_CONEXION_IMPORTAR)
    } finally {
      setLeyendo(false)
    }
  }

  async function aplicar() {
    if (!importacion || aplicando) return
    setAplicando(true)
    setErrorAplicar(null)
    try {
      const respuesta = await enviarImportacion('aplicar', importacion.configuracion)
      if (!respuesta.ok) {
        setErrorAplicar([respuesta.error, ...(respuesta.errores ?? [])].join(' '))
        return
      }
      setImportacion(null)
      setResultado({ texto: 'Configuración importada.', avisos: respuesta.avisos })
      // La pestaña, la cabecera y la paleta se vuelven a pintar con lo importado.
      // refresh-cliente: viene de un `fetch` a un Route Handler; `refresh()` solo funciona dentro de una Server Action
      router.refresh()
    } catch {
      setErrorAplicar(ERROR_CONEXION_IMPORTAR)
    } finally {
      setAplicando(false)
    }
  }

  return (
    <div className="mt-8 flex flex-col gap-2 border-t border-line pt-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="flex flex-1 items-center gap-2 rounded-lg bg-club/5 px-3 py-2 text-sm font-body text-text-secondary">
          <Info size={16} strokeWidth={1.75} className="shrink-0" aria-hidden="true" />
          {hayCambios
            ? 'Se exporta la configuración guardada: los cambios sin guardar no se incluyen. Para importar, guárdalos o descártalos antes.'
            : 'Exporta la identidad, la apariencia y los ajustes generales del club para configurar otra instalación, o importa los de otra.'}
        </p>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <input
            ref={entrada}
            type="file"
            accept=".json,application/json"
            className="sr-only"
            aria-label="Importar configuración: elegir archivo"
            onChange={(evento) => {
              const archivo = evento.target.files?.[0]
              // Vaciar el valor deja volver a elegir el mismo archivo.
              evento.target.value = ''
              if (archivo) elegirArchivo(archivo)
            }}
          />
          <SecondaryButton
            type="button"
            onClick={() => entrada.current?.click()}
            disabled={hayCambios || leyendo}
            className="inline-flex items-center justify-center gap-2 text-sm"
          >
            <Upload size={16} aria-hidden="true" />
            {leyendo ? 'Leyendo…' : 'Importar configuración'}
          </SecondaryButton>
          <SecondaryButton
            type="button"
            onClick={exportar}
            disabled={exportando}
            className="inline-flex items-center justify-center gap-2 text-sm"
          >
            <Download size={16} aria-hidden="true" />
            {exportando ? 'Exportando…' : 'Exportar configuración'}
          </SecondaryButton>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm font-body text-danger">
          {error}
        </p>
      )}
      {resultado && (
        <div role="status" className="text-sm font-body">
          <p className="text-success">{resultado.texto}</p>
          {resultado.avisos.map((aviso) => (
            <p key={aviso} className="text-text-secondary">
              {aviso}
            </p>
          ))}
        </div>
      )}
      {importacion && (
        <ModalImportarConfiguracion
          nombreArchivo={importacion.nombreArchivo}
          estado={importacion.estado}
          aplicando={aplicando}
          errorAplicar={errorAplicar}
          onAplicar={aplicar}
          onCerrar={() => setImportacion(null)}
        />
      )}
    </div>
  )
}
