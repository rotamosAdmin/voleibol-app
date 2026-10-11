import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FormularioEquipo from '@/app/admin/temporadas/[id]/equipos/FormularioEquipo'
import { crearEquipo, actualizarEquipo } from '@/app/admin/temporadas/[id]/equipos/actions'

// Feature #753: alta y edición en el mismo formulario, dentro de un `Modal`
// de `EquiposExplorer` (antes, alta sobre la lista y edición inline en
// `FilaEquipo`). Las Server Actions son las de siempre (techdebt #118).

vi.mock('@/app/admin/temporadas/[id]/equipos/actions', () => ({
  crearEquipo: vi.fn(),
  actualizarEquipo: vi.fn(),
}))

const onGuardado = vi.fn()
const onCancelar = vi.fn()

const EQUIPO = { id: 'equipo-1', nombre: 'Infantil femenino A', tipoLiga: 'federado', categoria: 'infantil', genero: 'femenino' }

async function rellenarFormulario(usuario: ReturnType<typeof userEvent.setup>) {
  await usuario.type(screen.getByLabelText('Nombre del equipo'), 'Infantil femenino A')
  await usuario.selectOptions(screen.getByLabelText('Tipo de liga'), 'federado')
  await usuario.selectOptions(screen.getByLabelText('Categoría'), 'infantil')
  await usuario.selectOptions(screen.getByLabelText('Género'), 'femenino')
}

describe('FormularioEquipo — alta', () => {
  beforeEach(() => {
    onGuardado.mockClear()
    onCancelar.mockClear()
    vi.mocked(crearEquipo).mockReset()
    vi.mocked(actualizarEquipo).mockReset()
  })

  it('con campos incompletos, no llama a la Server Action y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEquipo temporadaId="t1" onGuardado={onGuardado} onCancelar={onCancelar} />)

    await usuario.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByText('Completa nombre, tipo de liga, categoría y género.')).toBeInTheDocument()
    expect(crearEquipo).not.toHaveBeenCalled()
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('camino feliz: crea el equipo en la temporada indicada y avisa', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearEquipo).mockResolvedValue({ ok: true })
    render(<FormularioEquipo temporadaId="t1" onGuardado={onGuardado} onCancelar={onCancelar} />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(crearEquipo).toHaveBeenCalledWith('Infantil femenino A', 'federado', 'infantil', 'femenino', 't1')
    expect(onGuardado).toHaveBeenCalled()
  })

  it('error de la Server Action (nombre duplicado, temporada cerrada...): lo muestra y no cierra', async () => {
    const usuario = userEvent.setup()
    vi.mocked(crearEquipo).mockResolvedValue({ ok: false, error: 'Ya existe un equipo con ese nombre. Elige uno distinto.' })
    render(<FormularioEquipo temporadaId="t1" onGuardado={onGuardado} onCancelar={onCancelar} />)

    await rellenarFormulario(usuario)
    await usuario.click(screen.getByRole('button', { name: 'Crear equipo' }))

    expect(await screen.findByText('Ya existe un equipo con ese nombre. Elige uno distinto.')).toBeInTheDocument()
    expect(onGuardado).not.toHaveBeenCalled()
  })

  it('Cancelar no guarda', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEquipo temporadaId="t1" onGuardado={onGuardado} onCancelar={onCancelar} />)

    await usuario.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(onCancelar).toHaveBeenCalled()
    expect(crearEquipo).not.toHaveBeenCalled()
  })
})

describe('FormularioEquipo — edición', () => {
  beforeEach(() => {
    onGuardado.mockClear()
    vi.mocked(crearEquipo).mockReset()
    vi.mocked(actualizarEquipo).mockReset()
  })

  it('precarga los valores actuales', () => {
    render(<FormularioEquipo temporadaId="t1" equipo={EQUIPO} onGuardado={onGuardado} onCancelar={onCancelar} />)

    expect(screen.getByLabelText('Nombre del equipo')).toHaveValue('Infantil femenino A')
    expect(screen.getByLabelText('Tipo de liga')).toHaveValue('federado')
    expect(screen.getByLabelText('Categoría')).toHaveValue('infantil')
    expect(screen.getByLabelText('Género')).toHaveValue('femenino')
  })

  it('guarda con actualizarEquipo, no con crearEquipo', async () => {
    const usuario = userEvent.setup()
    vi.mocked(actualizarEquipo).mockResolvedValue({ ok: true })
    render(<FormularioEquipo temporadaId="t1" equipo={EQUIPO} onGuardado={onGuardado} onCancelar={onCancelar} />)

    const nombre = screen.getByLabelText('Nombre del equipo')
    await usuario.clear(nombre)
    await usuario.type(nombre, 'Infantil femenino B')
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(actualizarEquipo).toHaveBeenCalledWith('equipo-1', 'Infantil femenino B', 'federado', 'infantil', 'femenino')
    expect(crearEquipo).not.toHaveBeenCalled()
    expect(onGuardado).toHaveBeenCalled()
  })

  it('con el nombre vacío, no guarda y muestra el error', async () => {
    const usuario = userEvent.setup()
    render(<FormularioEquipo temporadaId="t1" equipo={EQUIPO} onGuardado={onGuardado} onCancelar={onCancelar} />)

    await usuario.clear(screen.getByLabelText('Nombre del equipo'))
    await usuario.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByText('Completa nombre, tipo de liga, categoría y género.')).toBeInTheDocument()
    expect(actualizarEquipo).not.toHaveBeenCalled()
  })
})
