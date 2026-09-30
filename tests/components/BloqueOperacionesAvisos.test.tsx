import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import BloqueOperacionesAvisos from '@/components/entrenador/BloqueOperacionesAvisos'

describe('BloqueOperacionesAvisos', () => {
  it('muestra solo los 4 tipos reales de operación, en orden incidencia/alerta/solicitud/tarea', () => {
    render(<BloqueOperacionesAvisos hrefOperaciones="/admin/operaciones" />)

    expect(screen.getByText('Operaciones / Avisos')).toBeInTheDocument()

    const tarjetas = screen.getAllByRole('link').filter((enlace) => enlace.getAttribute('href')?.includes('?tipo='))
    expect(tarjetas.map((t) => t.querySelector('.font-semibold')?.textContent)).toEqual(['Incidencia', 'Alerta', 'Solicitud', 'Tarea'])
    expect(screen.queryByText('Sugerencia')).not.toBeInTheDocument()
    expect(screen.queryByText('Historial')).not.toBeInTheDocument()
  })

  it('"Ver todas" lleva a Operaciones y cada tarjeta a la pestaña de su tipo', () => {
    render(<BloqueOperacionesAvisos hrefOperaciones="/admin/operaciones" />)

    expect(screen.getByRole('link', { name: /Ver todas/ })).toHaveAttribute('href', '/admin/operaciones')
    expect(screen.getByRole('link', { name: /Incidencia/ })).toHaveAttribute('href', '/admin/operaciones?tipo=incidencia')
    expect(screen.getByRole('link', { name: /Alerta/ })).toHaveAttribute('href', '/admin/operaciones?tipo=alerta')
    expect(screen.getByRole('link', { name: /Solicitud/ })).toHaveAttribute('href', '/admin/operaciones?tipo=solicitud')
    expect(screen.getByRole('link', { name: /Tarea/ })).toHaveAttribute('href', '/admin/operaciones?tipo=tarea')
  })
})
