import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ExploradorCatalogoCompleto from '@/app/admin/temporadas/[id]/ExploradorCatalogoCompleto'
import { explorarCatalogoAction, buscarCompeticionPorIdAction } from '@/app/admin/temporadas/competicionesCatalogoActions'

// Issue #524: exploración en cascada del catálogo COMPLETO de un proveedor
// (Tipo → Competición → División → Fase → Grupo) — vía de escape cuando
// "Actualizar catálogo" (limitado a lo descubierto para el club) no trae una
// competición que el club sí tiene de verdad. El usuario no escribe ningún
// id: solo elige de listas cortas, un nivel a la vez.

vi.mock('@/app/admin/temporadas/competicionesCatalogoActions', () => ({
  explorarCatalogoAction: vi.fn(),
  buscarCompeticionPorIdAction: vi.fn(),
}))

const PROVEEDOR_ID = 'prov-fmvb'

const TIPOS = [
  { id: '1', nombre: 'Federadas' },
  { id: '19', nombre: 'Copa CAM' },
]
const COMPETICIONES = [{ id: '24679', nombre: 'SENIOR MASCULINO' }]
const DIVISIONES = [{ id: '23529', nombre: '1ª DIVISIÓN AUT. PREFERENTE' }]
const FASES = [{ id: '14937', nombre: 'Fase Regular' }]
const GRUPOS = [{ id: '33969', nombre: 'UNICO' }]

function mockearNiveles() {
  vi.mocked(explorarCatalogoAction).mockImplementation(async (_proveedorId, nivel) => {
    switch (nivel) {
      case 'tipos':
        return { ok: true, opciones: TIPOS }
      case 'competiciones':
        return { ok: true, opciones: COMPETICIONES }
      case 'divisiones':
        return { ok: true, opciones: DIVISIONES }
      case 'fases':
        return { ok: true, opciones: FASES }
      case 'grupos':
        return { ok: true, opciones: GRUPOS }
    }
  })
}

