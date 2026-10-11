import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ConfiguracionTemporada from '@/app/admin/temporadas/[id]/ConfiguracionTemporada'
import { actualizarTemporada } from '@/app/admin/temporadas/actions'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh, push: vi.fn() }),
}))

vi.mock('@/app/admin/temporadas/actions', () => ({
  actualizarTemporada: vi.fn(),
}))

const TEMPORADA: TemporadaResumen = {
  id: 'temporada-1',
  nombre: 'Temporada 2025/2026',
  fecha_inicio: '2025-09-01',
  fecha_fin: '2026-08-31',
  activa: true,
  cerrada: false,
}

beforeEach(() => {
  vi.mocked(actualizarTemporada).mockReset()
  refresh.mockReset()
})

describe('ConfiguracionTemporada (feature #749)', () => {
  it('muestra los datos generales en solo lectura, con las fechas en dd/mm/aaaa', () => {
    render(<ConfiguracionTemporada temporada={TEMPORADA} />)

    expect(screen.getByLabelText('Nombre de la temporada')).toHaveValue('Temporada 2025/2026')
    expect(screen.getByLabelText('Nombre de la temporada')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('01/09/2025')
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('31/08/2026')
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })

  it('«Editar» habilita los campos y «Cancelar» descarta los cambios', async () => {
    const usuario = userEvent.setup()
    render(<ConfiguracionTemporada temporada={TEMPORADA} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const nombre = screen.getByLabelText('Nombre de la temporada')
    expect(nombre).not.toHaveAttribute('readonly')
    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('2025-09-01')

    await usuario.clear(nombre)
    await usuario.type(nombre, 'Otra')
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByLabelText('Nombre de la temporada')).toHaveValue('Temporada 2025/2026')
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
  })

  it('valida junto al campo y no llama al servidor: fin anterior al inicio, nombre vacío', async () => {
    const usuario = userEvent.setup()
    render(<ConfiguracionTemporada temporada={TEMPORADA} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.clear(screen.getByLabelText('Nombre de la temporada'))
    const fin = screen.getByLabelText('Fecha de fin')
    await usuario.clear(fin)
    await usuario.type(fin, '2025-08-01')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('Indica el nombre de la temporada.')).toBeInTheDocument()
    expect(screen.getByText('La fecha de fin no puede ser anterior a la de inicio.')).toBeInTheDocument()
    expect(actualizarTemporada).not.toHaveBeenCalled()
  })

  it('guarda con actualizarTemporada, vuelve a solo lectura y refresca la página', async () => {
    vi.mocked(actualizarTemporada).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    render(<ConfiguracionTemporada temporada={TEMPORADA} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const nombre = screen.getByLabelText('Nombre de la temporada')
    await usuario.clear(nombre)
    await usuario.type(nombre, 'Temporada 2025/26')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarTemporada).toHaveBeenCalledWith('temporada-1', 'Temporada 2025/26', '2025-09-01', '2026-08-31')
    expect(refresh).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })

  it('un error de persistencia se muestra y la edición sigue abierta', async () => {
    vi.mocked(actualizarTemporada).mockResolvedValue({ ok: false, error: 'Ya existe otra temporada con ese nombre. Elige uno distinto.' })
    const usuario = userEvent.setup()
    render(<ConfiguracionTemporada temporada={TEMPORADA} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('Ya existe otra temporada con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('una temporada cerrada no ofrece «Editar»', () => {
    render(<ConfiguracionTemporada temporada={{ ...TEMPORADA, activa: false, cerrada: true }} />)

    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de la temporada')).toHaveAttribute('readonly')
  })
})
