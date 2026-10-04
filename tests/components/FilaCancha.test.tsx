import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FilaCancha from '@/app/admin/pabellones/FilaCancha'
import { actualizarBalonesCancha, actualizarCancha, borrarCancha, cerrarCancha, reabrirCancha } from '@/app/admin/pabellones/actions'
import { inputJuntoAEtiqueta, textareaJuntoAEtiqueta } from './helpers/porEtiqueta'

// Migrado a Server Action en la techdebt #118: el componente llama a
// actualizarCancha()/borrarCancha() (app/admin/pabellones/actions.ts) en vez
// de al SDK de Supabase directamente.

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/pabellones/actions', () => ({
  actualizarBalonesCancha: vi.fn(),
  actualizarCancha: vi.fn(),
  borrarCancha: vi.fn(),
  cerrarCancha: vi.fn(),
  reabrirCancha: vi.fn(),
}))

function crearCancha(overrides: Partial<{
  id: string
  nombre: string
  balones_v4000: number
  balones_v5000: number
  disponiblesV4000: number
  disponiblesV5000: number
  disponible: boolean
  cierre_fecha_fin: string | null
  efectivamenteDisponible: boolean
}> = {}) {
  return {
    id: 'cancha-1',
    nombre: 'Pista 1',
    balones_v4000: 10,
    balones_v5000: 0,
    disponiblesV4000: 8,
    disponiblesV5000: 0,
    disponible: true,
    cierre_fecha_fin: null,
    efectivamenteDisponible: true,
    ...overrides,
  }
}

describe('FilaCancha', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(actualizarCancha).mockReset()
    vi.mocked(borrarCancha).mockReset()
    vi.mocked(cerrarCancha).mockReset()
    vi.mocked(reabrirCancha).mockReset()
  })

  it('muestra el bloque V5000 solo si balones_v5000 > 0', () => {
    const { rerender } = render(<FilaCancha cancha={crearCancha()} />)
    expect(screen.queryByText(/V5000:/)).not.toBeInTheDocument()

    rerender(<FilaCancha cancha={crearCancha({ balones_v5000: 5, disponiblesV5000: 5 })} />)
    expect(screen.getByText(/V5000:/)).toBeInTheDocument()
  })

  it('guardar sin nombre: muestra el error y no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.clear(inputJuntoAEtiqueta('Nombre de la cancha'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Ponle un nombre a la cancha.')).toBeInTheDocument()
    expect(actualizarCancha).not.toHaveBeenCalled()
  })

  it('guardar correcto: llama a actualizarCancha tratando valores no numéricos como 0', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarCancha).mockResolvedValue({ ok: true })
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.clear(inputJuntoAEtiqueta('Balones V4000'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    await screen.findByRole('button', { name: 'Editar' })
    expect(routerRefresh).toHaveBeenCalled()
    expect(actualizarCancha).toHaveBeenCalledWith('cancha-1', 'Pista 1', 0, 0)
  })

  it('"Cancelar" revierte los campos al valor original de la prop', async () => {
    const usuario = userEvent.setup()
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const inputNombre = inputJuntoAEtiqueta('Nombre de la cancha')
    await usuario.clear(inputNombre)
    await usuario.type(inputNombre, 'Otro nombre')
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByText('Pista 1')).toBeInTheDocument()
    expect(actualizarCancha).not.toHaveBeenCalled()
  })

  it('borrar sin confirmar: no llama a la Server Action', async () => {
    const usuario = userEvent.setup()
    vi.stubGlobal('confirm', vi.fn(() => false))
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Borrar Pista 1' }))

    expect(borrarCancha).not.toHaveBeenCalled()
    expect(routerRefresh).not.toHaveBeenCalled()
  })

  it('cerrar con motivo: llama a cerrarCancha(id, motivo, fechaFin) y refresca', async () => {
    const usuario = userEvent.setup()
    vi.mocked(cerrarCancha).mockResolvedValue({ ok: true })
    render(<FilaCancha cancha={crearCancha()} />)

    await usuario.click(screen.getByRole('button', { name: 'Marcar no disponible' }))
    const dialogo = screen.getByRole('dialog')
    await usuario.type(textareaJuntoAEtiqueta('Motivo del cierre'), 'Suelo dañado')
    await usuario.click(within(dialogo).getByRole('button', { name: 'Marcar no disponible' }))

    expect(routerRefresh).toHaveBeenCalled()
    expect(cerrarCancha).toHaveBeenCalledWith('cancha-1', 'Suelo dañado', null)
  })

  it('cerrada por sí misma: badge propio y botón "Reabrir", que llama a reabrirCancha(id)', async () => {
    const usuario = userEvent.setup()
    vi.mocked(reabrirCancha).mockResolvedValue({ ok: true })
    render(
      <FilaCancha
        cancha={crearCancha({ disponible: false, cierre_fecha_fin: '2026-12-01', efectivamenteDisponible: false })}
      />
    )

    expect(screen.getByText('Cerrado hasta 2026-12-01')).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: 'Reabrir' }))

    expect(routerRefresh).toHaveBeenCalled()
    expect(reabrirCancha).toHaveBeenCalledWith('cancha-1')
  })

  it('cerrada por herencia del pabellón (ella misma sigue disponible): badge "Cerrado (pabellón)" y sigue ofreciendo "Marcar no disponible"', () => {
    render(<FilaCancha cancha={crearCancha({ disponible: true, efectivamenteDisponible: false })} />)

    expect(screen.getByText('Cerrado (pabellón)')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Marcar no disponible' })).toBeInTheDocument()
  })
})

describe('FilaCancha en solo lectura (feature #603)', () => {
  it('muestra los balones sin botones de editar, cerrar ni borrar', () => {
    render(<FilaCancha cancha={crearCancha()} soloLectura />)

    expect(screen.getByText('Pista 1')).toBeInTheDocument()
    expect(screen.getByText(/V4000: 8 disponibles/)).toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('FilaCancha solo balones (feature #604)', () => {
  it('solo ofrece "Editar balones", con el nombre bloqueado, y guarda con actualizarBalonesCancha', async () => {
    vi.mocked(actualizarBalonesCancha).mockReset().mockResolvedValue({ ok: true })
    vi.mocked(actualizarCancha).mockReset()
    const usuario = userEvent.setup()
    render(<FilaCancha cancha={crearCancha()} soloLectura soloBalones />)

    expect(screen.getAllByRole('button')).toHaveLength(1)
    await usuario.click(screen.getByRole('button', { name: 'Editar balones' }))

    expect(inputJuntoAEtiqueta('Nombre de la cancha')).toBeDisabled()
    await usuario.clear(inputJuntoAEtiqueta('Balones V4000'))
    await usuario.type(inputJuntoAEtiqueta('Balones V4000'), '12')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarBalonesCancha).toHaveBeenCalledWith('cancha-1', 12, 0)
    expect(actualizarCancha).not.toHaveBeenCalled()
  })
})
