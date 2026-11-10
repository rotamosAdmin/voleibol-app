import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import EquipoDetallePartido from '@/components/partidos/EquipoDetallePartido'
import ProveedorAnalisisRival from '@/components/partidos/ProveedorAnalisisRival'
import SeccionInformacionEquipo from '@/components/equipos/SeccionInformacionEquipo'
import GraficoEvolucion from '@/components/equipos/GraficoEvolucion'
import type { CompeticionEquipo, InformacionDeEquipo } from '@/lib/equipos/obtenerInformacionEquipo'
import type { InformacionEquipo } from '@/lib/equipos/informacionEquipo'
import type { FilaResultado } from '@/components/equipos/ListaResultadosEquipo'

// Feature #1066: el nombre de nuestro equipo en un partido lleva a su información; la sección que se abre.

const NOMBRE_PROPIO = 'Cadete Negro'

describe('EquipoDetallePartido: nuestro equipo', () => {
  const equipo = { id: 'eq1', clubIdExterno: null, proveedorCode: null }

  it('en la app abre un modal con la información básica y un enlace a la completa de su área', async () => {
    const cargarEquipo = vi.fn(async () => datos([competicion()]))
    render(
      <ProveedorAnalisisRival cargar={async () => null} cargarEquipo={cargarEquipo} equipo={{ ruta: '/entrenador/equipo' }}>
        <EquipoDetallePartido nombre={NOMBRE_PROPIO} escudoSrc={null} propio equipo={equipo} />
      </ProveedorAnalisisRival>
    )
    fireEvent.click(screen.getByRole('button', { name: `Ver información de ${NOMBRE_PROPIO}` }))

    const modal = await screen.findByRole('dialog')
    expect(cargarEquipo).toHaveBeenCalledWith('eq1')
    expect(await within(modal).findByText('Últimos resultados')).toBeInTheDocument()
    expect(within(modal).getByText('CV Getafe')).toBeInTheDocument()
    expect(within(modal).getByRole('img', { name: 'Puntos' })).toBeInTheDocument()
    expect(within(modal).getByRole('link', { name: /Ver evolución completa/ })).toHaveAttribute('href', '/entrenador/equipo/eq1')
    // La información completa (próximos partidos, local/visitante…) queda para su página.
    expect(within(modal).queryByText('Próximos partidos')).toBeNull()
  })

  it('si la carga falla lo dice y mantiene el enlace a la información completa', async () => {
    render(
      <ProveedorAnalisisRival cargar={async () => null} cargarEquipo={async () => null} equipo={{ ruta: '/admin/equipo' }}>
        <EquipoDetallePartido nombre={NOMBRE_PROPIO} escudoSrc={null} propio equipo={equipo} />
      </ProveedorAnalisisRival>
    )
    fireEvent.click(screen.getByRole('button', { name: `Ver información de ${NOMBRE_PROPIO}` }))
    const modal = await screen.findByRole('dialog')
    expect(await within(modal).findByText(/No se ha podido cargar/)).toBeInTheDocument()
    expect(within(modal).getByRole('link', { name: /Ver evolución completa/ })).toHaveAttribute('href', '/admin/equipo/eq1')
  })

  it('sin proveedor, sin id de equipo o siendo el rival, no se puede pulsar', () => {
    const { rerender } = render(<EquipoDetallePartido nombre={NOMBRE_PROPIO} escudoSrc={null} propio equipo={equipo} />)
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.queryByRole('button')).toBeNull()

    rerender(
      <ProveedorAnalisisRival cargar={async () => null} cargarEquipo={async () => null} equipo={{ ruta: '/admin/equipo' }}>
        <EquipoDetallePartido nombre={NOMBRE_PROPIO} escudoSrc={null} propio equipo={{ id: null, clubIdExterno: null, proveedorCode: null }} />
      </ProveedorAnalisisRival>
    )
    expect(screen.queryByRole('link')).toBeNull()

    rerender(
      <ProveedorAnalisisRival cargar={async () => null} cargarEquipo={async () => null} equipo={{ ruta: '/admin/equipo' }}>
        <EquipoDetallePartido nombre="CV Leganés" escudoSrc={null} propio={false} equipo={equipo} />
      </ProveedorAnalisisRival>
    )
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('en la web pública abre un modal con sus últimos resultados', () => {
    const resultados: FilaResultado[] = [
      { id: 'a', jornada: '4', fechaHora: '2026-10-24T18:00:00Z', esLocal: true, rival: 'CV Leganés', rivalClubIdExterno: null, setsFavor: 3, setsContra: 1, detalleSets: [{ favor: 25, contra: 20 }] },
      { id: 'b', jornada: '3', fechaHora: '2026-10-17T18:00:00Z', esLocal: false, rival: 'CV Getafe', rivalClubIdExterno: null, setsFavor: 0, setsContra: 3, detalleSets: null },
    ]
    render(
      <ProveedorAnalisisRival cargar={async () => null} equipo={{ ultimosResultados: () => resultados }}>
        <EquipoDetallePartido nombre={NOMBRE_PROPIO} escudoSrc={null} propio equipo={equipo} />
      </ProveedorAnalisisRival>
    )
    expect(screen.queryByRole('link')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: `Ver información de ${NOMBRE_PROPIO}` }))

    const modal = screen.getByRole('dialog')
    expect(within(modal).getByText('CV Leganés')).toBeInTheDocument()
    expect(within(modal).getByText('CV Getafe')).toBeInTheDocument()
    expect(within(modal).getByText('3 - 1')).toBeInTheDocument()
    // Solo los resultados: nada de evolución ni de clasificación.
    expect(within(modal).queryByText(/Evolución/i)).toBeNull()
  })
})

