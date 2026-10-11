import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PartidosDeTemporada, { fechaTexto, type PartidoRow, type EquipoOpcion } from '@/app/admin/temporadas/[id]/PartidosDeTemporada'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}))

// Sin relación con lo que se prueba aquí (filtros/estados vacíos de la
// sección) — se mockean para no arrastrar sus Server Actions, mismo
// criterio que OperacionesExplorer.test.tsx con ModalOperacion.
vi.mock('@/app/admin/temporadas/[id]/FormularioPartido', () => ({ default: () => <p>formulario-nuevo-partido</p> }))
vi.mock('@/app/admin/temporadas/[id]/ModalPartido', () => ({ default: () => <p>modal-partido</p> }))

// FilterBar (docs/DESIGN.md) etiqueta sus selects con un <span>, no un
// <label htmlFor>, así que no son accesibles por getByLabelText — mismo
// helper que PersonasExplorer.test.tsx.
function selectDeFiltro(etiqueta: string): HTMLSelectElement {
  const candidato = screen.getAllByText(etiqueta).find((el) => el.tagName === 'SPAN')
  const select = candidato?.parentElement?.querySelector('select')
  if (!select) throw new Error(`No se encontró el filtro "${etiqueta}"`)
  return select as HTMLSelectElement
}

const EQUIPO_A: EquipoOpcion = { id: 'equipo-a', nombre: 'Infantil A', entrenadorPrincipalId: null }
const EQUIPO_B: EquipoOpcion = { id: 'equipo-b', nombre: 'Cadete B', entrenadorPrincipalId: null }

const PARTIDO_PENDIENTE: PartidoRow = {
  id: 'partido-1',
  equipoId: EQUIPO_A.id,
  equipoNombre: EQUIPO_A.nombre,
  rival: 'Club Rival',
  fechaHora: '2030-10-05T18:00:00+02:00',
  fechaPorConfirmar: false,
  esLocal: false,
  canchaId: null,
  canchaNombre: null,
  pabellonNombre: null,
  lugar: 'Pabellón del rival',
  direccion: null,
  jornada: 'Jornada 3',
  competicion: 'Liga autonómica',
  entrenadorId: null,
  entrenadorNombre: null,
  estado: 'pendiente_programacion',
}

const PARTIDO_CANCELADO: PartidoRow = {
  ...PARTIDO_PENDIENTE,
  id: 'partido-2',
  equipoId: EQUIPO_B.id,
  equipoNombre: EQUIPO_B.nombre,
  rival: 'Otro Rival',
  estado: 'cancelado',
}

describe('PartidosDeTemporada (issue #346)', () => {
  it('sin equipos en la temporada, muestra el estado vacío sin botón de alta', () => {
    render(<PartidosDeTemporada partidos={[]} equipos={[]} entrenadores={[]} pabellones={[]} temporadaCerrada={false} />)

    expect(screen.getByText(/todavía no tiene ningún equipo/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nuevo partido/i })).not.toBeInTheDocument()
  })

  it('issue #361: con la temporada cerrada, no ofrece el botón de alta aunque haya equipos', () => {
    render(<PartidosDeTemporada partidos={[]} equipos={[EQUIPO_A]} entrenadores={[]} pabellones={[]} temporadaCerrada={true} />)

    expect(screen.queryByRole('button', { name: /Nuevo partido/i })).not.toBeInTheDocument()
  })

  it('con equipos pero sin partidos, ofrece el botón de alta y abre el formulario', async () => {
    const usuario = userEvent.setup()
    render(<PartidosDeTemporada partidos={[]} equipos={[EQUIPO_A]} entrenadores={[]} pabellones={[]} temporadaCerrada={false} />)

    expect(screen.getByText(/todavía no hay ningún partido programado/i)).toBeInTheDocument()

    await usuario.click(screen.getAllByRole('button', { name: /Nuevo partido/i })[0])
    expect(screen.getByText('formulario-nuevo-partido')).toBeInTheDocument()
  })

  it('filtra por equipo y por estado', async () => {
    const usuario = userEvent.setup()
    render(
      <PartidosDeTemporada
        partidos={[PARTIDO_PENDIENTE, PARTIDO_CANCELADO]}
        equipos={[EQUIPO_A, EQUIPO_B]}
        entrenadores={[]}
        pabellones={[]}
        temporadaCerrada={false}
      />
    )

    expect(screen.getByText('Club Rival')).toBeInTheDocument()
    expect(screen.getByText('Otro Rival')).toBeInTheDocument()

    await usuario.selectOptions(selectDeFiltro('Equipo'), EQUIPO_A.id)
    expect(screen.getByText('Club Rival')).toBeInTheDocument()
    expect(screen.queryByText('Otro Rival')).not.toBeInTheDocument()

    await usuario.selectOptions(selectDeFiltro('Equipo'), 'todos')
    await usuario.selectOptions(selectDeFiltro('Estado'), 'cancelado')
    expect(screen.queryByText('Club Rival')).not.toBeInTheDocument()
    expect(screen.getByText('Otro Rival')).toBeInTheDocument()
  })

  it('abre el detalle de un partido al pulsar la acción de la fila', async () => {
    const usuario = userEvent.setup()
    render(<PartidosDeTemporada partidos={[PARTIDO_PENDIENTE]} equipos={[EQUIPO_A]} entrenadores={[]} pabellones={[]} temporadaCerrada={false} />)

    // DataTable monta a la vez la fila de escritorio y la tarjeta móvil
    // (oculta por CSS, no por el DOM) — ambas traen su propio botón.
    await usuario.click(screen.getAllByRole('button', { name: /Gestionar partido/i })[0])
    expect(screen.getByText('modal-partido')).toBeInTheDocument()
  })

  it('fechaTexto: sin programar, la fecha de su jornada y "Fecha y hora por confirmar" (feature #743)', () => {
    expect(fechaTexto({ fechaHora: '2031-10-11T22:00:00.000Z', fechaPorConfirmar: true })).toBe('12/10/2031 · Fecha y hora por confirmar')
    expect(fechaTexto({ fechaHora: '2031-10-12T16:30:00.000Z', fechaPorConfirmar: false })).toBe('12/10/2031, 18:30')
  })
})
