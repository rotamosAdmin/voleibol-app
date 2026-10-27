import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import ModalConflictoEntrenadorHabitual from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalConflictoEntrenadorHabitual'
import ModalEntrenadorFusion from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalEntrenadorFusion'
import ModalFusionCanchas from '@/app/admin/temporadas/[id]/equipos/[equipoId]/ModalFusionCanchas'
import FormularioCierre from '@/app/admin/pabellones/FormularioCierre'
import SelectorDireccionFederacion from '@/app/admin/pabellones/SelectorDireccionFederacion'
import ModalDatosClub from '@/app/admin/ajustes/identidad/ModalDatosClub'
import ModalImportarConfiguracion from '@/app/admin/ajustes/identidad/ModalImportarConfiguracion'
import type { DatosIdentidadClub } from '@/lib/identidadClub'

vi.mock('@/app/admin/pabellones/actions', () => ({
  obtenerPabellonesExternos: vi.fn(),
}))

// Feature #782 (tanda 6): la `X` de esquina cierra estos modales por el mismo
// camino que su «Cancelar» (en los de decisión, la decisión de cancelar).
function pulsarX() {
  // La `X` es lo primero del panel; el propio modal puede tener además un «Cerrar».
  fireEvent.click(screen.getAllByRole('button', { name: 'Cerrar' })[0])
}

const DATOS_CLUB: DatosIdentidadClub = {
  nombre: 'Club Voleibol',
  nombreCorto: 'CV',
  nombreApp: null,
  subtitulo: null,
  ciudad: null,
  emailContacto: null,
  telefono: null,
  web: null,
  descripcion: null,
  cif: null,
  numeroRegistro: null,
  fechaConstitucion: null,
  redInstagram: null,
  redX: null,
  redFacebook: null,
  redYoutube: null,
}

describe('Tanda 6 de la X de cerrar (#782)', () => {
  it('ModalConflictoEntrenadorHabitual: la X decide no aplicar, como «Cancelar»', () => {
    const onDecision = vi.fn()
    render(<ModalConflictoEntrenadorHabitual nombreActual="Marta Ruiz" onDecision={onDecision} />)
    pulsarX()
    expect(onDecision).toHaveBeenCalledWith({ aplicar: false })
  })

  it('ModalEntrenadorFusion: la X cancela la fusión', () => {
    const onDecision = vi.fn()
    render(
      <ModalEntrenadorFusion
        propuesta={{ horarioParejaId: 'h2', entrenadorActualId: 'e1', entrenadorParejaId: 'e2' }}
        equipo={{ entrenador_principal_id: 'e1', entrenador_secundario_id: 'e2' }}
        entrenadores={[
          { id: 'e1', nombre: 'Marta Ruiz' },
          { id: 'e2', nombre: 'Luis Gil' },
        ]}
        onDecision={onDecision}
      />
    )
    pulsarX()
    expect(onDecision).toHaveBeenCalledWith(null)
  })

  it('ModalFusionCanchas: la X decide cancelar', () => {
    const onDecision = vi.fn()
    render(<ModalFusionCanchas propuesta={{ horarioParejaId: 'h2', diaSemana: 2, horaInicio: '18:00:00' }} onDecision={onDecision} />)
    pulsarX()
    expect(onDecision).toHaveBeenCalledWith({ decision: 'cancelar' })
  })

  it('FormularioCierre', () => {
    const onCerrar = vi.fn()
    render(<FormularioCierre titulo="Cerrar pabellón" alConfirmar={vi.fn()} onExito={vi.fn()} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('SelectorDireccionFederacion', () => {
    const onCerrar = vi.fn()
    render(
      <SelectorDireccionFederacion
        proveedores={[{ id: 'p1', code: 'fmvb', nombre: 'FMVB' }]}
        onSeleccionado={vi.fn()}
        onCerrar={onCerrar}
      />
    )
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('ModalDatosClub', () => {
    const onCerrar = vi.fn()
    render(<ModalDatosClub datos={DATOS_CLUB} onAplicar={vi.fn()} onCerrar={onCerrar} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
  })

  it('ModalImportarConfiguracion: cierra con la X, pero no mientras aplica', () => {
    const onCerrar = vi.fn()
    const props = {
      nombreArchivo: 'configuracion.json',
      estado: { tipo: 'error' as const, error: 'Archivo no válido', errores: [] },
      errorAplicar: null,
      onAplicar: vi.fn(),
      onCerrar,
    }
    const { unmount } = render(<ModalImportarConfiguracion {...props} aplicando={false} />)
    pulsarX()
    expect(onCerrar).toHaveBeenCalledTimes(1)
    unmount()

    onCerrar.mockClear()
    render(<ModalImportarConfiguracion {...props} aplicando />)
    pulsarX()
    expect(onCerrar).not.toHaveBeenCalled()
  })
})
