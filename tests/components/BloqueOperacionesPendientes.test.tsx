import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import BloqueOperacionesPendientes from '@/components/resumen/BloqueOperacionesPendientes'

describe('BloqueOperacionesPendientes', () => {
  it('muestra el total y cada tipo con su cantidad, en orden incidencia/alerta/solicitud/tarea', () => {
    render(
      <BloqueOperacionesPendientes hrefOperaciones="/admin/operaciones" conteo={{ incidencia: 4, alerta: 2, solicitud: 1, tarea: 2 }} />
    )

    expect(screen.getByText('Operaciones pendientes')).toBeInTheDocument()
    expect(screen.getByText('9 abiertas')).toBeInTheDocument()

    const etiquetas = screen.getAllByText(/incidencias|alertas|solicitud|tareas/)
    expect(etiquetas.map((el) => el.textContent)).toEqual(['4 incidencias', '2 alertas', '1 solicitud', '2 tareas'])
  })

  it('en singular cuando el total es 1', () => {
    render(<BloqueOperacionesPendientes hrefOperaciones="/admin/operaciones" conteo={{ incidencia: 1, alerta: 0, solicitud: 0, tarea: 0 }} />)

    expect(screen.getByText('1 abierta')).toBeInTheDocument()
  })

  it('cada fila enlaza a Operaciones filtrado por su tipo', () => {
    render(<BloqueOperacionesPendientes hrefOperaciones="/admin/operaciones" conteo={{ incidencia: 4, alerta: 2, solicitud: 1, tarea: 2 }} />)

    expect(screen.getByRole('link', { name: /incidencias/ })).toHaveAttribute('href', '/admin/operaciones?tipo=incidencia')
    expect(screen.getByRole('link', { name: /alertas/ })).toHaveAttribute('href', '/admin/operaciones?tipo=alerta')
    expect(screen.getByRole('link', { name: /solicitud/ })).toHaveAttribute('href', '/admin/operaciones?tipo=solicitud')
    expect(screen.getByRole('link', { name: /tareas/ })).toHaveAttribute('href', '/admin/operaciones?tipo=tarea')
    expect(screen.getByRole('link', { name: /Ir a operaciones/ })).toHaveAttribute('href', '/admin/operaciones')
  })
})
