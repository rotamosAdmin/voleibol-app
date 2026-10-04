import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import BloqueAccesosRapidos from '@/components/resumen/BloqueAccesosRapidos'

const HREFS = {
  hrefTemporadas: '/admin/temporadas',
  hrefPersonas: '/admin/personas',
  hrefCuadrante: '/admin/cuadrante',
  hrefEstadisticas: '/admin/estadisticas',
}

describe('BloqueAccesosRapidos', () => {
  it('muestra el título y las 4 tarjetas en orden Temporadas/Personas/Cuadrante/Estadísticas', () => {
    render(<BloqueAccesosRapidos {...HREFS} />)

    expect(screen.getByText('Accesos rápidos')).toBeInTheDocument()

    const enlaces = screen.getAllByRole('link')
    expect(enlaces.map((el) => el.textContent)).toEqual([
      'TemporadasEquipos y competiciones',
      'PersonasEntrenadores, deportistas y familias',
      'CuadranteVista completa de entrenamientos',
      'EstadísticasMaterial, incidencias y reportes',
    ])
  })

  it('cada tarjeta enlaza al módulo correspondiente', () => {
    render(<BloqueAccesosRapidos {...HREFS} />)

    expect(screen.getByRole('link', { name: /Temporadas/ })).toHaveAttribute('href', HREFS.hrefTemporadas)
    expect(screen.getByRole('link', { name: /Personas/ })).toHaveAttribute('href', HREFS.hrefPersonas)
    expect(screen.getByRole('link', { name: /Cuadrante/ })).toHaveAttribute('href', HREFS.hrefCuadrante)
    expect(screen.getByRole('link', { name: /Estadísticas/ })).toHaveAttribute('href', HREFS.hrefEstadisticas)
  })
})

describe('BloqueAccesosRapidos sin Personas (feature #603)', () => {
  it('sin hrefPersonas (director técnico) omite esa tarjeta', () => {
    render(
      <BloqueAccesosRapidos
        hrefTemporadas={HREFS.hrefTemporadas}
        hrefCuadrante={HREFS.hrefCuadrante}
        hrefEstadisticas={HREFS.hrefEstadisticas}
      />
    )

    expect(screen.getAllByRole('link').map((el) => el.getAttribute('href'))).toEqual([
      '/admin/temporadas',
      '/admin/cuadrante',
      '/admin/estadisticas',
    ])
  })
})
