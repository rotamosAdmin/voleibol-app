import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import PaginaTemporadas from '@/app/admin/temporadas/page'
import { obtenerTemporadas } from '@/lib/temporadas/obtenerTemporadas'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'

// La consulta en sí es trivial (`obtenerTemporadas`); aquí solo se prueba qué
// hace la entrada de Temporadas con lo que devuelve (feature #749).

const redirect = vi.fn((url: string) => {
  throw new Error(`redirect:${url}`)
})
vi.mock('next/navigation', () => ({
  redirect: (url: string) => redirect(url),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

vi.mock('@/lib/auth/permisos', () => ({
  exigirPermiso: vi.fn(),
  comprobarPermiso: vi.fn(async () => true),
}))
vi.mock('@/lib/auth/sesion', () => ({ obtenerUsuarioActual: vi.fn(async () => 'usuario-1') }))
vi.mock('@/lib/db/conTransaccion', () => ({
  conTransaccion: vi.fn(async (fn: (client: unknown) => unknown) => fn({})),
}))
vi.mock('@/lib/temporadas/obtenerTemporadas', () => ({ obtenerTemporadas: vi.fn() }))
vi.mock('@/app/admin/temporadas/actions', () => ({
  activarTemporada: vi.fn(),
  cerrarTemporada: vi.fn(),
  crearTemporada: vi.fn(),
  obtenerOrganizadoresParaNuevaTemporada: vi.fn().mockResolvedValue({ ok: true, catalogo: [], propuesta: [] }),
}))

const ACTIVA: TemporadaResumen = { id: 't-activa', nombre: '2025/2026', fecha_inicio: '2025-09-01', fecha_fin: '2026-08-31', activa: true, cerrada: false }
const INACTIVA: TemporadaResumen = { id: 't-inactiva', nombre: '2026/2027', fecha_inicio: '2026-09-01', fecha_fin: '2027-08-31', activa: false, cerrada: false }
const CERRADA: TemporadaResumen = { id: 't-cerrada', nombre: '2024/2025', fecha_inicio: '2024-09-01', fecha_fin: '2025-08-31', activa: false, cerrada: true }

beforeEach(() => {
  redirect.mockClear()
})

describe('PaginaTemporadas (feature #749)', () => {
  it('con temporada activa, redirige a su ficha', async () => {
    vi.mocked(obtenerTemporadas).mockResolvedValue([INACTIVA, ACTIVA, CERRADA])

    await expect(PaginaTemporadas()).rejects.toThrow('redirect:/admin/temporadas/t-activa')
  })

  it('sin temporada activa: EmptyState con «Nueva» y «Activar», y el selector con las demás', async () => {
    vi.mocked(obtenerTemporadas).mockResolvedValue([INACTIVA, CERRADA])

    render(await PaginaTemporadas())

    expect(redirect).not.toHaveBeenCalled()
    expect(screen.getByText('Sin temporada activa')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Nueva temporada' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Activar temporada' })).toBeInTheDocument()
    expect(screen.getAllByRole('option', { name: /2026\/2027|2024\/2025/ })).toHaveLength(2)
  })

  it('sin temporadas que activar (todas cerradas), solo «Nueva temporada»', async () => {
    vi.mocked(obtenerTemporadas).mockResolvedValue([CERRADA])

    render(await PaginaTemporadas())

    expect(screen.getByRole('button', { name: 'Nueva temporada' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Activar temporada' })).not.toBeInTheDocument()
  })
})
