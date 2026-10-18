'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  textosDeConfiguracion,
  validarConfiguracionOrganizador,
  type ConfiguracionOrganizador,
  type ErroresConfiguracion,
  type OrganizadorCatalogo,
} from '@/lib/temporadas/organizadoresTemporada'

const CLASE_CAMPO = 'h-11 w-full min-w-0 rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

/**
 * Datos del club para un organizador de la temporada (feature #750): un
 * campo por cada uno que declara su adaptador, sin conocer el proveedor.
 * «Aceptar» solo los devuelve validados — se guardan con el formulario de
 * la temporada. Sin `onAceptar`, solo lectura.
 */
export default function ModalDatosOrganizador({
  organizador,
  configuracion,
  onAceptar,
  onCerrar,
}: {
  organizador: OrganizadorCatalogo
  configuracion: ConfiguracionOrganizador
  onAceptar?: (configuracion: ConfiguracionOrganizador) => void
  onCerrar: () => void
}) {
  const [textos, setTextos] = useState(() => textosDeConfiguracion(organizador.campos, configuracion))
  const [errores, setErrores] = useState<ErroresConfiguracion>({})
  const soloLectura = !onAceptar

  function aceptar(evento: React.FormEvent) {
    evento.preventDefault()
    // El modal va en un portal, pero el evento sube por el árbol de React
    // hasta el formulario de la temporada: que no lo envíe.
    evento.stopPropagation()
    if (!onAceptar) return

    const resultado = validarConfiguracionOrganizador(organizador.campos, textos)
    setErrores(resultado.errores)
    if (Object.keys(resultado.errores).length > 0) return
    onAceptar(resultado.configuracion)
  }

  return (
    <Modal titulo={`Datos del club en ${organizador.nombre}`} onCerrar={onCerrar} conCerrar>
      <form onSubmit={aceptar} noValidate className="flex flex-col gap-4">
        {organizador.descripcion && <p className="font-body text-sm text-text-secondary">{organizador.descripcion}</p>}

        {organizador.campos.map((campo) => {
          const id = `organizador-${organizador.code}-${campo.clave}`
          const error = errores[campo.clave]
          return (
            <FormField key={campo.clave} label={campo.obligatorio ? campo.etiqueta : `${campo.etiqueta} (opcional)`} htmlFor={id} error={error}>
              <input
                id={id}
                inputMode={campo.tipo === 'entero' ? 'numeric' : 'text'}
                readOnly={soloLectura}
                value={textos[campo.clave] ?? ''}
                onChange={(e) => setTextos({ ...textos, [campo.clave]: e.target.value })}
                placeholder={campo.tipo === 'listaEnteros' ? '226, 87' : undefined}
                className={`${CLASE_CAMPO} ${error ? 'border-danger' : 'border-line'}`}
              />
              {campo.ayuda && <span className="mt-1 block font-body text-xs text-text-secondary">{campo.ayuda}</span>}
            </FormField>
          )
        })}

        <div className="flex justify-end gap-2">
          {soloLectura ? (
            <SecondaryButton type="button" onClick={onCerrar}>
              Cerrar
            </SecondaryButton>
          ) : (
            <>
              <SecondaryButton type="button" onClick={onCerrar}>
                Cancelar
              </SecondaryButton>
              <PrimaryButton type="submit">Aceptar</PrimaryButton>
            </>
          )}
        </div>
      </form>
    </Modal>
  )
}
