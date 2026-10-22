'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { TriangleAlert } from 'lucide-react'
import StatusBadge from '@/components/ui/StatusBadge'
import { TIPOS_BALON } from '@/lib/pabellones/tiposBalon'
import { actualizarBalonesCancha, actualizarCancha, borrarCancha, cerrarCancha, reabrirCancha } from './canchasActions'
import CamposBalones, { balonesDeTextos, textosDeBalones, type TextosBalones } from './CamposBalones'
import FormularioCierre from './FormularioCierre'
import type { CanchaPabellon } from './modelo'

// `soloLectura` (feature #603): sin ninguna acción. `soloBalones` (feature
// #604, junto a `soloLectura`): solo "Editar", con el nombre bloqueado —
// el responsable de material cambia el inventario de balones y nada más.
// Feature #845: la sección «Balones asignados» recorre el catálogo de tipos;
// un tipo sin cantidad se muestra «Sin configurar», distinto de 0.
export default function FilaCancha({
  cancha,
  soloLectura = false,
  soloBalones = false,
}: {
  cancha: CanchaPabellon
  soloLectura?: boolean
  soloBalones?: boolean
}) {
  const idPrefix = useId()
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(cancha.nombre)
  const [textos, setTextos] = useState<TextosBalones>(() => textosDeBalones(cancha.balones))
  const [error, setError] = useState<string | null>(null)
  const [errorBalones, setErrorBalones] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [mostrandoCierre, setMostrandoCierre] = useState(false)
  const [procesandoCierre, setProcesandoCierre] = useState(false)
  const router = useRouter()

  async function reabrir() {
    setProcesandoCierre(true)
    setError(null)
    const resultado = await reabrirCancha(cancha.id)
    setProcesandoCierre(false)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
  }

  async function guardar() {
    if (!nombre.trim()) {
      setError('Ponle un nombre a la cancha.')
      return
    }
    const balones = balonesDeTextos(textos)
    if (!balones.ok) {
      setError(null)
      setErrorBalones(balones.error)
      return
    }
    setGuardando(true)
    setError(null)
    setErrorBalones(null)

    const resultado = soloBalones
      ? await actualizarBalonesCancha(cancha.id, balones.valor)
      : await actualizarCancha(cancha.id, nombre, balones.valor)

    setGuardando(false)

    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    setEditando(false)
    router.refresh()
  }

  function cancelar() {
    setEditando(false)
    setError(null)
    setErrorBalones(null)
    setNombre(cancha.nombre)
    setTextos(textosDeBalones(cancha.balones))
  }

  async function borrar() {
    if (!confirm(`¿Borrar la cancha "${cancha.nombre}"?`)) return
    const resultado = await borrarCancha(cancha.id, cancha.nombre)
    if (!resultado.ok) {
      setError(resultado.error)
      return
    }
    router.refresh()
  }

  if (editando) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-club bg-club/10 p-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${idPrefix}-nombre`} className="text-sm font-body font-medium text-ink">
            Nombre de la cancha
          </label>
          <input
            id={`${idPrefix}-nombre`}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoFocus={!soloBalones}
            disabled={soloBalones}
            className="h-11 w-full rounded-lg border border-line bg-surface px-3 text-sm font-body text-ink focus:border-club focus:outline-none disabled:opacity-50"
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-body font-semibold text-club">Balones asignados</legend>
          <CamposBalones
            idPrefix={idPrefix}
            textos={textos}
            onCambio={(tipo, texto) => setTextos({ ...textos, [tipo]: texto })}
            error={errorBalones ?? undefined}
          />
          <p className="text-xs font-body text-text-secondary">
            Es la cantidad que debería haber en la cancha, no el material disponible. Déjalo vacío si no está configurado.
          </p>
        </fieldset>

        {error && (
          <p role="alert" className="text-sm font-body text-danger">
            {error}
          </p>
        )}

        <div className="flex items-center gap-3">
          <button
            onClick={guardar}
            disabled={guardando}
            className="h-9 rounded-lg bg-club px-4 text-sm font-body font-medium text-white transition-colors hover:bg-club/90 disabled:opacity-50"
          >
            {guardando ? 'Guardando…' : 'Guardar'}
          </button>
          <button onClick={cancelar} className="text-sm font-body text-text-secondary hover:text-ink">
            Cancelar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="rounded-lg border border-line p-3">
      <div className="mb-1.5 flex items-start justify-between">
        <p className="text-sm font-medium">{cancha.nombre}</p>
        {!soloLectura && (
          <button
            onClick={borrar}
            className="shrink-0 text-xs text-text-secondary hover:text-danger"
            aria-label={`Borrar ${cancha.nombre}`}
            title="Borrar cancha"
          >
            ✕
          </button>
        )}
      </div>

      {!cancha.efectivamenteDisponible && (
        <div className="mb-1.5">
          <StatusBadge
            label={cancha.disponible ? 'Cerrado (pabellón)' : cancha.cierre_fecha_fin ? `Cerrado hasta ${cancha.cierre_fecha_fin}` : 'Cerrado'}
            tono="error"
          />
        </div>
      )}

      <section aria-label="Balones asignados" className="mt-2">
        <h4 className="mb-1 text-sm font-body font-semibold text-club">Balones asignados</h4>
        <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
          {TIPOS_BALON.map((tipo) => {
            const asignados = cancha.balones[tipo.id]
            const disponibles = cancha.disponibles[tipo.id]
            const faltan = asignados !== undefined && asignados > 0 && disponibles !== undefined && disponibles < asignados
            return (
              <li key={tipo.id} className="flex items-baseline justify-between gap-3 px-3 py-2 text-sm font-body">
                <span className="font-medium text-ink">{tipo.etiqueta}</span>
                {asignados === undefined ? (
                  <span className="text-text-secondary">Sin configurar</span>
                ) : (
                  <span className={faltan ? 'text-danger' : 'text-text-secondary'}>
                    {faltan && <TriangleAlert size={14} className="mr-1 inline align-[-2px]" aria-hidden="true" />}
                    {disponibles ?? asignados} disponibles <span className="text-text-secondary">(de {asignados})</span>
                    {faltan && <span className="font-medium"> · faltan {asignados - disponibles}</span>}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {error && <p className="mt-1 text-xs text-danger">{error}</p>}

      {soloLectura && soloBalones && (
        <div className="mt-2 flex items-center gap-3">
          <button onClick={() => setEditando(true)} className="text-xs font-medium text-club hover:underline">
            Editar balones
          </button>
        </div>
      )}

      {!soloLectura && (
        <div className="mt-2 flex items-center gap-3">
          <button onClick={() => setEditando(true)} className="text-xs font-medium text-club hover:underline">
            Editar
          </button>
          {cancha.disponible ? (
            <button onClick={() => setMostrandoCierre(true)} className="text-xs text-danger hover:underline">
              Marcar no disponible
            </button>
          ) : (
            <button onClick={reabrir} disabled={procesandoCierre} className="text-xs text-club hover:underline disabled:opacity-50">
              Reabrir
            </button>
          )}
        </div>
      )}

      {mostrandoCierre && (
        <FormularioCierre
          titulo={`Cerrar ${cancha.nombre}`}
          alConfirmar={(motivo, fechaFin) => cerrarCancha(cancha.id, motivo, fechaFin)}
          onExito={() => {
            setMostrandoCierre(false)
            router.refresh()
          }}
          onCerrar={() => setMostrandoCierre(false)}
        />
      )}
    </div>
  )
}
