import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ConfiguracionTemporada from '@/app/admin/temporadas/[id]/ConfiguracionTemporada'
import { actualizarTemporada } from '@/app/admin/temporadas/actions'
import type { TemporadaResumen } from '@/lib/temporadas/datosTemporada'
import type { OrganizadorCatalogo } from '@/lib/temporadas/organizadoresTemporada'
import type { OrganizadorDeTemporada } from '@/lib/temporadas/organizadoresDeTemporada'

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

const CATALOGO: OrganizadorCatalogo[] = [
  {
    proveedorId: 'p-fmvb',
    code: 'fmvb',
    nombre: 'FMVB',
    descripcion: 'Federación Madrileña de Voleibol',
    escudoUrl: null, ofreceActa: false, admiteActa: false,
    campos: [{ clave: 'clubId', etiqueta: 'Id del club en FMVB', tipo: 'entero', obligatorio: true }],
  },
  {
    proveedorId: 'p-rfevb',
    code: 'rfevb',
    nombre: 'RFEVB',
    descripcion: 'Real Federación Española de Voleibol',
    escudoUrl: null, ofreceActa: false, admiteActa: false,
    campos: [
      { clave: 'clubId', etiqueta: 'Id del club en RFEVB', tipo: 'entero', obligatorio: true },
      { clave: 'gruposIds', etiqueta: 'Ids de grupo', tipo: 'listaEnteros', obligatorio: true },
    ],
  },
  { proveedorId: 'p-manual', code: 'manual', nombre: 'Manual', descripcion: null, escudoUrl: null, ofreceActa: false, admiteActa: false, campos: [] },
]

const ORGANIZADORES: OrganizadorDeTemporada[] = [{ proveedorId: 'p-fmvb', configuracion: { clubId: '21' }, competiciones: 2 }]

function renderizar(temporada: TemporadaResumen = TEMPORADA, organizadores: OrganizadorDeTemporada[] = ORGANIZADORES) {
  return render(<ConfiguracionTemporada temporada={temporada} catalogoOrganizadores={CATALOGO} organizadores={organizadores} />)
}

beforeEach(() => {
  vi.mocked(actualizarTemporada).mockReset()
  refresh.mockReset()
})

