import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import LigasExplorer from '@/app/admin/ligas/LigasExplorer'
import type { Liga, TemporadaOpcion } from '@/lib/ligas/ligasDeClub'
import { REGLAS_LIGA_POR_DEFECTO } from '@/lib/ligas/reglasLiga'

// Feature #828 (Torneos y Ligas): listado de ligas con sus ediciones, alta de
// liga y de edición en `Modal`. Las Server Actions y el router se simulan.

const refrescar = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar }) }))

const acciones = { guardarLiga: vi.fn(), guardarEdicionLiga: vi.fn(), actualizarEdicionLiga: vi.fn() }
vi.mock('@/app/admin/ligas/actions', () => ({
  guardarLiga: (...args: unknown[]) => acciones.guardarLiga(...args),
  guardarEdicionLiga: (...args: unknown[]) => acciones.guardarEdicionLiga(...args),
  actualizarEdicionLiga: (...args: unknown[]) => acciones.actualizarEdicionLiga(...args),
}))

const TEMPORADAS: TemporadaOpcion[] = [
  { id: 't-2026', nombre: '2026-2027', cerrada: false },
  { id: 't-2025', nombre: '2025-2026', cerrada: true },
  { id: 't-2027', nombre: '2027-2028', cerrada: false },
]

const LIGA: Liga = {
  id: 'liga-1',
  nombre: 'Liga de adultos',
  logoUrl: 'https://ejemplo.es/liga.png',
  colores: { primario: null, secundario: null },
  ediciones: [
    { id: 'e-1', temporadaId: 't-2026', temporadaNombre: '2026-2027', reglas: REGLAS_LIGA_POR_DEFECTO },
    { id: 'e-0', temporadaId: 't-2025', temporadaNombre: '2025-2026', reglas: { ...REGLAS_LIGA_POR_DEFECTO, duracionPartidoMin: 90 } },
  ],
}

beforeEach(() => {
  Object.values(acciones).forEach((accion) => accion.mockReset())
  refrescar.mockReset()
})

describe('LigasExplorer', () => {
  it('sin ligas muestra el estado vacío con «Nueva liga»', () => {
    render(<LigasExplorer ligas={[]} temporadas={TEMPORADAS} />)

    expect(screen.getByText('Sin ligas')).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole('button', { name: /Nueva liga/ }).at(-1)!)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre *')).toBeInTheDocument()
  })

  it('lista la liga con su logotipo y el resumen de reglas de cada edición', () => {
    render(<LigasExplorer ligas={[LIGA]} temporadas={TEMPORADAS} />)

    expect(screen.getByRole('heading', { name: 'Liga de adultos' })).toBeInTheDocument()
    expect(screen.getByAltText('Logotipo de Liga de adultos')).toHaveAttribute('src', 'https://ejemplo.es/liga.png')
    expect(screen.getByText('3 sets · 25 pts (15 el desempate) · dif. 2 · 60 min · 2 t. muertos')).toBeInTheDocument()
    expect(screen.getByText('3 sets · 25 pts (15 el desempate) · dif. 2 · 90 min · 2 t. muertos')).toBeInTheDocument()
  })

  it('una liga sin ediciones lo indica', () => {
    render(<LigasExplorer ligas={[{ ...LIGA, ediciones: [] }]} temporadas={TEMPORADAS} />)
    expect(screen.getByText('Sin ediciones')).toBeInTheDocument()
  })

  it('la edición de una temporada cerrada no se puede editar', () => {
    render(<LigasExplorer ligas={[LIGA]} temporadas={TEMPORADAS} />)

    expect(screen.getByRole('button', { name: 'Editar la edición 2026-2027 de Liga de adultos' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Editar la edición 2025-2026 de Liga de adultos' })).not.toBeInTheDocument()
  })

  it('la nueva edición solo ofrece temporadas abiertas y sin edición de esa liga', () => {
    render(<LigasExplorer ligas={[LIGA]} temporadas={TEMPORADAS} />)

    fireEvent.click(screen.getByRole('button', { name: /Nueva edición/ }))
    const dialogo = screen.getByRole('dialog')
    const opciones = within(dialogo).getAllByRole('option').map((o) => o.textContent)
    expect(within(dialogo).getByLabelText('Temporada *')).toBeInTheDocument()
    expect(opciones).toContain('2027-2028')
    expect(opciones).not.toContain('2026-2027')
    expect(opciones).not.toContain('2025-2026')
  })

  it('crea la edición con las reglas y refresca la lista', async () => {
    acciones.guardarEdicionLiga.mockResolvedValue({ ok: true })
    render(<LigasExplorer ligas={[LIGA]} temporadas={TEMPORADAS} />)

    fireEvent.click(screen.getByRole('button', { name: /Nueva edición/ }))
    fireEvent.change(screen.getByLabelText(/Duración del partido/), { target: { value: '75' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    await waitFor(() => expect(acciones.guardarEdicionLiga).toHaveBeenCalledTimes(1))
    expect(acciones.guardarEdicionLiga).toHaveBeenCalledWith('liga-1', 't-2027', { ...REGLAS_LIGA_POR_DEFECTO, duracionPartidoMin: 75 })
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Edición creada.'))
  })

  it('avisa junto al campo de unas reglas no válidas y no llama al servidor', () => {
    render(<LigasExplorer ligas={[LIGA]} temporadas={TEMPORADAS} />)

    fireEvent.click(screen.getByRole('button', { name: /Nueva edición/ }))
    fireEvent.change(screen.getByLabelText(/Puntos para ganar un set/), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText(/entre 1 y 99/)).toBeInTheDocument()
    expect(acciones.guardarEdicionLiga).not.toHaveBeenCalled()
  })

  it('el alta de liga exige el logotipo', () => {
    render(<LigasExplorer ligas={[LIGA]} temporadas={TEMPORADAS} />)

    fireEvent.click(screen.getByRole('button', { name: '+ Nueva liga' }))
    fireEvent.change(screen.getByLabelText('Nombre *'), { target: { value: 'Otra liga' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('El logotipo es obligatorio.')).toBeInTheDocument()
    expect(acciones.guardarLiga).not.toHaveBeenCalled()
  })
})
