'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Users } from 'lucide-react'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import FormField from '@/components/ui/FormField'
import DataTable, { type DataTableColumna } from '@/components/ui/DataTable'
import EmptyState from '@/components/ui/EmptyState'
import DistintivoCapitania from '@/components/ui/DistintivoCapitania'
import type { Capitania } from '@/lib/capitaniaEquipo'
import { esCriterioPlantilla, ordenarPlantilla, type DatosOrdenPlantilla, type OrdenPlantilla } from '@/lib/ordenPlantilla'
import { POSICIONES } from '@/lib/posicionesDeportista'
import { añadirDeportistaAEquipo, darDeBajaDeportista } from './deportistasActions'
import ModalDorsalPosiciones, { type PosicionDeportista } from './ModalDorsalPosiciones'
import type { DeportistaSeleccionable as PersonaDeportista } from '@/lib/personas/listadoPersonas'

export type Deportista = {
  id: string
  personaId: string
  nombre: string
  fechaAlta: string
  fechaBaja: string | null
  dorsalCamiseta: number | null
  posiciones: PosicionDeportista[]
  capitania: Capitania | null
}

function etiquetaPosicion(valor: string): string {
  return POSICIONES.find((p) => p.valor === valor)?.etiqueta ?? valor
}

export type { PersonaDeportista }

function datosOrden(j: Deportista): DatosOrdenPlantilla {
  return { nombre: j.nombre, dorsal: j.dorsalCamiseta, fechaAlta: j.fechaAlta }
}

