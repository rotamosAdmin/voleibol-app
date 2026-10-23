'use client'

import PrimaryButton from '@/components/ui/PrimaryButton'
import CamposPartido from './CamposPartido'
import { useFormularioPartido } from '@/lib/partidos/useFormularioPartido'
import type { AccionesGestionPartidos, EquipoOpcion, EntrenadorOpcion, PabellonOpcion } from '@/lib/partidos/gestionPartidos'

type FormularioPartidoProps = {
  /** Feature #755: por props, ver `AccionesGestionPartidos`. */
  acciones: Pick<AccionesGestionPartidos, 'crear' | 'comprobarConflicto'>
  equipos: EquipoOpcion[]
  entrenadores: EntrenadorOpcion[]
  pabellones: PabellonOpcion[]
  onCreado: () => void
}

/**
 * Alta de partido (issue #346) — campos fijados por la issue: equipo, rival,
 * fecha/hora, local/visitante (pabellón+cancha o lugar libre), jornada,
 * competición, entrenador. Sin campos de balones: esos son operativos del
 * día del partido (#347, entrenador), no de esta alta administrativa.
 * Feature #755: se abre desde «Nuevo partido» del módulo Partidos de
 * Administración (antes, desde la ficha de la temporada). Los campos y la
 * lógica son los de `ModalPartido` (techdebt #908).
 */
export default function FormularioPartido({ acciones, equipos, entrenadores, pabellones, onCreado }: FormularioPartidoProps) {
  const formulario = useFormularioPartido({
    equipos,
    pabellones,
    comprobarConflicto: acciones.comprobarConflicto,
    textoConfirmar: 'crear igualmente el partido',
    enviar: acciones.crear,
    alTerminar: onCreado,
  })

  return (
    <>
    <form onSubmit={formulario.enviarFormulario} className="flex max-h-[75vh] flex-col gap-3 overflow-y-auto pr-1">
      <CamposPartido formulario={formulario} equipos={equipos} entrenadores={entrenadores} pabellones={pabellones} idPrefix="partido-" conAyudas />

      {formulario.error && <p className="text-sm font-body text-danger">{formulario.error}</p>}

      <PrimaryButton type="submit" tono="accion" disabled={formulario.guardando} className="self-end">
        {formulario.guardando ? 'Creando…' : 'Crear partido'}
      </PrimaryButton>
    </form>
    {formulario.modalConfirmacion}
    </>
  )
}
