import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import PaginaActaPublicaLiga from '@/app/liga/acta/[partido]/page'
import type { ActaPublicaLiga } from '@/lib/ligas/actaPublicaLiga'

// Feature #1026: la página pública del acta lleva el marco de la liga (logotipo,
// nombre y colores), no el del club que la organiza.

const obtenerActaPublicaLiga = vi.fn()
vi.mock('@/lib/ligas/actaPublicaLiga', () => ({ obtenerActaPublicaLiga: (id: string) => obtenerActaPublicaLiga(id) }))
vi.mock('@/lib/club', () => ({
  obtenerClubActual: async () => ({ nombre: 'Club Organizador', nombreCorto: 'Organizador', escudoUrl: 'https://club.es/escudo.png', zonaHoraria: 'Europe/Madrid' }),
}))
vi.mock('@/components/ligas/ContenidoActaPartidoLiga', () => ({ default: () => <div>contenido del acta</div> }))
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('404') } }))

const DATOS: ActaPublicaLiga = {
  ligaNombre: 'Liga Super Senior',
  ligaLogoUrl: 'https://liga.es/logo.png',
  ligaColores: { primario: '#0F1F3D', secundario: '#F26A00' },
  jornadaNumero: 1,
  fechaHora: '2026-10-25T09:00:00.000Z',
  pabellonNombre: 'Benllure',
  canchaNombre: 'Pista 1',
  acta: { localNombre: 'Bustarviejo', visitanteNombre: 'Villalba 3' } as ActaPublicaLiga['acta'],
}

async function pintar(datos: ActaPublicaLiga) {
  obtenerActaPublicaLiga.mockResolvedValue(datos)
  const { container } = render(await PaginaActaPublicaLiga({ params: Promise.resolve({ partido: 'p-1' }) }))
  return container
}

describe('PaginaActaPublicaLiga', () => {
  it('la cabecera es la de la liga, no la del club organizador', async () => {
    await pintar(DATOS)
    expect(screen.getByRole('img', { name: 'Logotipo de Liga Super Senior' })).toHaveAttribute('src', 'https://liga.es/logo.png')
    expect(screen.getAllByText('Liga Super Senior').length).toBeGreaterThan(0)
    expect(screen.queryByText('Organizador')).toBeNull()
    expect(screen.queryByRole('img', { name: 'Escudo del club' })).toBeNull()
  })

  it('redefine el primario y el secundario con los de la liga', async () => {
    const contenedor = await pintar(DATOS)
    const css = contenedor.querySelector('style#paleta-liga')?.textContent
    expect(css).toContain('--color-club:#0F1F3D')
    expect(css).toContain('--color-competicion:#F26A00')
  })

  it('sin colores de la liga, la paleta de serie (nunca la del club)', async () => {
    const contenedor = await pintar({ ...DATOS, ligaColores: { primario: null, secundario: null } })
    const css = contenedor.querySelector('style#paleta-liga')?.textContent
    expect(css).toContain('--color-club:#0F5A2A')
    expect(css).toContain('--color-competicion:#F2C230')
  })
})
