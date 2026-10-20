'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { CalendarDays, Settings } from 'lucide-react'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import {
  formatoFechaSolo,
  validarDatosTemporada,
  type CamposTemporada,
  type ErroresTemporada,
  type TemporadaResumen,
} from '@/lib/temporadas/datosTemporada'
import type { OrganizadorCatalogo, OrganizadorSeleccionado } from '@/lib/temporadas/organizadoresTemporada'
import type { OrganizadorDeTemporada } from '@/lib/temporadas/organizadoresDeTemporada'
import { actualizarOfreceActaOrganizador, actualizarTemporada } from '../actions'
import SelectorOrganizadores from '../SelectorOrganizadores'

const CLASE_CAMPO = 'h-11 w-full min-w-0 rounded-lg border bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none'

function claseCampo(error: string | undefined, conIcono = false) {
  return `${CLASE_CAMPO} ${error ? 'border-danger' : 'border-line'} ${conIcono ? 'pl-10' : ''}`
}

function camposDe(temporada: TemporadaResumen): CamposTemporada {
  return { nombre: temporada.nombre, fechaInicio: temporada.fecha_inicio, fechaFin: temporada.fecha_fin }
}

function seleccionDe(organizadores: OrganizadorDeTemporada[]): OrganizadorSeleccionado[] {
  return organizadores.map(({ proveedorId, configuracion }) => ({ proveedorId, configuracion }))
}

function CampoFecha({
  id,
  etiqueta,
  valor,
  editando,
  error,
  onCambiar,
}: {
  id: string
  etiqueta: string
  valor: string
  editando: boolean
  error?: string
  onCambiar: (valor: string) => void
}) {
  return (
    <FormField label={etiqueta} htmlFor={id} error={error}>
      <div className="relative">
        <CalendarDays
          size={18}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
          aria-hidden="true"
        />
        {editando ? (
          <input id={id} type="date" value={valor} onChange={(e) => onCambiar(e.target.value)} className={claseCampo(error, true)} />
        ) : (
          <input id={id} readOnly value={formatoFechaSolo(valor)} className={claseCampo(undefined, true)} />
        )}
      </div>
    </FormField>
  )
}

/**
 * Columna "Configuración de la temporada" (feature #749, mockup
 * `docs/mockups/seasons/Temporadas_Desktop.png`): cabecera con `Settings`,
 * título, subtítulo y «Editar»; debajo, "Datos generales" en solo lectura
 * hasta pulsar «Editar», que habilita Guardar/Cancelar. Debajo,
 * «Organizadores» (feature #750, `SelectorOrganizadores`), con el mismo
 * «Editar»: Guardar persiste ambos. En una temporada cerrada no hay
 * «Editar» (y `actualizarTemporada` lo rechaza igualmente en servidor).
 */
export default function ConfiguracionTemporada({
  temporada,
  catalogoOrganizadores,
  organizadores,
}: {
  temporada: TemporadaResumen
  catalogoOrganizadores: OrganizadorCatalogo[]
  organizadores: OrganizadorDeTemporada[]
}) {
  const router = useRouter()
  const [editando, setEditando] = useState(false)
  const [campos, setCampos] = useState<CamposTemporada>(() => camposDe(temporada))
  const [seleccion, setSeleccion] = useState<OrganizadorSeleccionado[]>(() => seleccionDe(organizadores))
  const [errores, setErrores] = useState<ErroresTemporada>({})
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  // Fuera de edición, los campos muestran siempre lo guardado (también tras
  // `router.refresh()` o al cambiar de temporada en el selector).
  const valores = editando ? campos : camposDe(temporada)
  const seleccionVisible = editando ? seleccion : seleccionDe(organizadores)
  const competicionesPorOrganizador = Object.fromEntries(organizadores.map((o) => [o.proveedorId, o.competiciones]))

  function empezarEdicion() {
    setCampos(camposDe(temporada))
    setSeleccion(seleccionDe(organizadores))
    setErrores({})
    setError(null)
    setEditando(true)
  }

  // Feature #860: «Ofrece acta» actúa al momento (es del organizador, no de la temporada).
  async function cambiarOfreceActa(proveedorId: string, ofreceActa: boolean): Promise<string | null> {
    const resultado = await actualizarOfreceActaOrganizador(proveedorId, ofreceActa)
    if (!resultado.ok) return resultado.error
    router.refresh()
    return null
  }

  function cancelar() {
    setEditando(false)
    setErrores({})
    setError(null)
  }

  async function guardar(evento: React.FormEvent) {
    evento.preventDefault()

    const erroresCampos = validarDatosTemporada(campos)
    setErrores(erroresCampos)
    if (Object.keys(erroresCampos).length > 0) return

    setError(null)
    setGuardando(true)
    const resultado = await actualizarTemporada(temporada.id, campos.nombre, campos.fechaInicio, campos.fechaFin, seleccion)
    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setEditando(false)
    router.refresh()
  }

  return (
    <section className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-club/10 text-club" aria-hidden="true">
          <Settings size={24} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-lg font-bold uppercase leading-tight text-ink">Configuración de la temporada</h2>
          <p className="mt-1 font-body text-sm text-text-secondary">Datos generales y organizadores.</p>
        </div>
        {!temporada.cerrada && !editando && (
          <SecondaryButton type="button" onClick={empezarEdicion} className="h-9 shrink-0 border-club px-3 text-sm text-club">
            Editar
          </SecondaryButton>
        )}
      </div>

      <form onSubmit={guardar} noValidate className="flex flex-col gap-4">
        <h3 className="font-body text-sm font-semibold text-ink">Datos generales</h3>

        <FormField label="Nombre de la temporada" htmlFor="configuracion-temporada-nombre" error={errores.nombre}>
          <input
            id="configuracion-temporada-nombre"
            readOnly={!editando}
            value={valores.nombre}
            onChange={(e) => setCampos({ ...campos, nombre: e.target.value })}
            className={claseCampo(errores.nombre)}
          />
        </FormField>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <CampoFecha
            id="configuracion-temporada-inicio"
            etiqueta="Fecha de inicio"
            valor={valores.fechaInicio}
            editando={editando}
            error={errores.fechaInicio}
            onCambiar={(fechaInicio) => setCampos({ ...campos, fechaInicio })}
          />
          <CampoFecha
            id="configuracion-temporada-fin"
            etiqueta="Fecha de fin"
            valor={valores.fechaFin}
            editando={editando}
            error={errores.fechaFin}
            onCambiar={(fechaFin) => setCampos({ ...campos, fechaFin })}
          />
        </div>

        <div className="border-t border-line pt-4">
          <SelectorOrganizadores
            catalogo={catalogoOrganizadores}
            seleccion={seleccionVisible}
            onCambiar={editando ? setSeleccion : undefined}
            competiciones={competicionesPorOrganizador}
            enlaceCompeticiones={(proveedorId) => `/admin/temporadas/${temporada.id}/competiciones?organizador=${proveedorId}`}
            onCambiarActa={editando ? cambiarOfreceActa : undefined}
          />
        </div>

        {error && <p className="font-body text-sm text-danger">{error}</p>}

        {editando && (
          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={cancelar} disabled={guardando}>
              Cancelar
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar'}
            </PrimaryButton>
          </div>
        )}
      </form>
    </section>
  )
}
