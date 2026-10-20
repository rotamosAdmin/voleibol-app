import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ActaLigaClub } from '@/lib/partidos/actaLiga'
import EnlaceActa from '@/components/partidos/EnlaceActa'
import FilaPartidoModulo from '@/components/partidos/FilaPartidoModulo'
import DetallePartidoJugadoModal from '@/components/deportista/DetallePartidoJugadoModal'
import CalendarioPartidosCard from '@/components/deportista/CalendarioPartidosCard'
import type { PartidoAdmin } from '@/lib/partidos/obtenerPartidosAdmin'
import { construirFechaHora, ZONA_HORARIA_POR_DEFECTO } from '@/lib/zonaHoraria'

// Zona del club de prueba (la que tiene `clubes.zona_horaria` por defecto).
const zona = ZONA_HORARIA_POR_DEFECTO

// Feature #860: enlace al acta de un partido finalizado.

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const ACTA = 'https://intranet.fmvoley.com/Public/ResumenPartido.aspx?Id=71339'

function partido(extra: Partial<PartidoAdmin> = {}): PartidoAdmin {
  return {
    id: 'p1',
    eventoId: 'e1',
    rival: 'Leganés',
    esLocal: true,
    fechaHora: construirFechaHora(zona, '2025-10-08', '18:00'),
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

// Feature #877: acta de un partido de una liga del club, en una modal.
const ACTA_LIGA: ActaLigaClub = {
  inicioEn: '2031-11-08T09:00:00.000Z',
  finEn: '2031-11-08T10:00:00.000Z',
  arbitroInicia: 'Ana Árbitra',
  arbitroFinaliza: null,
  sets: [
    {
      local: 25,
      visitante: 20,
      inicioEn: '2031-11-08T09:00:00.000Z',
      finEn: '2031-11-08T09:25:00.000Z',
      irregular: false,
      puntos: [
        { tipo: 'punto', local: 1, visitante: 0, en: '2031-11-08T09:01:00.000Z', irregular: false },
        { tipo: 'punto', local: 1, visitante: 1, en: '2031-11-08T09:02:00.000Z', irregular: false },
      ],
    },
  ],
  correcciones: [],
  localNombre: 'Cadete Negro',
  visitanteNombre: 'Leganés',
}
const ACTA_LIGA_WEB: ActaLigaClub = { ...ACTA_LIGA }
delete ACTA_LIGA_WEB.arbitroInicia
delete ACTA_LIGA_WEB.arbitroFinaliza
delete ACTA_LIGA_WEB.correcciones

describe('EnlaceActa · acta de liga', () => {
  it('es un botón (no un enlace) que abre el acta en una modal, con cada set desplegable', async () => {
    const usuario = userEvent.setup()
    render(<EnlaceActa actaLiga={ACTA_LIGA} variante="detalle" />)
    expect(screen.queryByRole('link')).toBeNull()

    await usuario.click(screen.getByRole('button', { name: /ver acta/i }))

    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Ana Árbitra')).toBeInTheDocument()
    const set = screen.getByRole('button', { name: /evolución del set 1/i })
    expect(set).toHaveAttribute('aria-expanded', 'false')
    await usuario.click(set)
    expect(screen.getByRole('list', { name: /marcador tras cada anotación del set 1/i })).toBeInTheDocument()
    expect(screen.getByText('1-1')).toBeInTheDocument()
  })

  it('sin datos de personas (web pública) no hay línea de árbitro ni correcciones', async () => {
    const usuario = userEvent.setup()
    render(<EnlaceActa actaLiga={ACTA_LIGA_WEB} />)

    await usuario.click(screen.getByRole('button', { name: /acta/i }))

    expect(screen.queryByText('Árbitro')).toBeNull()
    expect(screen.queryByText('Correcciones')).toBeNull()
    expect(screen.getByText('Sets')).toBeInTheDocument()
  })

  it('sin url ni acta no pinta nada, y con url manda el enlace', () => {
    const { container, rerender } = render(<EnlaceActa />)
    expect(container).toBeEmptyDOMElement()
    rerender(<EnlaceActa url={ACTA} actaLiga={ACTA_LIGA} />)
    expect(screen.getByRole('link', { name: /acta/i })).toHaveAttribute('href', ACTA)
  })

  it('la fila de Partidos y el detalle de un partido de liga ofrecen el acta, la fila fuera del botón', async () => {
    const usuario = userEvent.setup()
    const deLiga = partido({ actaUrl: null, actaLiga: ACTA_LIGA, proveedorCode: null })
    const { unmount } = render(<FilaPartidoModulo partido={deLiga} onAbrir={() => {}} />)
    const boton = screen.getByRole('button', { name: /acta/i })
    expect(boton.closest('button')).toBe(boton)
    expect(boton.parentElement?.closest('button')).toBeNull()
    unmount()

    render(<DetallePartidoJugadoModal partido={deLiga} onCerrar={() => {}} />)
    await usuario.click(screen.getByRole('button', { name: /ver acta/i }))
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
  })
})
