'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Info, Landmark } from 'lucide-react'
import Interruptor from '@/components/ui/Interruptor'
import StatusBadge from '@/components/ui/StatusBadge'
import {
  faltanDatosOrganizador,
  resumenConfiguracionOrganizador,
  type ConfiguracionOrganizador,
  type OrganizadorCatalogo,
  type OrganizadorSeleccionado,
} from '@/lib/temporadas/organizadoresTemporada'
import ModalDatosOrganizador from './ModalDatosOrganizador'

/**
 * Bloque «Organizadores» (feature #750, mockup
 * `public/Mocks/seasons/Temporadas_Desktop.png`): todos los proveedores
 * activos con nombre, descripción, logo (feature #762; icono genérico sin
 * él) y casilla, y la nota al
 * pie. Controlado: sin `onCambiar`, solo lectura (fuera de «Editar» o con la
 * temporada cerrada). Al marcar uno que pide datos del club se piden en
 * `ModalDatosOrganizador`; si se cancela, queda sin marcar. Uno con
 * competiciones en la temporada (`competiciones`) no se puede desmarcar.
 * Usado en `ConfiguracionTemporada` y en el alta (`FormularioTemporada`).
 * Feature #860: «Ofrece acta» (`Interruptor`) en los organizadores que saben
 * obtener actas.
 */