function informacion(extra: Partial<InformacionEquipo> = {}): InformacionEquipo {
  return {
    resultados: [
      { id: 'p2', jornada: '2', fechaHora: '2026-10-17T18:00:00.000Z', esLocal: false, rival: 'CV Getafe', rivalClubIdExterno: null, setsFavor: 0, setsContra: 3, detalleSets: null },
      { id: 'p1', jornada: '1', fechaHora: '2026-10-10T18:00:00.000Z', esLocal: true, rival: 'CV Leganés', rivalClubIdExterno: null, setsFavor: 3, setsContra: 0, detalleSets: null },
    ],
    racha: [false, true],
    evolucion: [
      { jornada: '1', puntos: 3, posicion: 1, totalEquipos: 3 },
      { jornada: '2', puntos: 3, posicion: 2, totalEquipos: 3 },
    ],
    coincideConOficial: true,
    local: { jugados: 1, ganados: 1, perdidos: 0, setsFavor: 3, setsContra: 0 },
    visitante: { jugados: 1, ganados: 0, perdidos: 1, setsFavor: 0, setsContra: 3 },
    proximos: [{ id: 'p3', jornada: '3', fechaHora: '2026-10-24T18:00:00.000Z', fechaPorConfirmar: false, esLocal: true, rival: 'CV Leganés', rivalClubIdExterno: null }],
    ...extra,
  }
}

function competicion(extra: Partial<CompeticionEquipo> = {}): CompeticionEquipo {
  return {
    competicionId: 'c1',
    etiqueta: 'Federadas · cadete · A',
    proveedorCode: 'fmvb',
    totalEquipos: 3,
    cifras: {
      nombre: NOMBRE_PROPIO, posicion: 2, puntos: 3, jugados: 2, ganados: 1, perdidos: 1, porcentajeVictorias: 50,
      ganados3: 1, ganados2: 0, perdidos1: 0, perdidos0: 1, setsFavor: 3, setsContra: 3, puntosFavor: 90, puntosContra: 80,
    },
    faltaResultadoManual: false,
    informacion: informacion(),
    ...extra,
  }
}

function datos(competiciones: CompeticionEquipo[]): InformacionDeEquipo {
  return { equipoId: 'eq1', nombre: NOMBRE_PROPIO, temporadaId: 't1', competiciones }
}

describe('SeccionInformacionEquipo', () => {
  it('muestra resumen, evolución, resultados, local frente a visitante y próximos partidos', () => {
    render(<SeccionInformacionEquipo informacion={datos([competicion()])} />)
    for (const titulo of ['Resumen', 'Evolución por jornada', 'Resultados', 'Local frente a visitante', 'Próximos partidos']) {
      expect(screen.getByRole('heading', { name: titulo })).toBeInTheDocument()
    }
    expect(screen.getByText('2º de 3')).toBeInTheDocument()
    // Racha: la última a la derecha (D tras V).
    expect(screen.getAllByText(/^[VD]$/).map((e) => e.textContent)).toEqual(['V', 'D'])
    expect(screen.getByText('Federadas · cadete · A')).toBeInTheDocument()
    // Con una sola competición no hay selector.
    expect(screen.queryByLabelText('Competición')).toBeNull()
  })

  it('con varias competiciones hay selector y se abre la primera (la vigente)', () => {
    const otra = competicion({ competicionId: 'c2', etiqueta: 'Copa CAM', cifras: null, informacion: informacion({ resultados: [], racha: [] }) })
    render(<SeccionInformacionEquipo informacion={datos([competicion(), otra])} />)
    const selector = screen.getByLabelText('Competición') as HTMLSelectElement
    expect(selector.value).toBe('c1')
    fireEvent.change(selector, { target: { value: 'c2' } })
    expect(screen.queryByRole('heading', { name: 'Resumen' })).toBeNull()
    expect(screen.getByText('Sin resultados')).toBeInTheDocument()
  })

  it('sin datos de la competición o sin competición, un EmptyState', () => {
    const { rerender } = render(<SeccionInformacionEquipo informacion={datos([competicion({ cifras: null, informacion: null })])} />)
    expect(screen.getByText('Sin datos de la competición')).toBeInTheDocument()
    rerender(<SeccionInformacionEquipo informacion={datos([])} />)
    expect(screen.getByText('Sin competición')).toBeInTheDocument()
  })

  it('avisa si los puntos recalculados no coinciden con los oficiales o falta un resultado manual', () => {
    render(
      <SeccionInformacionEquipo
        informacion={datos([competicion({ faltaResultadoManual: true, informacion: informacion({ coincideConOficial: false }) })])}
      />
    )
    expect(screen.getByText(/no coinciden con los de la clasificación oficial/)).toBeInTheDocument()
    expect(screen.getByText(/falta sumar algún resultado añadido a mano/)).toBeInTheDocument()
  })

  it('sin próximos partidos, un EmptyState', () => {
    render(<SeccionInformacionEquipo informacion={datos([competicion({ informacion: informacion({ proximos: [] }) })])} />)
    expect(screen.getByText('Sin partidos pendientes')).toBeInTheDocument()
  })
})

describe('GraficoEvolucion', () => {
  it('dibuja una tabla accesible con el valor de cada jornada', () => {
    render(<GraficoEvolucion titulo="Puntos acumulados" magnitud="puntos" puntos={informacion().evolucion} />)
    expect(screen.getByRole('img', { name: 'Puntos acumulados' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(3)
  })

  it('sin jornadas no pinta nada', () => {
    const { container } = render(<GraficoEvolucion titulo="Puntos" magnitud="puntos" puntos={[]} />)
    expect(container).toBeEmptyDOMElement()
  })
})
