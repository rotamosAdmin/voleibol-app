import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import AdminPageHeader from '@/components/ui/AdminPageHeader'

describe('AdminPageHeader', () => {
  it('muestra título, subtítulo y el placeholder de búsqueda', () => {
    render(
      <AdminPageHeader
        titulo="Personas"
        subtitulo="Gestiona todo el equipo del club"
        buscarValor=""
        buscarPlaceholder="Buscar entrenador…"
        onBuscarChange={() => {}}
        botonLabel="Nuevo entrenador"
        onBotonClick={() => {}}
      />
    )
    expect(screen.getByRole('heading', { name: 'Personas' })).toBeInTheDocument()
    expect(screen.getByText('Gestiona todo el equipo del club')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Buscar entrenador…')).toBeInTheDocument()
  })

  it('llama a onBuscarChange al escribir en el buscador', async () => {
    const usuario = userEvent.setup()
    const onBuscarChange = vi.fn()
    render(
      <AdminPageHeader
        titulo="Personas"
        buscarValor=""
        buscarPlaceholder="Buscar…"
        onBuscarChange={onBuscarChange}
        botonLabel="Nuevo entrenador"
        onBotonClick={() => {}}
      />
    )
    await usuario.type(screen.getByPlaceholderText('Buscar…'), 'a')
    expect(onBuscarChange).toHaveBeenCalledWith('a')
  })

  it('llama a onBotonClick al pulsar el botón de alta contextual', async () => {
    const usuario = userEvent.setup()
    const onBotonClick = vi.fn()
    render(
      <AdminPageHeader
        titulo="Personas"
        buscarValor=""
        buscarPlaceholder="Buscar…"
        onBuscarChange={() => {}}
        botonLabel="Nuevo entrenador"
        onBotonClick={onBotonClick}
      />
    )
    await usuario.click(screen.getByRole('button', { name: /Nuevo entrenador/ }))
    expect(onBotonClick).toHaveBeenCalled()
  })

  // Issue #333: la bandeja de Operaciones no tiene flujo de alta propio —
  // botonLabel/onBotonClick son opcionales, sin botón cuando faltan.
  it('sin botonLabel/onBotonClick, no muestra ningún botón de alta', () => {
    render(
      <AdminPageHeader
        titulo="Operaciones"
        buscarValor=""
        buscarPlaceholder="Buscar…"
        onBuscarChange={() => {}}
      />
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('muestra la acción secundaria opcional y la ejecuta al pulsarla (feature #637)', async () => {
    const usuario = userEvent.setup()
    const onClick = vi.fn()
    render(
      <AdminPageHeader
        titulo="Personas"
        buscarValor=""
        buscarPlaceholder="Buscar…"
        onBuscarChange={() => {}}
        botonLabel="Nuevo deportista"
        onBotonClick={() => {}}
        accionSecundaria={{ label: 'Importar CSV', onClick }}
      />
    )
    await usuario.click(screen.getByRole('button', { name: 'Importar CSV' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
