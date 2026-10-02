import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PersonHeader from '@/components/ui/PersonHeader'

describe('PersonHeader', () => {
  it('muestra los datos deportivos cuando se pasan (deportista)', () => {
    render(
      <PersonHeader
        iniciales="SV"
        estadoLabel="Activa"
        activo
        nombre="Sofía Vargas"
        subtitulo="Alevín B · 12 años"
        equipoNombre="Alevín B"
        fechaNacimiento="03/06/2013 (12 años)"
        dni="12345678A"
        dorsal={12}
        posicion="Receptora / Atacante"
      />
    )

    expect(screen.getByText('Sofía Vargas')).toBeInTheDocument()
    expect(screen.getByText('Activa')).toBeInTheDocument()
    expect(screen.getAllByText('Alevín B').length).toBeGreaterThan(0)
    expect(screen.getAllByText('12').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Receptora / Atacante').length).toBeGreaterThan(0)
  })

  it('no rompe sin datos deportivos (entrenador)', () => {
    render(
      <PersonHeader
        iniciales="DR"
        estadoLabel="Activo"
        activo
        nombre="Daniel Ruiz"
      />
    )

    expect(screen.getByText('Daniel Ruiz')).toBeInTheDocument()
    expect(screen.queryByText('Dorsal')).not.toBeInTheDocument()
    expect(screen.queryByText('Posición')).not.toBeInTheDocument()
  })

  it('la fila de Equipo navega con equipoHref, el resto no lleva enlace de navegación', () => {
    render(
      <PersonHeader
        iniciales="SV"
        estadoLabel="Activa"
        activo
        nombre="Sofía Vargas"
        equipoNombre="Alevín B"
        equipoHref="/admin/equipos/1"
        fechaNacimiento="03/06/2013 (12 años)"
        dni="12345678A"
      />
    )

    const enlacesEquipo = screen.getAllByRole('link', { name: /Alevín B/ })
    expect(enlacesEquipo.length).toBeGreaterThan(0)
    enlacesEquipo.forEach((enlace) => expect(enlace).toHaveAttribute('href', '/admin/equipos/1'))
  })

  it('sin equipoHref, el equipo se muestra como texto plano', () => {
    render(
      <PersonHeader iniciales="SV" estadoLabel="Activa" activo nombre="Sofía Vargas" equipoNombre="Alevín B" />
    )

    expect(screen.queryByRole('link', { name: /Alevín B/ })).not.toBeInTheDocument()
    expect(screen.getAllByText('Alevín B').length).toBeGreaterThan(0)
  })

  // Techdebt #574 (épica #572, Compliance RGPD): la foto de persona se
  // retiró por minimización de datos — el avatar solo muestra iniciales.
  it('el avatar muestra solo las iniciales, sin imagen ni botón de cambiar foto', () => {
    const { container } = render(<PersonHeader iniciales="SV" estadoLabel="Activa" activo nombre="Sofía Vargas" />)

    expect(screen.getByText('SV')).toBeInTheDocument()
    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByRole('button', { name: /cambiar foto/i })).not.toBeInTheDocument()
  })

  it('llama a onEditar y onMenu al pulsar sus botones', async () => {
    const usuario = userEvent.setup()
    const onEditar = vi.fn()
    const onMenu = vi.fn()
    render(
      <PersonHeader
        iniciales="SV"
        estadoLabel="Activa"
        activo
        nombre="Sofía Vargas"
        onEditar={onEditar}
        onMenu={onMenu}
      />
    )

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(onEditar).toHaveBeenCalledTimes(1)

    await usuario.click(screen.getByRole('button', { name: 'Más opciones' }))
    expect(onMenu).toHaveBeenCalledTimes(1)
  })
})
