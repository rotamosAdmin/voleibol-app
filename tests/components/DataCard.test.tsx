import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Phone } from 'lucide-react'
import DataCard from '@/components/ui/DataCard'

describe('DataCard — completa', () => {
  it('muestra identidad, contacto, datos y familia', () => {
    render(
      <DataCard
        foto={null}
        iniciales="SV"
        estadoLabel="Activa"
        tono="exito"
        nombre="Sofía Vargas"
        subtitulo="Alevín B · 12 años"
        telefono="610 556 667"
        email="sofia.vargas@email.com"
        direccion="C/ Las Rozas, 12"
        datos={[{ icono: <Phone size={18} />, etiqueta: 'Equipo', valor: 'Infantil B' }]}
        familia={{ texto: 'García López' }}
      />
    )

    expect(screen.getByText('Sofía Vargas')).toBeInTheDocument()
    expect(screen.getByText('Activa')).toBeInTheDocument()
    expect(screen.getByText('Infantil B')).toBeInTheDocument()
    expect(screen.getByText('García López')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /610 556 667/ })).toHaveAttribute('href', 'tel:610 556 667')
    expect(screen.getByRole('link', { name: /sofia.vargas@email.com/ })).toHaveAttribute('href', 'mailto:sofia.vargas@email.com')
  })

  it('no rompe sin ningún campo opcional', () => {
    render(<DataCard foto={null} iniciales="DR" estadoLabel="Activo" nombre="Daniel Ruiz" />)

    expect(screen.getByText('Daniel Ruiz')).toBeInTheDocument()
    expect(screen.queryByText('Información adicional')).not.toBeInTheDocument()
  })

  it('llama a onVerFicha/onEditar/onEliminar/onMenu al pulsar sus botones', async () => {
    const usuario = userEvent.setup()
    const onVerFicha = vi.fn()
    const onEditar = vi.fn()
    const onEliminar = vi.fn()
    const onMenu = vi.fn()
    render(
      <DataCard
        foto={null}
        iniciales="SV"
        estadoLabel="Activa"
        nombre="Sofía Vargas"
        onVerFicha={onVerFicha}
        onEditar={onEditar}
        onEliminar={onEliminar}
        onMenu={onMenu}
      />
    )

    await usuario.click(screen.getByRole('button', { name: /Ver ficha/ }))
    expect(onVerFicha).toHaveBeenCalledTimes(1)
    await usuario.click(screen.getByRole('button', { name: /Editar/ }))
    expect(onEditar).toHaveBeenCalledTimes(1)
    await usuario.click(screen.getByRole('button', { name: /Eliminar/ }))
    expect(onEliminar).toHaveBeenCalledTimes(1)
    await usuario.click(screen.getByRole('button', { name: 'Más opciones' }))
    expect(onMenu).toHaveBeenCalledTimes(1)
  })

  it('sin onVerFicha/onEditar/onEliminar, no muestra la fila de acciones', () => {
    render(<DataCard foto={null} iniciales="SV" estadoLabel="Activa" nombre="Sofía Vargas" />)
    expect(screen.queryByRole('button', { name: /Ver ficha/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument()
  })
})

describe('DataCard — compacta', () => {
  it('muestra hasta 3 datos sin etiqueta y navega con href', () => {
    render(
      <DataCard
        variante="compacta"
        foto={null}
        iniciales="SV"
        estadoLabel="Activa"
        nombre="Sofía Vargas"
        href="/admin/personas/sofia"
        datos={[
          { icono: <Phone size={16} />, etiqueta: 'Teléfono', valor: '610 556 667' },
          { icono: <Phone size={16} />, etiqueta: 'Otro', valor: 'Infantil B' },
        ]}
      />
    )

    expect(screen.getByText('610 556 667')).toBeInTheDocument()
    expect(screen.queryByText('Teléfono')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Sofía Vargas/ })).toHaveAttribute('href', '/admin/personas/sofia')
  })

  it('sin href, no navega y no hay acciones de completa', () => {
    render(<DataCard variante="compacta" foto={null} iniciales="SV" estadoLabel="Activa" nombre="Sofía Vargas" />)
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('muestra el slot de acciones al final, si se pasa', () => {
    render(
      <DataCard
        variante="compacta"
        foto={null}
        iniciales="SV"
        estadoLabel="Activa"
        nombre="Sofía Vargas"
        acciones={<button type="button">Editar</button>}
      />
    )
    expect(screen.getByRole('button', { name: 'Editar' })).toBeInTheDocument()
  })
})

describe('DataCard — pequena', () => {
  it('muestra solo foto, nombre, estado y subtítulo, sin datos', () => {
    render(
      <DataCard
        variante="pequena"
        foto={null}
        iniciales="SV"
        estadoLabel="Activa"
        nombre="Sofía Vargas"
        subtitulo="Alevín B · 12 años"
        datos={[{ icono: <Phone size={16} />, etiqueta: 'Teléfono', valor: '610 556 667' }]}
      />
    )

    expect(screen.getByText('Sofía Vargas')).toBeInTheDocument()
    expect(screen.getByText('Alevín B · 12 años')).toBeInTheDocument()
    expect(screen.queryByText('610 556 667')).not.toBeInTheDocument()
  })
})
