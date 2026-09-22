import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Users } from 'lucide-react'
import KpiCard from '@/components/ui/KpiCard'

describe('KpiCard', () => {
  it('muestra icono, título, valor y subtítulo', () => {
    render(<KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} subtitulo="en la temporada actual" />)

    expect(screen.getByText('Equipos activos')).toBeInTheDocument()
    expect(screen.getByText('27')).toBeInTheDocument()
    expect(screen.getByText('en la temporada actual')).toBeInTheDocument()
  })

  it('sin subtitulo, no lo renderiza', () => {
    render(<KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} />)

    expect(screen.queryByText('en la temporada actual')).not.toBeInTheDocument()
  })

  it('sin href ni onClick, no es clicable', () => {
    render(<KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} />)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('con href, navega mediante enlace', () => {
    render(<KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} href="/admin/temporadas" />)

    expect(screen.getByRole('link')).toHaveAttribute('href', '/admin/temporadas')
  })

  it('con onClick sin href, dispara el callback al pulsar', async () => {
    const usuario = userEvent.setup()
    const onClick = vi.fn()
    render(<KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} onClick={onClick} />)

    await usuario.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('estado por defecto es normal (verde institucional)', () => {
    render(<KpiCard icono={<Users size={20} />} titulo="Equipos activos" valor={27} />)

    expect(screen.getByText('27')).toHaveClass('text-club')
  })

  it('estado error usa el tono de peligro', () => {
    render(<KpiCard icono={<Users size={20} />} titulo="Operaciones abiertas" valor={9} estado="error" />)

    expect(screen.getByText('9')).toHaveClass('text-danger')
  })

  it('estado advertencia usa el tono de aviso', () => {
    render(<KpiCard icono={<Users size={20} />} titulo="Pendientes" valor={3} estado="advertencia" />)

    expect(screen.getByText('3')).toHaveClass('text-ink')
  })
})
