import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ClasificacionCard, { TablaClasificacionCompacta } from '@/components/deportista/ClasificacionCard'
import type { ClasificacionDeEquipo, FilaClasificacion } from '@/lib/competiciones/obtenerClasificaciones'

afterEach(() => {
  vi.restoreAllMocks()
})

// jsdom no calcula layout real: clientHeight es 0 por defecto. `ClasificacionCard`
// lo usa para saber cuántas filas caben (issue #516) — sin esto, siempre
// recortaría al respaldo `FILAS_VISIBLES_INICIAL` (5), sin importar cuántas
// quepan de verdad. Mismo patrón que `MiEquipoCard.test.tsx` (issue #504).
function stubAltoContenedor(alto: number) {
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(alto)
}

const CLASIFICACION: ClasificacionDeEquipo = {
  competicionId: 'c1',
  competicionEtiqueta: 'Liga deportista',
  equipoId: 'eq1',
  filas: [
    {
      equipoId: 'eq1',
      equipoNombre: 'Cadete Negro',
      posicion: 1,
      puntos: 10,
      partidosJugados: 3,
      partidosGanados: 3,
      partidosPerdidos: 0,
      clubIdExterno: '21',
      proveedorCode: 'fmvb',
    },
    {
      equipoId: null,
      equipoNombre: 'Rival sin escudo',
      posicion: 2,
      puntos: 8,
      partidosJugados: 3,
      partidosGanados: 2,
      partidosPerdidos: 1,
      clubIdExterno: null,
      proveedorCode: null,
    },
  ],
}

describe('ClasificacionCard', () => {
  it('sin clasificaciones, muestra el EmptyState "Clasificación no disponible"', () => {
    render(<ClasificacionCard clasificaciones={[]} resultados={[]} />)

    expect(screen.getByText('Clasificación no disponible')).toBeInTheDocument()
  })

  it('con clasificación, muestra la etiqueta de la competición', () => {
    render(<ClasificacionCard clasificaciones={[CLASIFICACION]} resultados={[]} />)

    expect(screen.getByText('Liga deportista')).toBeInTheDocument()
    expect(screen.queryByText('Clasificación no disponible')).not.toBeInTheDocument()
  })

  // Issue #518: además de Pts/PJ ya existentes, la tabla muestra PG/PP.
  it('muestra partidos ganados y perdidos de cada fila', () => {
    // Cabecera 28px + 2 filas de 36px = 100px, para que quepan las 2 filas del fixture.
    stubAltoContenedor(100)

    render(<ClasificacionCard clasificaciones={[CLASIFICACION]} resultados={[]} />)

    const filaPropia = screen.getByText('Cadete Negro').closest('tr')
    expect(filaPropia).not.toBeNull()
    expect(filaPropia!.textContent).toContain('3') // PG del equipo propio
    expect(filaPropia!.textContent).toContain('0') // PP del equipo propio

    const filaRival = screen.getByText('Rival sin escudo').closest('tr')
    expect(filaRival).not.toBeNull()
    expect(filaRival!.textContent).toContain('2') // PG del rival
    expect(filaRival!.textContent).toContain('1') // PP del rival
  })

  // Issue #477: escudo real solo en la fila con clubIdExterno; sin él, se
  // mantiene el icono neutro (sin <img>) en vez de un escudo inventado.
  it('pinta el escudo solo en la fila con clubIdExterno', () => {
    const { container } = render(<ClasificacionCard clasificaciones={[CLASIFICACION]} resultados={[]} />)

    const imagenes = container.querySelectorAll('img')
    expect(imagenes).toHaveLength(1)
    expect(imagenes[0]).toHaveAttribute('src', '/api/escudos/fmvb/21')
  })

  // Issue #516: con más alto disponible del que necesitan 5 filas, la
  // tarjeta ya no recorta al límite fijo anterior.
  it('muestra más de 5 filas cuando el contenedor mide más alto que 5 filas', () => {
    const ocho: FilaClasificacion[] = Array.from({ length: 8 }, (_, i) => ({
      equipoId: `rival-${i + 1}`,
      equipoNombre: `Equipo ${i + 1}`,
      posicion: i + 1,
      puntos: 20 - i,
      partidosJugados: 10,
      partidosGanados: 10 - i,
      partidosPerdidos: i,
      clubIdExterno: null,
      proveedorCode: null,
    }))
    const clasificacion: ClasificacionDeEquipo = { ...CLASIFICACION, filas: ocho }
    // Cabecera 28px + 7 filas de 36px = 280px.
    stubAltoContenedor(280)

    render(<ClasificacionCard clasificaciones={[clasificacion]} resultados={[]} />)

    expect(screen.getAllByRole('row')).toHaveLength(1 + 7) // cabecera + 7 filas de datos
  })

  // Issue #516: si el equipo propio queda fuera de las filas que caben, se
  // sigue añadiendo al final (mismo criterio que el recorte fijo anterior).
  it('añade el equipo propio al final si queda fuera de las filas que caben', () => {
    const ocho: FilaClasificacion[] = Array.from({ length: 8 }, (_, i) => ({
      equipoId: i === 7 ? 'eq1' : `rival-${i + 1}`,
      equipoNombre: i === 7 ? 'Cadete Negro' : `Equipo ${i + 1}`,
      posicion: i + 1,
      puntos: 20 - i,
      partidosJugados: 10,
      partidosGanados: 10 - i,
      partidosPerdidos: i,
      clubIdExterno: null,
      proveedorCode: null,
    }))
    const clasificacion: ClasificacionDeEquipo = { ...CLASIFICACION, filas: ocho }
    // Cabecera 28px + 3 filas de 36px = 136px -> solo caben 3, el propio (8º) queda fuera.
    stubAltoContenedor(136)

    render(<ClasificacionCard clasificaciones={[clasificacion]} resultados={[]} />)

    expect(screen.getByText('Cadete Negro')).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(1 + 4) // cabecera + top 3 + el propio añadido
  })
})

