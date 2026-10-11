import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import BloqueEquiposTemporada from '@/app/admin/temporadas/[id]/BloqueEquiposTemporada'
import type { EquipoTemporada } from '@/lib/temporadas/equiposDeTemporada'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}))

function equipo(nombre: string, categoria: string, genero: string, conCompeticion = true): EquipoTemporada {
  return {
    id: `id-${nombre}`,
    nombre,
    tipoLiga: 'federado',
    categoria,
    genero,
    entrenadorPrincipalId: null,
    entrenadorPrincipal: null,
    entrenadorSecundario: null,
    competiciones: conCompeticion ? [{ id: `c-${nombre}`, etiqueta: 'Liga' }] : [],
  }
}

function kpi(titulo: string) {
  return screen.getByText(titulo, { selector: 'p' }).parentElement as HTMLElement
}

describe('BloqueEquiposTemporada (feature #753)', () => {
  beforeEach(() => push.mockClear())

  it('KPIs con datos reales; «Sin competición» enlaza al listado filtrado cuando hay alguno', () => {
    render(
      <BloqueEquiposTemporada
        temporadaId="t1"
        temporadaCerrada={false}
        equipos={[equipo('Senior M', 'senior', 'masculino'), equipo('Cadete F', 'cadete', 'femenino', false)]}
      />
    )

    expect(within(kpi('Equipos totales')).getByText('2')).toBeInTheDocument()
    expect(within(kpi('Equipos con competición')).getByText('1')).toBeInTheDocument()
    const sinCompeticion = within(kpi('Sin competición')).getByText('1')
    expect(sinCompeticion).toHaveClass('text-danger')
    expect(screen.getByRole('link', { name: /Sin competición/ })).toHaveAttribute('href', '/admin/temporadas/t1/equipos?competicion=sin')
  })

  it('con todos en competición, «Sin competición» es 0, sin color de aviso ni enlace', () => {
    render(<BloqueEquiposTemporada temporadaId="t1" temporadaCerrada={false} equipos={[equipo('Senior M', 'senior', 'masculino')]} />)

    expect(within(kpi('Sin competición')).getByText('0')).not.toHaveClass('text-danger')
    expect(screen.queryByRole('link', { name: /Sin competición/ })).not.toBeInTheDocument()
  })

  it('«Equipos destacados»: como mucho 8, de mayor a menor categoría, con el aviso en la fila del que no tiene competición', () => {
    const equipos = [
      equipo('Alevín F', 'alevin', 'femenino', false),
      ...Array.from({ length: 8 }, (_, i) => equipo(`Senior ${i}`, 'senior', 'masculino')),
    ]
    render(<BloqueEquiposTemporada temporadaId="t1" temporadaCerrada={false} equipos={equipos} />)

    const filas = screen.getAllByRole('row').slice(1)
    expect(filas).toHaveLength(8)
    expect(screen.queryByText('Alevín F')).not.toBeInTheDocument()
    expect(within(filas[0]).getByText('Senior')).toBeInTheDocument()
    expect(within(filas[0]).getByText('M')).toBeInTheDocument()
  })

  it('el equipo sin competición lo indica con texto en su fila', () => {
    render(<BloqueEquiposTemporada temporadaId="t1" temporadaCerrada={false} equipos={[equipo('Alevín F', 'alevin', 'femenino', false)]} />)

    const fila = screen.getByText('Alevín F').closest('tr') as HTMLElement
    expect(within(fila).getByText('Sin competición')).toBeInTheDocument()
  })

  it('«Gestionar equipos» y «Ver todos los equipos» llevan al listado', async () => {
    const usuario = userEvent.setup()
    render(<BloqueEquiposTemporada temporadaId="t1" temporadaCerrada={false} equipos={[equipo('Senior M', 'senior', 'masculino')]} />)

    expect(screen.getByRole('link', { name: 'Ver todos los equipos' })).toHaveAttribute('href', '/admin/temporadas/t1/equipos')
    await usuario.click(screen.getByRole('button', { name: 'Gestionar equipos' }))
    expect(push).toHaveBeenCalledWith('/admin/temporadas/t1/equipos')
  })

  it('sin equipos: EmptyState con «Nuevo equipo», que abre el alta del listado', async () => {
    const usuario = userEvent.setup()
    render(<BloqueEquiposTemporada temporadaId="t1" temporadaCerrada={false} equipos={[]} />)

    expect(screen.getByText('Sin equipos')).toBeInTheDocument()
    await usuario.click(screen.getByRole('button', { name: 'Nuevo equipo' }))
    expect(push).toHaveBeenCalledWith('/admin/temporadas/t1/equipos?nuevo=1')
  })

  it('sin equipos en una temporada cerrada: sin «Nuevo equipo»', () => {
    render(<BloqueEquiposTemporada temporadaId="t1" temporadaCerrada equipos={[]} />)

    expect(screen.getByText('Sin equipos')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Nuevo equipo' })).not.toBeInTheDocument()
  })
})
