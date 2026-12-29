import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PestanaGeneral from '@/app/admin/ajustes/general/PestanaGeneral'

// Features #674 y #720 (mockup docs/mockups/adjustments/General_Desktop.png):
// idioma solo informativo; zona horaria y duración por defecto editables,
// con "Cambios sin guardar" y "Guardar cambios". Un cambio de zona se
// confirma antes de guardar.

const guardarAjustesGenerales = vi.fn()
vi.mock('@/app/admin/ajustes/general/actions', () => ({
  guardarAjustesGenerales: (entrada: unknown) => guardarAjustesGenerales(entrada),
}))

const OPCIONES_ZONA = [
  { valor: 'Atlantic/Canary', etiqueta: 'Atlantic/Canary (GMT+01:00)' },
  { valor: 'Europe/Madrid', etiqueta: 'Europe/Madrid (GMT+02:00)' },
]

function montar(eventosFuturos = 12, marcadorConfigurado = true) {
  return render(
    <PestanaGeneral
      duracionEntrenamientoMinutos={90}
      zonaHoraria="Europe/Madrid"
      opcionesZona={OPCIONES_ZONA}
      eventosFuturos={eventosFuturos}
      marcadorDirecto={false}
      marcadorConfigurado={marcadorConfigurado}
    />
  )
}

const marcador = () => screen.getByRole('switch', { name: 'Marcador en directo' })
const duracion = () => screen.getByLabelText('Duración por defecto de entrenamiento') as HTMLInputElement
const zona = () => screen.getByLabelText('Zona horaria') as HTMLSelectElement
const guardar = () => screen.getByRole('button', { name: /Guardar cambios/ })

beforeEach(() => {
  guardarAjustesGenerales.mockReset()
})

describe('PestanaGeneral', () => {
  it('muestra la zona horaria guardada, el idioma sin poder cambiarlo y la duración guardada', () => {
    montar()

    expect(zona()).toBeEnabled()
    expect(Array.from(zona().options).map((o) => o.text)).toEqual(['Atlantic/Canary (GMT+01:00)', 'Europe/Madrid (GMT+02:00)'])
    expect(zona()).toHaveDisplayValue('Europe/Madrid (GMT+02:00)')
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

  it('guarda la duración sin pedir confirmación y muestra el resultado', async () => {
    guardarAjustesGenerales.mockResolvedValue({ ok: true, duracionEntrenamientoMinutos: 60, zonaHoraria: 'Europe/Madrid', marcadorDirecto: false })
    montar()

    fireEvent.change(duracion(), { target: { value: '60' } })
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    fireEvent.click(guardar())

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/Cambios guardados/))
    expect(guardarAjustesGenerales).toHaveBeenCalledWith({ duracionEntrenamientoMinutos: 60, zonaHoraria: 'Europe/Madrid', marcadorDirecto: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
    expect(guardar()).toBeDisabled()
  })

  it('un cambio de zona pide confirmación con los eventos ya creados, y Cancelar no guarda', () => {
    montar(12)

    fireEvent.change(zona(), { target: { value: 'Atlantic/Canary' } })
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    fireEvent.click(guardar())

    const dialogo = screen.getByRole('dialog', { name: 'Cambiar la zona horaria' })
    expect(dialogo).toHaveTextContent('Europe/Madrid (GMT+02:00)')
    expect(dialogo).toHaveTextContent('Atlantic/Canary (GMT+01:00)')
    expect(dialogo).toHaveTextContent(/Los 12 entrenamientos y partidos ya creados a partir de hoy conservan su momento real/)
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(guardarAjustesGenerales).not.toHaveBeenCalled()
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
  })

  it('confirmado el cambio de zona, la guarda', async () => {
    guardarAjustesGenerales.mockResolvedValue({ ok: true, duracionEntrenamientoMinutos: 90, zonaHoraria: 'Atlantic/Canary', marcadorDirecto: false })
    montar(0)

    fireEvent.change(zona(), { target: { value: 'Atlantic/Canary' } })
    fireEvent.click(guardar())
    const dialogo = screen.getByRole('dialog', { name: 'Cambiar la zona horaria' })
    expect(dialogo).toHaveTextContent('No hay entrenamientos ni partidos creados a partir de hoy.')
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Cambiar zona horaria' }))

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/nueva zona horaria/))
    expect(guardarAjustesGenerales).toHaveBeenCalledWith({ duracionEntrenamientoMinutos: 90, zonaHoraria: 'Atlantic/Canary', marcadorDirecto: false })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(zona()).toHaveDisplayValue('Atlantic/Canary (GMT+01:00)')
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
  })

  it('muestra el error del servidor', async () => {
    guardarAjustesGenerales.mockResolvedValue({ ok: false, error: 'No tienes permiso para cambiar la configuración del club.' })
    montar()

    fireEvent.change(duracion(), { target: { value: '60' } })
    fireEvent.click(guardar())

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(/No tienes permiso/))
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
  })

  it('el marcador en directo sale desactivado y se activa con «Guardar cambios»', async () => {
    guardarAjustesGenerales.mockResolvedValue({ ok: true, duracionEntrenamientoMinutos: 90, zonaHoraria: 'Europe/Madrid', marcadorDirecto: true })
    montar()
    expect(marcador()).toHaveAttribute('aria-checked', 'false')

    fireEvent.click(marcador())
    expect(screen.getByText('Cambios sin guardar')).toBeInTheDocument()
    expect(guardarAjustesGenerales).not.toHaveBeenCalled()
    fireEvent.click(guardar())

    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('El marcador en directo está activado.'))
    expect(guardarAjustesGenerales).toHaveBeenCalledWith({ duracionEntrenamientoMinutos: 90, zonaHoraria: 'Europe/Madrid', marcadorDirecto: true })
    expect(marcador()).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText('Cambios sin guardar')).not.toBeInTheDocument()
  })

  it('sin la conexión configurada, el interruptor está deshabilitado y lo explica', () => {
    montar(12, false)

    expect(marcador()).toBeDisabled()
    expect(screen.getByText('Falta configurar la conexión con el marcador')).toBeInTheDocument()
  })
})