// Feature #742: vista compacta (dashboards, columna derecha de Partidos) y
// expandida (donde hay sitio), con leyenda.
describe('TablaClasificacionCompacta', () => {
  const ROTULOS_EXPANDIDA = ['Pos', 'Equipo', 'Pts', 'PJ', 'PG', 'G3', 'G2', 'PP', 'P1', 'P0', 'SF', 'SC', 'PF', 'PC']
  const CON_DESGLOSE: FilaClasificacion = {
    ...CLASIFICACION.filas[0],
    partidosGanados3: 2,
    partidosGanados2: 1,
    partidosPerdidos1: 0,
    partidosPerdidos0: 0,
    setsFavor: 9,
    setsContra: 3,
    puntosFavor: 287,
    puntosContra: 230,
  }

  it('feature #799: asterisco en las filas a las que les falta un resultado manual, y la nota', () => {
    const { unmount } = render(
      <TablaClasificacionCompacta filas={[{ ...CON_DESGLOSE, faltaResultadoManual: true }, CLASIFICACION.filas[1]]} equipoPropioId="eq1" />
    )
    expect(screen.getAllByLabelText('falta sumar un resultado manual')).toHaveLength(1)
    expect(screen.getByText('* Falta sumar al menos un resultado añadido manualmente.')).toBeInTheDocument()
    unmount()

    render(<TablaClasificacionCompacta filas={[CON_DESGLOSE]} equipoPropioId="eq1" expandida />)
    expect(screen.queryByText(/Falta sumar/)).not.toBeInTheDocument()
  })

  it('compacta: solo Pos, Equipo, Pts, PJ, PG y PP, sin leyenda', () => {
    render(<TablaClasificacionCompacta filas={[CON_DESGLOSE]} equipoPropioId="eq1" />)

    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Pos', 'Equipo', 'Pts', 'PJ', 'PG', 'PP'])
    expect(screen.queryByRole('button', { name: 'Leyenda' })).not.toBeInTheDocument()
  })

  it('expandida: todas las columnas en orden, con sus valores; «—» donde falta el desglose', () => {
    render(<TablaClasificacionCompacta filas={[CON_DESGLOSE, CLASIFICACION.filas[1]]} equipoPropioId="eq1" expandida />)

    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(ROTULOS_EXPANDIDA)
    const [, conDesglose, sinDesglose] = screen.getAllByRole('row')
    expect(within(conDesglose).getAllByRole('cell').map((td) => td.textContent)).toEqual([
      '1', 'Cadete Negro', '10', '3', '3', '2', '1', '0', '0', '0', '9', '3', '287', '230',
    ])
    expect(within(sinDesglose).getAllByRole('cell').slice(5).map((td) => td.textContent)).toEqual(['—', '—', '1', '—', '—', '—', '—', '—', '—'])
  })

  it('expandida: Pos y Equipo quedan fijos y el resto hace scroll horizontal', () => {
    render(<TablaClasificacionCompacta filas={[CON_DESGLOSE]} equipoPropioId="eq1" expandida />)

    const [pos, equipo, puntos] = screen.getAllByRole('columnheader')
    expect(pos).toHaveClass('sticky')
    expect(equipo).toHaveClass('sticky')
    expect(puntos).not.toHaveClass('sticky')
    expect(screen.getByRole('table').parentElement).toHaveClass('overflow-x-auto')
  })

  it('nombre de equipo recortado: al tocarlo se ve entero en un popover (feature #797)', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(120)
    const usuario = userEvent.setup()
    render(<TablaClasificacionCompacta filas={[CON_DESGLOSE]} equipoPropioId="eq1" expandida />)

    await usuario.click(screen.getByRole('button', { name: 'Cadete Negro' }))

    expect(screen.getByRole('tooltip')).toHaveTextContent('Cadete Negro')
  })

  it('expandida: «Leyenda» abre un modal con el significado de cada abreviatura', async () => {
    const usuario = userEvent.setup()
    render(<TablaClasificacionCompacta filas={[CON_DESGLOSE]} equipoPropioId="eq1" expandida />)

    await usuario.click(screen.getByRole('button', { name: 'Leyenda' }))

    const leyenda = screen.getByRole('dialog', { name: 'Leyenda' })
    expect(within(leyenda).getByText('Ganados 3-0 o 3-1 (3 puntos)')).toBeInTheDocument()
    expect(within(leyenda).getByText('Perdidos 2-3 (1 punto)')).toBeInTheDocument()
    expect(within(leyenda).getByText('Sets a favor')).toBeInTheDocument()
    expect(within(leyenda).getAllByRole('term').map((dt) => dt.textContent)).toEqual(ROTULOS_EXPANDIDA.filter((r) => r !== 'Equipo'))
  })
})

// Feature #742: «Ver completa» lleva la `X` de cerrar en la esquina (en móvil
// el panel ocupa casi toda la pantalla y apenas queda fondo que pulsar).
describe('ClasificacionCard — «Ver completa»', () => {
  it('abre el detalle con la clasificación expandida y la `X` lo cierra', async () => {
    const usuario = userEvent.setup()
    render(<ClasificacionCard clasificaciones={[CLASIFICACION]} resultados={[]} />)

    await usuario.click(screen.getByRole('button', { name: /Ver completa/ }))
    const detalle = screen.getByRole('dialog')
    expect(within(detalle).getByRole('button', { name: 'Leyenda' })).toBeInTheDocument()

    await usuario.click(within(detalle).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
