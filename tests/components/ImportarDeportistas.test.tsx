import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ImportarDeportistas from '@/app/admin/personas/importar/ImportarDeportistas'
import { COLUMNAS_IMPORTAR_DEPORTISTAS } from '@/lib/deportista/importarDeportistas'

// La lectura del CSV y las altas ya están cubiertas en
// tests/api/importarDeportistas.test.ts (contra Supabase local real) y
// tests/lib/importarDeportistas.test.ts. Aquí solo la capa de cliente:
// payload hacia /api/importar-deportistas, resultado y plantilla.

function archivoCSV(contenido = COLUMNAS_IMPORTAR_DEPORTISTAS.join(';')) {
  return new File([contenido], 'deportistas.csv', { type: 'text/csv' })
}

describe('ImportarDeportistas', () => {
  it('muestra las columnas esperadas y "Importar" deshabilitado sin archivo', () => {
    render(<ImportarDeportistas />)

    expect(screen.getByRole('heading', { name: 'Importar deportistas' })).toBeInTheDocument()
    expect(screen.getByText(COLUMNAS_IMPORTAR_DEPORTISTAS.join(';'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Importar' })).toBeDisabled()
  })

  it('envía el contenido a /api/importar-deportistas y muestra el resultado por fila', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        total: 2,
        ok: 1,
        avisos: 0,
        errores: 1,
        resultados: [
          { fila: 2, estado: 'ok', mensaje: 'Ana Ruiz — Infantil A — sin cuenta' },
          { fila: 3, estado: 'error', mensaje: 'No existe ningún equipo llamado "Z".' },
        ],
      }),
    } as Response)

    render(<ImportarDeportistas />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await usuario.upload(input, archivoCSV('cabecera\nfila1'))
    await usuario.click(screen.getByRole('button', { name: 'Importar' }))

    await waitFor(() => expect(fetch).toHaveBeenCalledWith(
      '/api/importar-deportistas',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ contenidoCSV: 'cabecera\nfila1' }) })
    ))
    expect(await screen.findByText('Ana Ruiz — Infantil A — sin cuenta')).toBeInTheDocument()
    expect(screen.getByText('No existe ningún equipo llamado "Z".')).toBeInTheDocument()
    expect(screen.getByText('Total de filas')).toBeInTheDocument()
    expect(screen.queryByTestId('contrasena-temporal')).not.toBeInTheDocument()
  })

  // Feature #647: la contraseña temporal de una cuenta sin email solo aparece aquí.
  it('muestra la contraseña temporal de las filas con cuenta sin email y avisa de copiarla', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        total: 2,
        ok: 2,
        avisos: 0,
        errores: 0,
        resultados: [
          { fila: 2, estado: 'ok', mensaje: 'Ana Ruiz — sin equipo — con cuenta', contrasena: 'abcDEF234xyz' },
          { fila: 3, estado: 'ok', mensaje: 'Luis Gil — sin equipo — sin cuenta' },
        ],
      }),
    } as Response)

    render(<ImportarDeportistas />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await usuario.upload(input, archivoCSV('cabecera\nfila1'))
    await usuario.click(screen.getByRole('button', { name: 'Importar' }))

    expect(await screen.findByTestId('contrasena-temporal')).toHaveTextContent('abcDEF234xyz')
    expect(screen.getAllByTestId('contrasena-temporal')).toHaveLength(1)
    expect(screen.getByText(/contraseña temporal que no se volverá a mostrar/)).toBeInTheDocument()
  })

  it('si la API devuelve error, lo muestra sin resumen', async () => {
    const usuario = userEvent.setup()
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: false,
      json: async () => ({ error: 'No tienes permiso para importar deportistas' }),
    } as Response)

    render(<ImportarDeportistas />)
    const input = document.querySelector('input[type="file"]') as HTMLInputElement
    await usuario.upload(input, archivoCSV())
    await usuario.click(screen.getByRole('button', { name: 'Importar' }))

    expect(await screen.findByText('No tienes permiso para importar deportistas')).toBeInTheDocument()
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

    it('descarga un CSV con BOM, la cabecera y filas de ejemplo', async () => {
      const usuario = userEvent.setup()
      render(<ImportarDeportistas />)

      await usuario.click(screen.getByRole('button', { name: /Descargar plantilla de ejemplo/ }))

      const blob = crearObjectURL.mock.calls[0][0] as Blob
      const bytes = new Uint8Array(await blob.arrayBuffer())
      expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
      const contenido = await blob.text()
      expect(contenido).toContain(COLUMNAS_IMPORTAR_DEPORTISTAS.join(';'))
      expect(contenido.split('\r\n').length).toBeGreaterThan(2)
      expect(clickSpy).toHaveBeenCalledTimes(1)
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url')
    })
  })
})