export default function SelectorOrganizadores({
  catalogo,
  seleccion,
  onCambiar,
  competiciones = {},
  enlaceCompeticiones,
  onCambiarActa,
}: {
  catalogo: OrganizadorCatalogo[]
  seleccion: OrganizadorSeleccionado[]
  onCambiar?: (seleccion: OrganizadorSeleccionado[]) => void
  competiciones?: Record<string, number>
  /** Feature #754: listado de competiciones de la temporada filtrado por ese organizador. */
  enlaceCompeticiones?: (proveedorId: string) => string
  /**
   * Feature #860: «Ofrece acta» de los organizadores que saben obtenerla.
   * Es del organizador, no de la temporada, así que actúa al momento (sin
   * «Guardar») y devuelve el error, o `null`. Sin él, solo lectura.
   */
  onCambiarActa?: (proveedorId: string, ofreceActa: boolean) => Promise<string | null>
}) {
  const [enModal, setEnModal] = useState<OrganizadorCatalogo | null>(null)
  const [bloqueado, setBloqueado] = useState<string | null>(null)
  const [actas, setActas] = useState<Record<string, boolean>>({})
  const [errorActa, setErrorActa] = useState<{ proveedorId: string; mensaje: string } | null>(null)

  async function cambiarActa(organizador: OrganizadorCatalogo, ofrece: boolean) {
    setErrorActa(null)
    setActas((previo) => ({ ...previo, [organizador.proveedorId]: ofrece }))
    const error = await onCambiarActa?.(organizador.proveedorId, ofrece)
    if (error) {
      setActas((previo) => ({ ...previo, [organizador.proveedorId]: !ofrece }))
      setErrorActa({ proveedorId: organizador.proveedorId, mensaje: error })
    }
  }

  function configuracionDe(proveedorId: string): ConfiguracionOrganizador | null {
    return seleccion.find((o) => o.proveedorId === proveedorId)?.configuracion ?? null
  }

  function fijar(proveedorId: string, configuracion: ConfiguracionOrganizador) {
    const resto = seleccion.filter((o) => o.proveedorId !== proveedorId)
    onCambiar?.([...resto, { proveedorId, configuracion }])
  }

  function alternar(organizador: OrganizadorCatalogo, marcar: boolean) {
    setBloqueado(null)
    if (marcar) {
      if (organizador.campos.length > 0) setEnModal(organizador)
      else fijar(organizador.proveedorId, {})
      return
    }
    if ((competiciones[organizador.proveedorId] ?? 0) > 0) {
      setBloqueado(organizador.proveedorId)
      return
    }
    onCambiar?.(seleccion.filter((o) => o.proveedorId !== organizador.proveedorId))
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="font-body text-sm font-semibold text-ink">Organizadores</h3>
        <p className="mt-1 font-body text-xs text-club">Selecciona los organizadores con los que se trabajará en esta temporada.</p>
      </div>

      <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
        {catalogo.map((organizador) => {
          const configuracion = configuracionDe(organizador.proveedorId)
          const habilitado = configuracion !== null
          const conDatos = habilitado && organizador.campos.length > 0
          const resumen = conDatos ? resumenConfiguracionOrganizador(organizador.campos, configuracion) : ''
          const numCompeticiones = competiciones[organizador.proveedorId] ?? 0
          const idCasilla = `organizador-${organizador.code}`

          return (
            <li key={organizador.proveedorId} className="flex flex-col gap-2 px-3 py-3">
              <div className="flex items-center gap-3">
                {organizador.escudoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element -- logo estático de public/organizadores/
                  <img src={organizador.escudoUrl} alt="" className="h-9 w-9 shrink-0 object-contain" />
                ) : (
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-club/10 text-club" aria-hidden="true">
                    <Landmark size={18} strokeWidth={1.75} />
                  </span>
                )}
                <label htmlFor={idCasilla} className="min-w-0 flex-1 cursor-pointer">
                  <span className="block font-body text-sm font-semibold text-ink">{organizador.nombre}</span>
                  {organizador.descripcion && (
                    <span className="block font-body text-xs text-text-secondary">{organizador.descripcion}</span>
                  )}
                </label>
                <input
                  id={idCasilla}
                  type="checkbox"
                  checked={habilitado}
                  disabled={!onCambiar}
                  onChange={(e) => alternar(organizador, e.target.checked)}
                  className="h-4 w-4 shrink-0 accent-club"
                />
              </div>

              {conDatos && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-12">
                  {faltanDatosOrganizador(organizador.campos, configuracion) ? (
                    <StatusBadge label="Faltan datos" tono="advertencia" />
                  ) : (
                    <span className="font-body text-xs text-text-secondary">{resumen}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => setEnModal(organizador)}
                    className="font-body text-xs font-semibold text-club hover:underline"
                  >
                    {onCambiar ? 'Editar datos' : 'Ver datos'}
                  </button>
                </div>
              )}

              {organizador.admiteActa && (
                <div className="flex flex-col gap-1 pl-12">
                  <Interruptor
                    activo={actas[organizador.proveedorId] ?? organizador.ofreceActa}
                    onCambiar={(ofrece) => cambiarActa(organizador, ofrece)}
                    etiqueta="Ofrece acta"
                    nombreAccesible={`Ofrece acta: ${organizador.nombre}`}
                    disabled={!onCambiarActa}
                  />
                  {errorActa?.proveedorId === organizador.proveedorId && (
                    <p role="alert" className="font-body text-xs text-danger">
                      {errorActa.mensaje}
                    </p>
                  )}
                </div>
              )}

              {bloqueado === organizador.proveedorId && (
                <p role="alert" className="pl-12 font-body text-xs text-danger">
                  Tiene {numCompeticiones} {numCompeticiones === 1 ? 'competición' : 'competiciones'} en esta temporada: no se puede
                  deshabilitar.{' '}
                  {enlaceCompeticiones && (
                    <Link href={enlaceCompeticiones(organizador.proveedorId)} className="font-semibold text-club hover:underline">
                      Ver competiciones
                    </Link>
                  )}
                </p>
              )}
            </li>
          )
        })}
      </ul>

      <p className="flex items-start gap-2 rounded-lg bg-marfil px-3 py-2 font-body text-xs text-text-secondary">
        <Info size={16} strokeWidth={1.75} className="mt-px shrink-0" aria-hidden="true" />
        Puedes seleccionar todos los organizadores que vayas a utilizar en esta temporada. La lista incluye todos los proveedores
        activos disponibles en la aplicación.
      </p>

      {enModal && (
        <ModalDatosOrganizador
          organizador={enModal}
          configuracion={configuracionDe(enModal.proveedorId) ?? {}}
          onAceptar={
            onCambiar
              ? (configuracion) => {
                  fijar(enModal.proveedorId, configuracion)
                  setEnModal(null)
                }
              : undefined
          }
          onCerrar={() => setEnModal(null)}
        />
      )}
    </div>
  )
}
