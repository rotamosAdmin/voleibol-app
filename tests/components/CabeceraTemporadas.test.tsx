import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import CabeceraTemporadas from '@/app/admin/temporadas/CabeceraTemporadas'
import { activarTemporada, cerrarTemporada } from '@/app/admin/temporadas/actions'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'

const push = vi.fn()
const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
}))

vi.mock('@/app/admin/temporadas/actions', () => ({
  activarTemporada: vi.fn(),
  cerrarTemporada: vi.fn(),
  crearTemporada: vi.fn(),
  obtenerOrganizadoresParaNuevaTemporada: vi.fn().mockResolvedValue({ ok: true, catalogo: [], propuesta: [] }),
}))

const ACTIVA: TemporadaResumen = { id: 't-activa', nombre: '2025/2026', fecha_inicio: '2025-09-01', fecha_fin: '2026-08-31', activa: true, cerrada: false }
const SIGUIENTE: TemporadaResumen = { id: 't-siguiente', nombre: '2026/2027', fecha_inicio: '2026-09-01', fecha_fin: '2027-08-31', activa: false, cerrada: false }
const CERRADA: TemporadaResumen = { id: 't-cerrada', nombre: '2024/2025', fecha_inicio: '2024-09-01', fecha_fin: '2025-08-31', activa: false, cerrada: true }
const TODAS = [SIGUIENTE, ACTIVA, CERRADA]

beforeEach(() => {
  push.mockReset()
  refresh.mockReset()
  vi.mocked(activarTemporada).mockReset()
  vi.mocked(cerrarTemporada).mockReset()
})

describe('SelectorTemporada (feature #749)', () => {
  it('lista todas las temporadas con fechas e indica la activa y las cerradas', () => {
    render(<CabeceraTemporadas temporadas={TODAS} seleccionada={ACTIVA} />)

    expect(screen.getByRole('combobox', { name: 'Temporada' })).toHaveValue('t-activa')
    expect(screen.getByRole('option', { name: '2025/2026 · 01/09/2025 – 31/08/2026 (activa)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '2024/2025 · 01/09/2024 – 31/08/2025 (cerrada)' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: '2026/2027 · 01/09/2026 – 31/08/2027' })).toBeInTheDocument()
  })

  it('elegir otra temporada solo navega a su ficha: no la activa', async () => {
    const usuario = userEvent.setup()
    render(<CabeceraTemporadas temporadas={TODAS} seleccionada={ACTIVA} />)

    await usuario.selectOptions(screen.getByRole('combobox', { name: 'Temporada' }), 't-siguiente')

    expect(push).toHaveBeenCalledWith('/admin/temporadas/t-siguiente')
    expect(activarTemporada).not.toHaveBeenCalled()
  })
})

describe('MenuTemporada (feature #749)', () => {
  it('con la activa: Nueva y Cerrar, sin Activar', async () => {
    const usuario = userEvent.setup()
    render(<CabeceraTemporadas temporadas={TODAS} seleccionada={ACTIVA} />)
    await usuario.click(screen.getByRole('button', { name: 'Más opciones' }))

    expect(screen.getByRole('menuitem', { name: 'Nueva temporada' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Activar temporada' })).not.toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Cerrar temporada' })).toBeInTheDocument()
  })

  it('con una cerrada: solo Nueva temporada', async () => {
    const usuario = userEvent.setup()
    render(<CabeceraTemporadas temporadas={TODAS} seleccionada={CERRADA} />)
    await usuario.click(screen.getByRole('button', { name: 'Más opciones' }))

    expect(screen.getAllByRole('menuitem')).toHaveLength(1)
    expect(screen.getByRole('menuitem', { name: 'Nueva temporada' })).toBeInTheDocument()
  })

  it('con una inactiva: Activar pide confirmación y llama a activarTemporada', async () => {
    vi.mocked(activarTemporada).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    render(<CabeceraTemporadas temporadas={TODAS} seleccionada={SIGUIENTE} />)

    await usuario.click(screen.getByRole('button', { name: 'Más opciones' }))
    await usuario.click(screen.getByRole('menuitem', { name: 'Activar temporada' }))
    expect(activarTemporada).not.toHaveBeenCalled()

    await usuario.click(screen.getByRole('button', { name: 'Activar temporada' }))

    expect(activarTemporada).toHaveBeenCalledWith('t-siguiente')
    expect(refresh).toHaveBeenCalled()
  })

  it('Cerrar temporada abre la confirmación y llama a cerrarTemporada', async () => {
    vi.mocked(cerrarTemporada).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    render(<CabeceraTemporadas temporadas={TODAS} seleccionada={ACTIVA} />)

    await usuario.click(screen.getByRole('button', { name: 'Más opciones' }))
    await usuario.click(screen.getByRole('menuitem', { name: 'Cerrar temporada' }))
    await usuario.click(screen.getByRole('button', { name: 'Cerrar temporada' }))

    expect(cerrarTemporada).toHaveBeenCalledWith('t-activa')
  })

  it('Nueva temporada abre el formulario de alta en un modal', async () => {
    const usuario = userEvent.setup()
    render(<CabeceraTemporadas temporadas={TODAS} seleccionada={ACTIVA} />)

    await usuario.click(screen.getByRole('button', { name: 'Más opciones' }))
    await usuario.click(screen.getByRole('menuitem', { name: 'Nueva temporada' }))

    expect(screen.getByRole('dialog', { name: 'Nueva temporada' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear temporada' })).toBeInTheDocument()
  })
})
