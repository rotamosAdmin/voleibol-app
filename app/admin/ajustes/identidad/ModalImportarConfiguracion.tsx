'use client'

import { Info, Upload } from 'lucide-react'
import Modal from '@/components/ui/Modal'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import type { CambioConfiguracion } from '@/lib/importarConfiguracion'

export type EstadoImportacion =
  | { tipo: 'resumen'; cambios: CambioConfiguracion[]; avisos: string[] }
  | { tipo: 'error'; error: string; errores: string[] }

type ModalImportarConfiguracionProps = {
  nombreArchivo: string
  estado: EstadoImportacion
  aplicando: boolean
  /** Error al aplicar (el resumen sigue a la vista para reintentar). */
  errorAplicar: string | null
  onAplicar: () => void
  onCerrar: () => void
}

const SECCIONES: CambioConfiguracion['seccion'][] = ['Identidad', 'Apariencia', 'General', 'Imágenes']

function Valor({ valor, color }: { valor: string | null; color: boolean }) {
  if (valor === null) return <span className="italic">vacío</span>
  return (
    <span className="inline-flex items-center gap-1.5 break-all">
      {color && (
        // El color es el dato que se muestra, no un estilo de la app.
        <span className="inline-block h-3.5 w-3.5 shrink-0 rounded-sm border border-line" style={{ backgroundColor: valor }} aria-hidden="true" />
      )}
      {valor}
    </span>
  )
}

/**
 * Resumen y confirmación de "Importar configuración" (issue #725, Ajustes ›
 * Identidad): lo que cambiaría campo a campo (antes → después), agrupado
 * por pestaña, y los avisos (imágenes que no venían en el archivo). Con un
 * archivo no válido, la lista de errores y nada que aplicar.
 */
export default function ModalImportarConfiguracion({
  nombreArchivo,
  estado,
  aplicando,
  errorAplicar,
  onAplicar,
  onCerrar,
}: ModalImportarConfiguracionProps) {
  return (
    <Modal titulo="Importar configuración" onCerrar={aplicando ? () => {} : onCerrar} ancho="lg" conCerrar>
      <p className="mb-4 break-all text-sm font-body text-text-secondary">{nombreArchivo}</p>

      {estado.tipo === 'error' ? (
        <div role="alert" className="flex flex-col gap-2 text-sm font-body text-danger">
          <p className="font-medium">{estado.error}</p>
          {estado.errores.length > 0 && (
            <ul className="list-disc space-y-1 pl-5">
              {estado.errores.map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
          )}
        </div>
      ) : estado.cambios.length === 0 ? (
        <p className="text-sm font-body text-ink">
          El archivo coincide con la configuración guardada: no hay nada que cambiar.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm font-body text-ink">Al aplicarla, cambiará lo siguiente:</p>
          {SECCIONES.map((seccion) => {
            const cambios = estado.cambios.filter((cambio) => cambio.seccion === seccion)
            if (cambios.length === 0) return null
            return (
              <section key={seccion}>
                <h3 className="mb-1 font-display text-xs font-bold uppercase tracking-wide text-text-secondary">{seccion}</h3>
                <ul className="divide-y divide-line border-y border-line">
                  {cambios.map((cambio) => (
                    <li key={cambio.campo} className="flex flex-col gap-0.5 py-2 text-sm font-body sm:flex-row sm:gap-3">
                      <span className="shrink-0 font-medium text-ink sm:w-44">{cambio.campo}</span>
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-text-secondary">
                        <Valor valor={cambio.antes} color={seccion === 'Apariencia'} />
                        <span aria-label="pasa a">→</span>
                        <span className="text-ink">
                          <Valor valor={cambio.despues} color={seccion === 'Apariencia'} />
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      {estado.tipo === 'resumen' && estado.avisos.length > 0 && (
        <ul className="mt-4 flex flex-col gap-1 rounded-lg bg-competicion/15 px-3 py-2 text-sm font-body text-ink">
          {estado.avisos.map((aviso) => (
            <li key={aviso} className="flex items-start gap-2">
              <Info size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
              {aviso}
            </li>
          ))}
        </ul>
      )}

      {estado.tipo === 'resumen' && estado.cambios.length > 0 && (
        <p className="mt-4 text-xs font-body text-text-secondary">
          Sustituye la configuración guardada de Identidad, Apariencia y General. No crea ni cambia personas, cuentas
          ni datos de la temporada.
        </p>
      )}

      {errorAplicar && (
        <p role="alert" className="mt-4 text-sm font-body text-danger">
          {errorAplicar}
        </p>
      )}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <SecondaryButton type="button" onClick={onCerrar} disabled={aplicando} className="text-sm">
          {estado.tipo === 'resumen' && estado.cambios.length > 0 ? 'Cancelar' : 'Cerrar'}
        </SecondaryButton>
        {estado.tipo === 'resumen' && estado.cambios.length > 0 && (
          <PrimaryButton
            type="button"
            onClick={onAplicar}
            disabled={aplicando}
            className="inline-flex items-center justify-center gap-2 text-sm"
          >
            <Upload size={16} aria-hidden="true" />
            {aplicando ? 'Aplicando…' : 'Aplicar configuración'}
          </PrimaryButton>
        )}
      </div>
    </Modal>
  )
}
