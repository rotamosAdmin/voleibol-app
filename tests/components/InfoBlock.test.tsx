import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { User } from 'lucide-react'
import InfoBlock, { InfoBlockCampo } from '@/components/ui/InfoBlock'

describe('InfoBlock', () => {
  it('muestra el título, el icono de cabecera y el contenido', () => {
    render(
      <InfoBlock icono={<User size={18} />} titulo="Datos personales">
        <p>Contenido libre</p>
      </InfoBlock>
    )

    expect(screen.getByText('Datos personales')).toBeInTheDocument()
    expect(screen.getByText('Contenido libre')).toBeInTheDocument()
  })

  it('sin accion, no muestra "Ver todas" ni enlace ni botón', () => {
    render(
      <InfoBlock icono={<User size={18} />} titulo="Equipos asignados">
        <p>Contenido</p>
      </InfoBlock>
    )

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('con accion.href, navega mediante enlace', () => {
    render(
      <InfoBlock icono={<User size={18} />} titulo="Incidencias recientes" accion={{ label: 'Ver todas', href: '/admin/incidencias' }}>
        <p>Contenido</p>
      </InfoBlock>
    )

    expect(screen.getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/admin/incidencias')
  })

  it('con accion.onClick sin href, dispara el callback al pulsar el botón', async () => {
    const usuario = userEvent.setup()
    const onClick = vi.fn()
    render(
      <InfoBlock icono={<User size={18} />} titulo="Incidencias recientes" accion={{ label: 'Ver todas', onClick }}>
        <p>Contenido</p>
      </InfoBlock>
    )

    await usuario.click(screen.getByRole('button', { name: /Ver todas/ }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('InfoBlockCampo', () => {
  it('muestra la etiqueta y el valor', () => {
    render(
      <InfoBlockCampo icono={<User size={16} />} etiqueta="DNI">
        12345678A
      </InfoBlockCampo>
    )

    expect(screen.getByText('DNI')).toBeInTheDocument()
    expect(screen.getByText('12345678A')).toBeInTheDocument()
  })
})
