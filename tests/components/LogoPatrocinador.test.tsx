import { describe, it, expect } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import LogoPatrocinador from '@/components/patrocinadores/LogoPatrocinador'
import CarruselPatrocinadores from '@/components/patrocinadores/CarruselPatrocinadores'
import LineasContactoPatrocinador from '@/components/patrocinadores/LineasContactoPatrocinador'

// Feature #816: si el archivo del logotipo no carga (borrado del bucket, URL
// rota), un texto en lugar del icono de imagen rota del navegador.

describe('LogoPatrocinador', () => {
  it('muestra la imagen con su texto alternativo', () => {
    render(<LogoPatrocinador logoUrl="/logo.png" alt="GlobalSport" textoSiFalla="GlobalSport" />)

    expect(screen.getByRole('img', { name: 'GlobalSport' })).toHaveAttribute('src', '/logo.png')
  })

  it('si la imagen no carga, muestra el texto alternativo en su lugar', () => {
    render(<LogoPatrocinador logoUrl="/roto.png" alt="Logotipo de GlobalSport" textoSiFalla="Logotipo no disponible" />)

    fireEvent.error(screen.getByRole('img'))

    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByText('Logotipo no disponible')).toBeInTheDocument()
  })

  it('con un logotipo nuevo vuelve a intentarlo', () => {
    const { rerender } = render(<LogoPatrocinador logoUrl="/roto.png" alt="GlobalSport" textoSiFalla="GlobalSport" />)
    fireEvent.error(screen.getByRole('img'))

    rerender(<LogoPatrocinador logoUrl="/nuevo.png" alt="GlobalSport" textoSiFalla="GlobalSport" />)

    expect(screen.getByRole('img', { name: 'GlobalSport' })).toHaveAttribute('src', '/nuevo.png')
  })

  it('los iconos de contacto se anuncian con su etiqueta', () => {
    render(<LineasContactoPatrocinador patrocinador={{ direccion: null, personaContacto: null, telefono: '918 123 456', email: null, web: 'https://globalsport.es', accionContacto: 'web' }} />)

    expect(screen.getByRole('img', { name: 'Teléfono' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Web' })).toBeInTheDocument()
  })

  it('en el carrusel, el enlace conserva el nombre del patrocinador', () => {
    render(
      <CarruselPatrocinadores
        patrocinadores={[{ id: 'p1', nombre: 'GlobalSport', logoUrl: '/roto.png', web: 'https://globalsport.es', destinoLogo: 'web' }]}
      />
    )

    fireEvent.error(screen.getByRole('img'))

    const enlace = screen.getByRole('link', { name: /GlobalSport/ })
    expect(enlace).toHaveAttribute('href', 'https://globalsport.es')
    expect(enlace).toHaveTextContent('GlobalSport')
  })
})