describe('ConfiguracionTemporada (feature #749)', () => {
  it('muestra los datos generales en solo lectura, con las fechas en dd/mm/aaaa', () => {
    renderizar()

    expect(screen.getByLabelText('Nombre de la temporada')).toHaveValue('Temporada 2025/2026')
    expect(screen.getByLabelText('Nombre de la temporada')).toHaveAttribute('readonly')
    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('01/09/2025')
    expect(screen.getByLabelText('Fecha de fin')).toHaveValue('31/08/2026')
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })

  it('«Editar» habilita los campos y «Cancelar» descarta los cambios', async () => {
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const nombre = screen.getByLabelText('Nombre de la temporada')
    expect(nombre).not.toHaveAttribute('readonly')
    expect(screen.getByLabelText('Fecha de inicio')).toHaveValue('2025-09-01')

    await usuario.clear(nombre)
    await usuario.type(nombre, 'Otra')
    await usuario.click(screen.getByRole('checkbox', { name: /Manual/ }))
    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(screen.getByLabelText('Nombre de la temporada')).toHaveValue('Temporada 2025/2026')
    expect(screen.getByRole('checkbox', { name: /Manual/ })).not.toBeChecked()
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
  })

  it('valida junto al campo y no llama al servidor: fin anterior al inicio, nombre vacío', async () => {
    const usuario = userEvent.setup()
    renderizar()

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
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    const nombre = screen.getByLabelText('Nombre de la temporada')
    await usuario.clear(nombre)
    await usuario.type(nombre, 'Temporada 2025/26')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarTemporada).toHaveBeenCalledWith('temporada-1', 'Temporada 2025/26', '2025-09-01', '2026-08-31', [
      { proveedorId: 'p-fmvb', configuracion: { clubId: '21' } },
    ])
    expect(refresh).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument()
  })

  it('un error de persistencia se muestra y la edición sigue abierta', async () => {
    vi.mocked(actualizarTemporada).mockResolvedValue({ ok: false, error: 'Ya existe otra temporada con ese nombre. Elige uno distinto.' })
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(screen.getByText('Ya existe otra temporada con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('una temporada cerrada no ofrece «Editar»', () => {
    renderizar({ ...TEMPORADA, activa: false, cerrada: true })

    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Nombre de la temporada')).toHaveAttribute('readonly')
    expect(screen.getByRole('checkbox', { name: /FMVB/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Ver datos' })).toBeInTheDocument()
  })
})

describe('ConfiguracionTemporada · Organizadores (feature #750)', () => {
  it('lista todos los organizadores del catálogo con su descripción, los habilitados marcados y en solo lectura', () => {
    renderizar()

    expect(screen.getByText('Federación Madrileña de Voleibol')).toBeInTheDocument()
    expect(screen.getByText('Real Federación Española de Voleibol')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /FMVB/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /RFEVB/ })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Manual/ })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /FMVB/ })).toBeDisabled()
    expect(screen.getByText('Id del club en FMVB: 21')).toBeInTheDocument()
    expect(screen.getByText(/La lista incluye todos los proveedores activos/)).toBeInTheDocument()
  })

  it('«Ver datos» abre los datos del organizador en solo lectura', async () => {
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Ver datos' }))
    expect(screen.getByLabelText('Id del club en FMVB')).toHaveValue('21')
    expect(screen.getByLabelText('Id del club en FMVB')).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument()
  })

  it('marca «Faltan datos» en un organizador habilitado sin sus datos obligatorios', () => {
    renderizar(TEMPORADA, [{ proveedorId: 'p-fmvb', configuracion: {}, competiciones: 0 }])
    expect(screen.getByText('Faltan datos')).toBeInTheDocument()
  })

  it('al habilitar un organizador con campos pide sus datos en un modal, con los campos de su adaptador, y los valida', async () => {
    vi.mocked(actualizarTemporada).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('checkbox', { name: /RFEVB/ }))

    expect(screen.getByLabelText('Id del club en RFEVB')).toBeInTheDocument()
    expect(screen.getByLabelText('Ids de grupo')).toBeInTheDocument()

    await usuario.type(screen.getByLabelText('Id del club en RFEVB'), '93a')
    await usuario.click(screen.getByRole('button', { name: 'Aceptar' }))
    expect(screen.getByText('Solo números.')).toBeInTheDocument()
    expect(screen.getByText('Indica ids de grupo.')).toBeInTheDocument()

    await usuario.clear(screen.getByLabelText('Id del club en RFEVB'))
    await usuario.type(screen.getByLabelText('Id del club en RFEVB'), '9371')
    await usuario.type(screen.getByLabelText('Ids de grupo'), '226, 87,')
    await usuario.click(screen.getByRole('button', { name: 'Aceptar' }))

    expect(screen.getByRole('checkbox', { name: /RFEVB/ })).toBeChecked()
    expect(screen.getByText('Id del club en RFEVB: 9371 · Ids de grupo: 226, 87')).toBeInTheDocument()
    expect(actualizarTemporada).not.toHaveBeenCalled()

    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(actualizarTemporada).toHaveBeenCalledWith('temporada-1', 'Temporada 2025/2026', '2025-09-01', '2026-08-31', [
      { proveedorId: 'p-fmvb', configuracion: { clubId: '21' } },
      { proveedorId: 'p-rfevb', configuracion: { clubId: '9371', gruposIds: ['226', '87'] } },
    ])
  })

  it('cancelar el modal deja el organizador sin habilitar', async () => {
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('checkbox', { name: /RFEVB/ }))
    await usuario.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /RFEVB/ })).not.toBeChecked()
  })

  it('un organizador sin campos se habilita directamente y se deshabilita si no tiene competiciones', async () => {
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('checkbox', { name: /Manual/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /Manual/ })).toBeChecked()

    await usuario.click(screen.getByRole('checkbox', { name: /Manual/ }))
    expect(screen.getByRole('checkbox', { name: /Manual/ })).not.toBeChecked()
  })

  it('no deja deshabilitar un organizador con competiciones: informa de cuántas y enlaza a ellas', async () => {
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('checkbox', { name: /FMVB/ }))

    expect(screen.getByRole('checkbox', { name: /FMVB/ })).toBeChecked()
    expect(screen.getByRole('alert')).toHaveTextContent('Tiene 2 competiciones en esta temporada')
    expect(screen.getByRole('link', { name: 'Ver competiciones' })).toHaveAttribute('href', '/admin/temporadas/temporada-1/competiciones?organizador=p-fmvb')
  })

  it('«Editar datos» cambia los datos de un organizador habilitado', async () => {
    vi.mocked(actualizarTemporada).mockResolvedValue({ ok: true })
    const usuario = userEvent.setup()
    renderizar()

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    await usuario.click(screen.getByRole('button', { name: 'Editar datos' }))
    const campo = screen.getByLabelText('Id del club en FMVB')
    await usuario.clear(campo)
    await usuario.type(campo, '22')
    await usuario.click(screen.getByRole('button', { name: 'Aceptar' }))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarTemporada).toHaveBeenCalledWith('temporada-1', 'Temporada 2025/2026', '2025-09-01', '2026-08-31', [
      { proveedorId: 'p-fmvb', configuracion: { clubId: '22' } },
    ])
  })
})
