import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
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
    campos: [],
  },
  { proveedorId: 'p-manual', code: 'manual', nombre: 'Manual', descripcion: null, escudoUrl: null, campos: [] },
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
