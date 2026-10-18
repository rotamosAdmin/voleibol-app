import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import EnlaceActa from '@/components/partidos/EnlaceActa'
import FilaPartidoModulo from '@/components/partidos/FilaPartidoModulo'
import DetallePartidoJugadoModal from '@/components/deportista/DetallePartidoJugadoModal'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { construirFechaHora } from '@/lib/zonaHoraria'

// Feature #860: enlace al acta de un partido finalizado.

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const ACTA = 'https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=71339'

function partido(extra: Partial<PartidoAdmin> = {}): PartidoAdmin {
  return {
    id: 'p1',
    eventoId: 'e1',
    rival: 'Leganés',
    esLocal: true,
    fechaHora: construirFechaHora('2025-10-08', '18:00'),
    duracionMinutos: 90,
    estado: 'finalizado',
    equipoId: 'eq-cadete',
    equipoNombre: 'Cadete Negro',
    tipoLiga: 'federado',
    categoria: 'cadete',
    competicionGrupo: 'A',
    tipoCompeticion: 'Federadas',
    jornada: '3',
    lugar: null,
    direccion: null,
    pabellonNombre: null,
    pabellonDireccion: null,
    canchaNombre: null,
    origen: 'sincronizado',
    clubIdExterno: null,
    rivalClubIdExterno: null,
    proveedorCode: 'fmvb',
    respuestaActual: null,
    convocatoria: null,
    setsFavor: 3,
    setsContra: 1,
    detalleSets: [{ favor: 25, contra: 20 }],
    competicionEtiqueta: null,
    resultadoSincronizable: false,
    entrenadorId: null,
    entrenadorNombre: null,
    actaUrl: ACTA,
    ...extra,
  }
}

describe('EnlaceActa', () => {
  it('es un enlace que abre el acta en una pestaña nueva', () => {
    render(<EnlaceActa url={ACTA} />)
    const enlace = screen.getByRole('link', { name: /acta/i })
    expect(enlace).toHaveAttribute('href', ACTA)
    expect(enlace).toHaveAttribute('target', '_blank')
    expect(enlace).toHaveAttribute('rel', expect.stringContaining('noopener'))
  })

  it('en el detalle dice «Ver acta»', () => {
    render(<EnlaceActa url={ACTA} variante="detalle" />)
    expect(screen.getByRole('link')).toHaveTextContent('Ver acta')
  })
})

describe('FilaPartidoModulo · acta', () => {
  it('un partido finalizado con acta muestra el enlace, fuera del botón que abre el detalle', () => {
    render(<FilaPartidoModulo partido={partido()} onAbrir={() => {}} />)
    const enlace = screen.getByRole('link', { name: /acta/i })
    expect(enlace).toHaveAttribute('href', ACTA)
    expect(enlace.closest('button')).toBeNull()
  })

  it('sin actaUrl, o sin finalizar, no hay enlace', () => {
    const { rerender } = render(<FilaPartidoModulo partido={partido({ actaUrl: null })} onAbrir={() => {}} />)
    expect(screen.queryByRole('link')).toBeNull()
    rerender(<FilaPartidoModulo partido={partido({ estado: 'confirmado', setsFavor: null, setsContra: null })} onAbrir={() => {}} />)
    expect(screen.queryByRole('link')).toBeNull()
  })
})

describe('DetallePartidoJugadoModal · acta', () => {
  it('muestra «Ver acta» y no la muestra sin actaUrl', () => {
    const { unmount } = render(<DetallePartidoJugadoModal partido={partido()} onCerrar={() => {}} />)
    expect(screen.getByRole('link', { name: /ver acta/i })).toHaveAttribute('href', ACTA)
    unmount()

    render(<DetallePartidoJugadoModal partido={partido({ actaUrl: null })} onCerrar={() => {}} />)
    expect(screen.queryByRole('link', { name: /ver acta/i })).toBeNull()
  })
})

describe('CalendarioPartidosCard · acta', () => {
  it('la fila de un resultado con acta lleva el enlace fuera del botón de la fila', () => {
    render(<CalendarioPartidosCard partidos={[partido()]} titulo="Ultimos resultados" icono={<span />} soloResultados />)
    const enlace = screen.getByRole('link', { name: /acta/i })
    expect(enlace).toHaveAttribute('href', ACTA)
    expect(enlace.closest('button')).toBeNull()
  })
})
