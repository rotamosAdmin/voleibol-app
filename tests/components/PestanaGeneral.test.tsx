import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PestanaGeneral from '@/app/admin/ajustes/general/PestanaGeneral'

// Feature #674 (mockup docs/mockups/adjustments/General_Desktop.png): zona
// horaria e idioma solo informativos; duración por defecto editable con
// validación, "Cambios sin guardar" y "Guardar cambios".

const guardarAjustesGenerales = vi.fn()
vi.mock('@/app/admin/ajustes/general/actions', () => ({
  guardarAjustesGenerales: (entrada: unknown) => guardarAjustesGenerales(entrada),
}))

function montar() {
  return render(<PestanaGeneral duracionEntrenamientoMinutos={90} zonaHoraria="Europe/Madrid (GMT+02:00)" />)
}

const duracion = () => screen.getByLabelText('Duración por defecto de entrenamiento') as HTMLInputElement
const guardar = () => screen.getByRole('button', { name: /Guardar cambios/ })

beforeEach(() => {
  guardarAjustesGenerales.mockReset()
})

describe('PestanaGeneral', () => {
  it('muestra zona horaria e idioma sin poder cambiarlos, y la duración guardada', () => {
    montar()

    const zona = screen.getByLabelText('Zona horaria') as HTMLSelectElement
    expect(zona).toBeDisabled()
    expect(zona.options).toHaveLength(1)
    expect(zona).toHaveDisplayValue('Europe/Madrid (GMT+02:00)')
    const idioma = screen.getByLabelText('Idioma') as HTMLSelectElement
    expect(idioma).toBeDisabled()
    expect(Array.from(idioma.options).map((o) => o.text)).toEqual(['Español'])
    expect(duracion().value).toBe('90')
    expect(screen.getByText('minutos')).toBeInTheDocument()
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
    expect(guardar()).toBeDisabled()
    // Fuera de alcance (#674): esa regla no existe / es de Temporadas.
    expect(screen.queryByText(/Antelación/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Organizaciones/)).not.toBeInTheDocument()
  })

  it('explica el error de rango y no deja guardar', () => {
    montar()

    fireEvent.change(duracion(), { target: { value: '200' } })

    expect(screen.getByText(/entre 15 y 180 minutos/)).toBeInTheDocument()
    expect(duracion()).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    expect(guardar()).toBeDisabled()
  })

  it('guarda explícitamente y muestra el resultado', async () => {
    guardarAjustesGenerales.mockResolvedValue({ ok: true, duracionEntrenamientoMinutos: 60 })
    montar()

    fireEvent.change(duracion(), { target: { value: '60' } })
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    fireEvent.click(guardar())

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Cambios guardados/))
    expect(guardarAjustesGenerales).toHaveBeenCalledWith({ duracionEntrenamientoMinutos: 60 })
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
    expect(guardar()).toBeDisabled()
  })

  it('muestra el error del servidor', async () => {
    guardarAjustesGenerales.mockResolvedValue({ ok: false, error: 'No tienes permiso para cambiar la configuración del club.' })
    montar()

    fireEvent.change(duracion(), { target: { value: '60' } })
    fireEvent.click(guardar())

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/No tienes permiso/))
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
  })
})
