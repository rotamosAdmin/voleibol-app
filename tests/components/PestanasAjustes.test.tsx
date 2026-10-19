import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PestanasAjustes from '@/app/admin/ajustes/PestanasAjustes'

// Feature #670 (mockup public/Mocks/adjustments/Identidad_Desktop.png): las
// cinco pestañas de Ajustes, cada una en su ruta, con la activa según la URL.

let pathname = '/admin/ajustes/identidad'

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
}))

describe('PestanasAjustes', () => {
  it('pinta las cinco pestañas, en el orden del mockup, enlazando a su ruta', () => {
    render(<PestanasAjustes />)

    const enlaces = screen.getAllByRole('link')
    expect(enlaces.map((enlace) => enlace.textContent)).toEqual(['Identidad', 'Apariencia', 'General', 'Administración', 'Patrocinadores'])
    expect(enlaces.map((enlace) => enlace.getAttribute('href'))).toEqual([
      '/admin/ajustes/identidad',
      '/admin/ajustes/apariencia',
      '/admin/ajustes/general',
      '/admin/ajustes/administrador',
      // Feature #812 (public/Mocks/ads/Ajustes_Patrocinadores_Desktop.png): la última.
      '/admin/ajustes/patrocinadores',
    ])
    // Sin Temporadas ni Pabellones/Canchas: ya tienen su propio módulo. Sin
    // Información: el mockup no la tiene (feature #672).
    expect(screen.queryByRole('link', { name: /Temporadas|Pabellones|Información/ })).not.toBeInTheDocument()
  })

  it('marca como activa la pestaña de la URL actual', () => {
    pathname = '/admin/ajustes/general'
    render(<PestanasAjustes />)

    expect(screen.getByRole('link', { name: 'General' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'General' })).toHaveClass('bg-club', 'text-white')
    expect(screen.getByRole('link', { name: 'Identidad' })).not.toHaveAttribute('aria-current')
  })
})
