'use client'

import { useState } from 'react'
import Modal from '@/components/ui/Modal'
import FormField from '@/components/ui/FormField'
import PrimaryButton from '@/components/ui/PrimaryButton'
import SecondaryButton from '@/components/ui/SecondaryButton'
import StatusBadge from '@/components/ui/StatusBadge'
import CamposPartido from './CamposPartido'
import BloqueResultadoManual from './BloqueResultadoManual'
import { useFormularioPartido } from '@/lib/partidos/useFormularioPartido'
import { ESTADOS_PARTIDO, ETIQUETA_ESTADO_PARTIDO, TONO_ESTADO_PARTIDO } from '@/lib/estadosPartido'
import {
  textoFechaPartido,
  type AccionesGestionPartidos,
  type PartidoEditable,
  type EquipoOpcion,
  type EntrenadorOpcion,
  type PabellonOpcion,
} from '@/lib/partidos/gestionPartidos'
import { useZonaClub } from '@/components/ProveedorZonaClub'
import { CampoSelect } from '@/components/ui/Campo'

type ModalPartidoProps = {
  partido: PartidoEditable
  /** Feature #755: por props, ver `AccionesGestionPartidos`. */
  acciones: Pick<AccionesGestionPartidos, 'actualizar' | 'cambiarEstado' | 'comprobarConflicto' | 'guardarResultado' | 'quitarResultado'>
  equipos: EquipoOpcion[]
  entrenadores: EntrenadorOpcion[]
  pabellones: PabellonOpcion[]
  onCerrar: () => void
  onGuardado: () => void
}

/**
 * Detalle, edición y cambio de estado de un partido existente (issue #346)
 * — mismo criterio que `ModalOperacion`: un único sitio, con el cambio de
 * estado (incluida la gestión de aplazamiento) como acción separada de la
 * edición de campos, cada una con su propio guardado. Feature #755: se abre
 * desde «Gestionar partido» del detalle de un partido en el módulo Partidos
 * de Administración (antes, desde la ficha de la temporada). Feature #799:
 * con el bloque «Resultado» (`BloqueResultadoManual`) en partidos ya
 * empezados.
 */
export default function ModalPartido({ partido, acciones, equipos, entrenadores, pabellones, onCerrar, onGuardado }: ModalPartidoProps) {
  const zona = useZonaClub()
  const formulario = useFormularioPartido({
    equipos,
    pabellones,
    comprobarConflicto: acciones.comprobarConflicto,
    partido,
    textoConfirmar: 'guardar igualmente',
    enviar: (datos) => acciones.actualizar(partido.id, datos),
    alTerminar: onGuardado,
  })

  // Feature #799: el bloque «Resultado», solo si el partido ya ha empezado.
  const [empezado] = useState(() => new Date(partido.fechaHora).getTime() <= Date.now())

  const [nuevoEstado, setNuevoEstado] = useState(partido.estado)
  const [errorEstado, setErrorEstado] = useState<string | null>(null)
  const [cambiandoEstado, setCambiandoEstado] = useState(false)

  async function guardarEstado() {
    setCambiandoEstado(true)
    setErrorEstado(null)
    const resultado = await acciones.cambiarEstado(partido.id, nuevoEstado)
    setCambiandoEstado(false)

    if (!resultado.ok) {
      setErrorEstado(resultado.error)
      return
    }
    onGuardado()
  }

  return (
    <>
    <Modal titulo="Gestionar partido" onCerrar={onCerrar} conCerrar>
      <div className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={ETIQUETA_ESTADO_PARTIDO[partido.estado] ?? partido.estado} tono={TONO_ESTADO_PARTIDO[partido.estado] ?? 'neutral'} />
          <span className="font-body text-sm text-text-secondary">{textoFechaPartido(partido, zona)}</span>
        </div>

        <div className="flex flex-col gap-3 border-b border-line pb-4">
          <FormField label="Estado" htmlFor="partido-estado">
            <CampoSelect
              id="partido-estado"
              value={nuevoEstado}
              onChange={(e) => setNuevoEstado(e.target.value)}
            >
              {ESTADOS_PARTIDO.map((estado) => (
                <option key={estado} value={estado}>
                  {ETIQUETA_ESTADO_PARTIDO[estado]}
                </option>
              ))}
            </CampoSelect>
          </FormField>
          {errorEstado && <p className="text-sm font-body text-danger">{errorEstado}</p>}
          <SecondaryButton type="button" onClick={guardarEstado} disabled={cambiandoEstado || nuevoEstado === partido.estado} className="self-end">
            {cambiandoEstado ? 'Cambiando…' : 'Cambiar estado'}
          </SecondaryButton>
        </div>

        {empezado && (
          <BloqueResultadoManual
            partido={partido}
            equipoNombre={equipos.find((e) => e.id === partido.equipoId)?.nombre ?? 'Mi equipo'}
            acciones={acciones}
            onGuardado={onGuardado}
          />
        )}

        <form onSubmit={formulario.enviarFormulario} className="flex flex-col gap-3">
          <CamposPartido formulario={formulario} equipos={equipos} entrenadores={entrenadores} pabellones={pabellones} idPrefix="editar-partido-" />

          {formulario.error && <p className="text-sm font-body text-danger">{formulario.error}</p>}

          <div className="flex justify-end gap-2">
            <SecondaryButton type="button" onClick={onCerrar} disabled={formulario.guardando}>
              Cerrar
            </SecondaryButton>
            <PrimaryButton type="submit" disabled={formulario.guardando}>
              {formulario.guardando ? 'Guardando…' : 'Guardar'}
            </PrimaryButton>
          </div>
        </form>
      </div>
    </Modal>
    {formulario.modalConfirmacion}
    </>
  )
}