// fechaAlta/fechaBaja son "YYYY-MM-DD" (columnas date, sin componente de
// hora ni zona horaria — lib/db/pool.ts las deja como texto) — se formatean
// por texto, sin pasar por Date, para no arrastrar ningún desplazamiento de
// zona horaria sobre una fecha de calendario pura.
function formatearFecha(iso: string): string {
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

export default function DeportistasEquipo({
  equipoId,
  generoEquipo,
  deportistas,
  disponibles,
}: {
  equipoId: string
  /** `equipos.genero`, para rotular la capitanía (Capitán/Capitana) — feature #640. */
  generoEquipo: string | null
  deportistas: Deportista[]
  disponibles: PersonaDeportista[]
}) {
  const [personaId, setPersonaId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [procesando, setProcesando] = useState(false)
  const [editando, setEditando] = useState<Deportista | null>(null)
  // Feature #640: orden elegido pulsando las cabeceras; las bajas siempre al final.
  const [orden, setOrden] = useState<OrdenPlantilla | null>(null)
  const router = useRouter()

  const activos = deportistas.filter((j) => !j.fechaBaja)
  const historicos = deportistas.filter((j) => j.fechaBaja)

  async function añadir(evento: React.FormEvent) {
    evento.preventDefault()
    if (!personaId) {
      setError('Selecciona un deportista.')
      return
    }

    setError(null)
    setProcesando(true)

    const resultado = await añadirDeportistaAEquipo(equipoId, personaId)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    setPersonaId('')
    router.refresh()
  }

  async function darDeBaja(equipoDeportistaId: string) {
    if (!confirm('¿Dar de baja a este deportista del equipo?')) return
    setProcesando(true)
    setError(null)

    const resultado = await darDeBajaDeportista(equipoDeportistaId)

    setProcesando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }

    router.refresh()
  }

  const filasOrdenadas = [
    ...ordenarPlantilla(activos, orden, datosOrden, 'nombre'),
    ...ordenarPlantilla(historicos, orden, datosOrden, 'nombre'),
  ]

  const columnas: DataTableColumna<Deportista>[] = [
    {
      id: 'dorsal',
      etiqueta: 'Dorsal',
      ordenable: true,
      render: (j) => <span className="font-medium">{j.dorsalCamiseta ?? '—'}</span>,
    },
    {
      id: 'nombre',
      etiqueta: 'Deportista',
      ordenable: true,
      render: (j) => {
        const posicionPrincipal = j.posiciones.find((p) => p.esPrincipal)
        const otrasPosiciones = j.posiciones.filter((p) => !p.esPrincipal)
        return (
          <div className="flex flex-col gap-0.5">
            <span className="flex items-center gap-2 text-sm font-body text-ink">
              {j.nombre}
              {j.capitania && !j.fechaBaja && <DistintivoCapitania capitania={j.capitania} generoEquipo={generoEquipo} />}
            </span>
            {j.posiciones.length > 0 && (
              <span className="text-xs font-body text-text-secondary">
                {posicionPrincipal && etiquetaPosicion(posicionPrincipal.posicion)}
                {otrasPosiciones.length > 0 &&
                  (posicionPrincipal ? ' · ' : '') + otrasPosiciones.map((p) => etiquetaPosicion(p.posicion)).join(', ')}
              </span>
            )}
          </div>
        )
      },
    },
    {
      id: 'fechaAlta',
      etiqueta: 'Alta',
      ordenable: true,
      render: (j) =>
        j.fechaBaja ? (
          <StatusBadge tono="neutral" label={`Baja el ${formatearFecha(j.fechaBaja)}`} />
        ) : (
          <StatusBadge tono="exito" label={`Alta el ${formatearFecha(j.fechaAlta)}`} />
        ),
    },
  ]

  return (
    <div>
      <div className="mb-2">
        <DataTable
          columnas={columnas}
          filas={filasOrdenadas}
          claveFila={(j) => j.id}
          pageSize={Math.max(filasOrdenadas.length, 1)}
          ordenExterno={{
            orden: orden && { columnaId: orden.criterio, direccion: orden.direccion },
            onCambiar: (nuevo) =>
              setOrden(nuevo && esCriterioPlantilla(nuevo.columnaId) ? { criterio: nuevo.columnaId, direccion: nuevo.direccion } : null),
          }}
          accionesPorFila={(j) =>
            j.fechaBaja ? null : (
              <>
                <SecondaryButton
                  type="button"
                  onClick={() => setEditando(j)}
                  disabled={procesando}
                  className="h-auto px-3 py-1.5 text-xs"
                >
                  Editar
                </SecondaryButton>
                <SecondaryButton
                  type="button"
                  onClick={() => darDeBaja(j.id)}
                  disabled={procesando}
                  className="h-auto px-3 py-1.5 text-xs"
                >
                  Dar de baja
                </SecondaryButton>
              </>
            )
          }
          estadoVacio={
            <EmptyState
              icono={<Users size={48} className="text-club" />}
              titulo="Sin deportistas"
              descripcion="Este equipo todavía no tiene deportistas dados de alta."
            />
          }
        />
      </div>

      {editando && (
        <ModalDorsalPosiciones
          equipoDeportistaId={editando.id}
          nombre={editando.nombre}
          dorsalCamiseta={editando.dorsalCamiseta}
          posiciones={editando.posiciones}
          capitania={{
            actual: editando.capitania,
            generoEquipo,
            titularesOtros: Object.fromEntries(
              activos
                .filter((j) => j.capitania && j.id !== editando.id)
                .map((j) => [j.capitania as Capitania, j.nombre])
            ),
          }}
          onCerrar={() => setEditando(null)}
          onGuardado={() => {
            setEditando(null)
            router.refresh()
          }}
        />
      )}

      {disponibles.length > 0 && (
        <form onSubmit={añadir} className="bg-surface border border-line rounded-lg p-4 flex flex-wrap gap-3 items-end">
          {/* min-w-0: con nombres largos, el select no debe ensanchar la página en móvil. */}
          <div className="min-w-0 flex-1 sm:max-w-md">
            <FormField label="Añadir deportista" htmlFor="deportista-a-anadir">
              <select
                id="deportista-a-anadir"
                value={personaId}
                onChange={(e) => setPersonaId(e.target.value)}
                className="h-11 w-full rounded-lg border border-line px-3 text-sm font-body text-ink focus:border-club"
              >
                <option value="">Selecciona…</option>
                {disponibles.map((p) => (
                  <option key={p.id} value={p.id}>{p.nombre}</option>
                ))}
              </select>
            </FormField>
          </div>
          <PrimaryButton type="submit" disabled={procesando}>
            {procesando ? 'Añadiendo…' : 'Añadir'}
          </PrimaryButton>
        </form>
      )}

      {error && <p className="text-sm font-body text-danger mt-2">{error}</p>}
    </div>
  )
}
