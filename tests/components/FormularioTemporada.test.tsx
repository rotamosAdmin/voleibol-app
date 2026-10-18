import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioTemporada from '@/app/admin/temporadas/FormularioTemporada'
import { crearTemporada, obtenerOrganizadoresParaNuevaTemporada } from '@/app/admin/temporadas/actions'

vi.mock('@/app/admin/temporadas/actions', () => ({
  crearTemporada: vi.fn(),
  obtenerOrganizadoresParaNuevaTemporada: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(crearTemporada).mockReset()
  vi.mocked(obtenerOrganizadoresParaNuevaTemporada).mockReset()
})

describe('FormularioTemporada · organizadores propuestos (feature #750)', () => {
  it('propone los organizadores de la temporada más reciente, editables antes de crear', async () => {
    vi.mocked(obtenerOrganizadoresParaNuevaTemporada).mockResolvedValue({
      ok: true,
      catalogo: [
        {
          proveedorId: 'p-fmvb',
          code: 'fmvb',
          nombre: 'FMVB',
          descripcion: 'Federación Madrileña de Voleibol',
          escudoUrl: null, ofreceActa: false, admiteActa: false,
          campos: [{ clave: 'clubId', etiqueta: 'Id del club en FMVB', tipo: 'entero', obligatorio: true }],
        },
        { proveedorId: 'p-manual', code: 'manual', nombre: 'Manual', descripcion: null, escudoUrl: null, ofreceActa: false, admiteActa: false, campos: [] },
      ],
      propuesta: [{ proveedorId: 'p-fmvb', configuracion: { clubId: '21' } }],
    })
    vi.mocked(crearTemporada).mockResolvedValue({ ok: true })
    const onGuardado = vi.fn()
    const usuario = userEvent.setup()
    render(<FormularioTemporada onGuardado={onGuardado} />)

    expect(await screen.findByRole('checkbox', { name: /FMVB/ })).toBeChecked()
    expect(screen.getByText('Id del club en FMVB: 21')).toBeInTheDocument()

    await usuario.click(screen.getByRole('checkbox', { name: /Manual/ }))
    await usuario.type(screen.getByLabelText('Nombre'), '2026/2027')
    await usuario.type(screen.getByLabelText('Fecha de inicio'), '2026-09-01')
    await usuario.type(screen.getByLabelText('Fecha de fin'), '2027-06-30')
    await usuario.click(screen.getByRole('button', { name: 'Crear temporada' }))

    expect(crearTemporada).toHaveBeenCalledWith('2026/2027', '2026-09-01', '2027-06-30', [
      { proveedorId: 'p-fmvb', configuracion: { clubId: '21' } },
      { proveedorId: 'p-manual', configuracion: {} },
    ])
    expect(onGuardado).toHaveBeenCalled()
  })

  it('si no se pueden cargar los organizadores lo dice y deja crear la temporada sin ellos', async () => {
    vi.mocked(obtenerOrganizadoresParaNuevaTemporada).mockResolvedValue({ ok: false, error: 'No se han podido cargar los organizadores: x' })
    render(<FormularioTemporada onGuardado={vi.fn()} />)

    expect(await screen.findByText('No se han podido cargar los organizadores: x')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Crear temporada' })).toBeEnabled()
  })
})
