'use client'

import { useEffect, useState } from 'react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import { validarDatosTemporada, type ErroresTemporada } from '@/lib/temporadas/datosTemporada'
import type { OrganizadorCatalogo, OrganizadorSeleccionado } from '@/lib/temporadas/organizadoresTemporada'
import { crearTemporada, obtenerOrganizadoresParaNuevaTemporada } from './actions'
import SelectorOrganizadores from './SelectorOrganizadores'

const CLASE_CAMPO = 'h-11 rounded-lg border px-3 text-sm font-body focus:border-club focus:outline-none'

function claseCampo(error: string | undefined) {
  return `${CLASE_CAMPO} ${error ? 'border-danger' : 'border-line'}`
}

/**
 * Alta de temporada (`ModalNuevaTemporada`). La edición vive en la tarjeta
 * "Configuración de la temporada" (feature #749). Feature #750: propone los
 * organizadores y datos de la temporada más reciente, editables antes de
 * guardar.
 */
export default function FormularioTemporada({ onGuardado }: { onGuardado: () => void }) {
  const [nombre, setNombre] = useState('')
  const [fechaInicio, setFechaInicio] = useState('')
  const [fechaFin, setFechaFin] = useState('')
  const [errores, setErrores] = useState<ErroresTemporada>({})
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [catalogo, setCatalogo] = useState<OrganizadorCatalogo[] | null>(null)
  const [seleccion, setSeleccion] = useState<OrganizadorSeleccionado[]>([])
  const [errorOrganizadores, setErrorOrganizadores] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    obtenerOrganizadoresParaNuevaTemporada().then((resultado) => {
      if (!vigente) return
      if (!resultado.ok) {
        setErrorOrganizadores(resultado.error)
        return
      }
      setCatalogo(resultado.catalogo)
      setSeleccion(resultado.propuesta)
    })
    return () => {
      vigente = false
    }
  }, [])

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()

    const erroresCampos = validarDatosTemporada({ nombre, fechaInicio, fechaFin })
    setErrores(erroresCampos)
    if (Object.keys(erroresCampos).length > 0) return

    setError(null)
    setGuardando(true)

    const resultado = await crearTemporada(nombre, fechaInicio, fechaFin, seleccion)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    onGuardado()
  }

  return (
    <form onSubmit={guardar} noValidate className="flex flex-col gap-3">
      <FormField label="Nombre" htmlFor="temporada-nombre" error={errores.nombre}>
        <input
          id="temporada-nombre"
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          placeholder="2026/2027"
          className={claseCampo(errores.nombre)}
        />
      </FormField>

      <FormField label="Fecha de inicio" htmlFor="temporada-fecha-inicio" error={errores.fechaInicio}>
        <input
          id="temporada-fecha-inicio"
          type="date"
          value={fechaInicio}
          onChange={(e) => setFechaInicio(e.target.value)}
          className={claseCampo(errores.fechaInicio)}
        />
      </FormField>

      <FormField label="Fecha de fin" htmlFor="temporada-fecha-fin" error={errores.fechaFin}>
        <input
          id="temporada-fecha-fin"
          type="date"
          value={fechaFin}
          onChange={(e) => setFechaFin(e.target.value)}
          className={claseCampo(errores.fechaFin)}
        />
      </FormField>

      {catalogo ? (
        <SelectorOrganizadores catalogo={catalogo} seleccion={seleccion} onCambiar={setSeleccion} />
      ) : (
        <p className={`text-sm font-body ${errorOrganizadores ? 'text-danger' : 'text-text-secondary'}`}>
          {errorOrganizadores ?? 'Cargando organizadores…'}
        </p>
      )}

      {error && <p className="text-sm font-body text-danger">{error}</p>}

      <PrimaryButton type="submit" disabled={guardando || (!catalogo && !errorOrganizadores)} className="self-end">
        {guardando ? 'Guardando…' : 'Crear temporada'}
      </PrimaryButton>
    </form>
  )
}