describe('ExploradorCatalogoCompleto (issue #524)', () => {
  beforeEach(() => {
    vi.mocked(explorarCatalogoAction).mockReset()
    vi.mocked(buscarCompeticionPorIdAction).mockReset()
  })

  it('carga los tipos al montar', async () => {
    mockearNiveles()
    render(<ExploradorCatalogoCompleto proveedorId={PROVEEDOR_ID} onEncontrada={vi.fn()} onCancelar={vi.fn()} />)

    await waitFor(() => expect(explorarCatalogoAction).toHaveBeenCalledWith(PROVEEDOR_ID, 'tipos', ''))
    expect(await screen.findByRole('option', { name: 'Federadas' })).toBeInTheDocument()
    // Los niveles siguientes no aparecen hasta elegir el anterior.
    expect(screen.queryByLabelText('Competición')).not.toBeInTheDocument()
  })

  it('muestra "Cargando…" mientras llegan los tipos y lo quita al recibirlos (techdebt #760)', async () => {
    let responder: (valor: { ok: true; opciones: typeof TIPOS }) => void = () => {}
    vi.mocked(explorarCatalogoAction).mockReturnValueOnce(new Promise((resolve) => { responder = resolve }))
    render(<ExploradorCatalogoCompleto proveedorId={PROVEEDOR_ID} onEncontrada={vi.fn()} onCancelar={vi.fn()} />)

    expect(screen.getByText('Cargando…')).toBeInTheDocument()
    responder({ ok: true, opciones: TIPOS })
    expect(await screen.findByRole('option', { name: 'Federadas' })).toBeInTheDocument()
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument()
  })

  it('cada nivel se revela y se carga solo tras elegir el anterior, hasta llegar a Grupo', async () => {
    const usuario = userEvent.setup()
    mockearNiveles()
    render(<ExploradorCatalogoCompleto proveedorId={PROVEEDOR_ID} onEncontrada={vi.fn()} onCancelar={vi.fn()} />)

    await screen.findByRole('option', { name: 'Federadas' })
    await usuario.selectOptions(screen.getByLabelText('Tipo'), '1')
    await waitFor(() => expect(explorarCatalogoAction).toHaveBeenCalledWith(PROVEEDOR_ID, 'competiciones', '1'))
    await screen.findByLabelText('Competición')

    await usuario.selectOptions(screen.getByLabelText('Competición'), '24679')
    await waitFor(() => expect(explorarCatalogoAction).toHaveBeenCalledWith(PROVEEDOR_ID, 'divisiones', '24679'))
    await screen.findByLabelText('División')

    await usuario.selectOptions(screen.getByLabelText('División'), '23529')
    await waitFor(() => expect(explorarCatalogoAction).toHaveBeenCalledWith(PROVEEDOR_ID, 'fases', '23529'))
    await screen.findByLabelText('Fase')

    await usuario.selectOptions(screen.getByLabelText('Fase'), '14937')
    await waitFor(() => expect(explorarCatalogoAction).toHaveBeenCalledWith(PROVEEDOR_ID, 'grupos', '14937'))
    expect(await screen.findByLabelText('Grupo')).toBeInTheDocument()
  })

  it('al elegir el grupo final, lo resuelve con buscarCompeticionPorIdAction y avisa con onEncontrada', async () => {
    const usuario = userEvent.setup()
    const onEncontrada = vi.fn()
    mockearNiveles()
    const encontrada = {
      externalId: '33969',
      temporadaExterna: '2026-2027',
      categoria: 'senior',
      genero: 'masculino',
      division: '1ª DIVISIÓN AUT. PREFERENTE',
      grupo: 'UNICO',
      tipoCompeticion: 'Federadas',
    }
    vi.mocked(buscarCompeticionPorIdAction).mockResolvedValue({ ok: true, competicion: encontrada })

    render(<ExploradorCatalogoCompleto proveedorId={PROVEEDOR_ID} onEncontrada={onEncontrada} onCancelar={vi.fn()} />)

    await screen.findByRole('option', { name: 'Federadas' })
    await usuario.selectOptions(screen.getByLabelText('Tipo'), '1')
    await screen.findByLabelText('Competición')
    await usuario.selectOptions(screen.getByLabelText('Competición'), '24679')
    await screen.findByLabelText('División')
    await usuario.selectOptions(screen.getByLabelText('División'), '23529')
    await screen.findByLabelText('Fase')
    await usuario.selectOptions(screen.getByLabelText('Fase'), '14937')
    await screen.findByLabelText('Grupo')
    await usuario.selectOptions(screen.getByLabelText('Grupo'), '33969')

    await waitFor(() => expect(buscarCompeticionPorIdAction).toHaveBeenCalledWith(PROVEEDOR_ID, '33969'))
    await waitFor(() => expect(onEncontrada).toHaveBeenCalledWith(encontrada))
  })

  it('muestra un error si un nivel intermedio falla al cargar', async () => {
    vi.mocked(explorarCatalogoAction).mockResolvedValueOnce({ ok: false, error: 'No se ha podido explorar el catálogo: FMVB respondió 500' })
    render(<ExploradorCatalogoCompleto proveedorId={PROVEEDOR_ID} onEncontrada={vi.fn()} onCancelar={vi.fn()} />)

    expect(await screen.findByText(/FMVB respondió 500/)).toBeInTheDocument()
  })

  it('muestra un error si no se puede resolver el grupo elegido', async () => {
    const usuario = userEvent.setup()
    mockearNiveles()
    vi.mocked(buscarCompeticionPorIdAction).mockResolvedValue({ ok: false, error: 'No se ha encontrado ninguna competición con ese id.' })

    render(<ExploradorCatalogoCompleto proveedorId={PROVEEDOR_ID} onEncontrada={vi.fn()} onCancelar={vi.fn()} />)

    await screen.findByRole('option', { name: 'Federadas' })
    await usuario.selectOptions(screen.getByLabelText('Tipo'), '1')
    await screen.findByLabelText('Competición')
    await usuario.selectOptions(screen.getByLabelText('Competición'), '24679')
    await screen.findByLabelText('División')
    await usuario.selectOptions(screen.getByLabelText('División'), '23529')
    await screen.findByLabelText('Fase')
    await usuario.selectOptions(screen.getByLabelText('Fase'), '14937')
    await screen.findByLabelText('Grupo')
    await usuario.selectOptions(screen.getByLabelText('Grupo'), '33969')

    expect(await screen.findByText('No se ha encontrado ninguna competición con ese id.')).toBeInTheDocument()
  })

  it('el botón Cancelar llama a onCancelar', async () => {
    const usuario = userEvent.setup()
    const onCancelar = vi.fn()
    mockearNiveles()
    render(<ExploradorCatalogoCompleto proveedorId={PROVEEDOR_ID} onEncontrada={vi.fn()} onCancelar={onCancelar} />)

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(onCancelar).toHaveBeenCalled()
  })
})
