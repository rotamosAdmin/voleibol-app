import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaImportarHorarios from '@/app/admin/cuadrante/importar/page'

// El parseo del CSV, la resolución de nombres a IDs y la detección de
// conflictos ya están cubiertos en tests/api/importarHorarios.test.ts
// (contra Supabase local real). Aquí solo se prueba la capa de cliente: qué
// payload arma hacia /api/importar-horarios, cómo reacciona a la respuesta,
// y la descarga de la plantilla de ejemplo.

function archivoCSV(contenido = 'equipo;dia_semana;hora_inicio;hora_fin;pabellon;cancha;entrenador') {
  return new File([contenido], 'horarios.csv', { type: 'text/csv' })
}

describe('PaginaImportarHorarios', () => {
  it('sin archivo elegido, el botón "Importar" está deshabilitado', () => {
    render(<PaginaImportarHorarios />)

    expect(screen.getByRole('button', { name: 'Importar' })).toBeDisabled()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('al elegir un archivo, habilita el botón "Importar" y muestra su nombre', async () => {
    const usuario = userEvent.setup()
    render(<PaginaImportarHorarios />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement

    await usuario.upload(input, archivoCSV())

    expect(screen.getByRole('button', { name: 'Importar' })).not.toBeDisabled()
    expect(screen.getByText('horarios.csv')).toBeInTheDocument()
  })

  it('con un archivo elegido, envía su contenido a /api/importar-horarios y muestra el resumen', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        total: 2,
        ok: 1,
        errores: 1,
        resultados: [
          { fila: 2, estado: 'ok', mensaje: 'Horario creado' },
          { fila: 3, estado: 'error', mensaje: 'Equipo no encontrado' },
        ],
      }),
    } as Response)

    render(<PaginaImportarHorarios />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await usuario.upload(input, archivoCSV('cabecera\nfila1'))

    await usuario.click(screen.getByRole('button', { name: 'Importar' }))

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      '/api/importar-horarios',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ contenidoCSV: 'cabecera\nfila1' }),
      })
    ))
    expect(await screen.findByText('Horario creado')).toBeInTheDocument()
    expect(screen.getByText('Equipo no encontrado')).toBeInTheDocument()
    expect(screen.getByText('2')).toBeInTheDocument() // total
  })

  it('si la API devuelve error, lo muestra y no renderiza ningún resumen', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'El CSV no tiene la cabecera esperada.' }),
    } as Response)

    render(<PaginaImportarHorarios />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await usuario.upload(input, archivoCSV())

    await usuario.click(screen.getByRole('button', { name: 'Importar' }))

    expect(await screen.findByText('El CSV no tiene la cabecera esperada.')).toBeInTheDocument()
    expect(screen.queryByText('Total de filas')).not.toBeInTheDocument()
  })

  describe('descargar plantilla de ejemplo', () => {
    const crearObjectURL = vi.fn((_blob: Blob) => 'blob:mock-url')
    const revokeObjectURL = vi.fn()
    let clickSpy: ReturnType<typeof vi.spyOn>
    let originalCreate: typeof URL.createObjectURL
    let originalRevoke: typeof URL.revokeObjectURL

    beforeEach(() => {
      originalCreate = URL.createObjectURL
      originalRevoke = URL.revokeObjectURL
      URL.createObjectURL = crearObjectURL
      URL.revokeObjectURL = revokeObjectURL
      crearObjectURL.mockClear()
      revokeObjectURL.mockClear()
      clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    })

    afterEach(() => {
      URL.createObjectURL = originalCreate
      URL.revokeObjectURL = originalRevoke
      clickSpy.mockRestore()
    })

    it('genera un CSV con la cabecera y las 2 filas de ejemplo, y limpia el object URL', async () => {
      const usuario = userEvent.setup()
      render(<PaginaImportarHorarios />)

      await usuario.click(screen.getByRole('button', { name: /Descargar plantilla de ejemplo/ }))

      expect(crearObjectURL).toHaveBeenCalledTimes(1)
      const blob = crearObjectURL.mock.calls[0][0] as Blob
      const contenido = await blob.text()
      expect(contenido).toContain('equipo;dia_semana;hora_inicio;hora_fin;pabellon;cancha;entrenador')
      expect(contenido).toContain('Infantil A ADS;Martes;17:00;18:30;Pabellón Norte;Pista 1;Ana Ruiz')
      expect(contenido).toContain('Cadete Masculino;Jueves;18:00;19:30;Pabellón Sur;Pista única;Marcos Díaz')
      expect(clickSpy).toHaveBeenCalledTimes(1)
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
    })
  })
})
