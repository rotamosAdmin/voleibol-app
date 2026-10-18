import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import SelectorOrganizadores from '@/app/admin/temporadas/SelectorOrganizadores'
import type { OrganizadorCatalogo } from '@/lib/temporadas/organizadoresTemporada'

// Feature #762: logo de cada organizador en el bloque «Organizadores».

const CATALOGO: OrganizadorCatalogo[] = [
  {
    proveedorId: 'p-fmvb',
    code: 'fmvb',
    nombre: 'FMVB',
    descripcion: 'Federación Madrileña de Voleibol',
    escudoUrl: '/organizadores/fmvb.png',
    ofreceActa: true,
    admiteActa: true,
    campos: [],
  },
  { proveedorId: 'p-manual', code: 'manual', nombre: 'Manual', descripcion: null, escudoUrl: null, ofreceActa: false, admiteActa: false, campos: [] },
]

describe('SelectorOrganizadores · logo (feature #762)', () => {
  it('pinta el logo del organizador y, sin él, el icono genérico', () => {
    render(<SelectorOrganizadores catalogo={CATALOGO} seleccion={[]} />)

    const [fmvb, manual] = screen.getAllByRole('listitem')
    expect(fmvb.querySelector('img')).toHaveAttribute('src', '/organizadores/fmvb.png')
    expect(fmvb.querySelector('svg')).toBeNull()
    expect(manual.querySelector('img')).toBeNull()
    expect(manual.querySelector('svg')).not.toBeNull()
  })
})

// Feature #860: «Ofrece acta» solo en los organizadores que saben obtener actas.
describe('SelectorOrganizadores · Ofrece acta (feature #860)', () => {
  it('lo muestra solo en el organizador que admite actas, activo según lo guardado, y de solo lectura sin manejador', () => {
    render(<SelectorOrganizadores catalogo={CATALOGO} seleccion={[]} />)

    const interruptores = screen.getAllByRole('switch')
    expect(interruptores).toHaveLength(1)
    expect(interruptores[0]).toHaveAccessibleName('Ofrece acta: FMVB')
    expect(interruptores[0]).toHaveAttribute('aria-checked', 'true')
    expect(interruptores[0]).toBeDisabled()
  })

  it('al cambiarlo avisa al manejador y, si falla, lo deja como estaba y muestra el error', async () => {
    const onCambiarActa = vi.fn().mockResolvedValue('No se ha podido guardar')
    render(<SelectorOrganizadores catalogo={CATALOGO} seleccion={[]} onCambiarActa={onCambiarActa} />)

    fireEvent.click(screen.getByRole('switch'))

    expect(onCambiarActa).toHaveBeenCalledWith('p-fmvb', false)
    expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido guardar')
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  })
})
