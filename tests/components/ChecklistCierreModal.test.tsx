import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChecklistCierreModal from '@/components/pabellones/ChecklistCierreModal'

const cargar = vi.fn()
const completar = vi.fn()
const reasignar = vi.fn()
const subirFoto = vi.fn()

vi.mock('@/app/entrenador/cierre-pabellon/actions', () => ({
  cargarChecklistCierre: (...args: unknown[]) => cargar(...args),
  completarChecklistCierre: (...args: unknown[]) => completar(...args),
  reasignarChecklistCierre: (...args: unknown[]) => reasignar(...args),
  subirFotoChecklist: (...args: unknown[]) => subirFoto(...args),
}))

// jsdom no tiene createImageBitmap ni lienzo: la reducción en el navegador se mockea.
const reducirFoto = vi.fn()
vi.mock('@/lib/reducirImagen', () => ({ reducirFoto: (...args: unknown[]) => reducirFoto(...args) }))

const DATOS = {
  ok: true as const,
  pabellonId: 'pab-1',
  pabellonNombre: 'Benlliure',
  fecha: '2026-10-18',
  items: [
    { id: 'i1', texto: 'Puerta cerrada', requiereFoto: true, orden: 1 },
    { id: 'i2', texto: 'Luces apagadas', requiereFoto: false, orden: 2 },
  ],
  companeros: [{ id: 'u2', nombre: 'Luis Segundo' }],
}

function abrir() {
  const props = { onCerrar: vi.fn(), onCompletado: vi.fn(), onReasignado: vi.fn() }
  render(<ChecklistCierreModal objetivo={{ tipo: 'sesion', id: 's1' }} {...props} />)
  return props
}

beforeEach(() => {
  vi.clearAllMocks()
  cargar.mockResolvedValue(DATOS)
  completar.mockResolvedValue({ ok: true })
  reasignar.mockResolvedValue({ ok: true })
  subirFoto.mockResolvedValue({ ok: true, ruta: 'cierres/pab-1/2026-10-18/1-x.jpg', subidaEn: '2026-10-18T20:41:00.000Z' })
  reducirFoto.mockImplementation(async () => ({ ok: true, foto: new File(['reducida'], 'foto.jpg', { type: 'image/jpeg' }) }))
})

describe('ChecklistCierreModal (feature #450)', () => {
  it('no deja completar hasta marcar todo y subir la foto de lo que la pide', async () => {
    const usuario = userEvent.setup()
    const props = abrir()
    await screen.findByText('Puerta cerrada')

    const completarBoton = screen.getByRole('button', { name: /completar y cerrar/i })
    expect(completarBoton).toBeDisabled()
    expect(screen.getByText(/faltan 2 de 2/i)).toBeInTheDocument()

    await usuario.click(screen.getByLabelText('Puerta cerrada'))
    await usuario.click(screen.getByLabelText('Luces apagadas'))
    expect(completarBoton).toBeDisabled()

    const foto = new File(['x'], 'puerta.jpg', { type: 'image/jpeg' })
    await usuario.upload(screen.getByLabelText('Foto de Puerta cerrada'), foto)
    await screen.findByText(/foto subida · 18\/10\/2026, 22:41/i)

    expect(completarBoton).toBeEnabled()
    await usuario.click(completarBoton)
    await waitFor(() => expect(props.onCompletado).toHaveBeenCalled())
    expect(completar).toHaveBeenCalledWith(
      { tipo: 'sesion', id: 's1' },
      {
        i1: { marcado: true, fotoRuta: 'cierres/pab-1/2026-10-18/1-x.jpg' },
        i2: { marcado: true, fotoRuta: null },
      }
    )
  })

  it('techdebt #906: sube la foto reducida en el navegador, no la original', async () => {
    const usuario = userEvent.setup()
    abrir()
    await screen.findByText('Puerta cerrada')
    const original = new File(['x'.repeat(5000)], 'IMG_0001.heic', { type: 'image/heic' })
    await usuario.upload(screen.getByLabelText('Foto de Puerta cerrada'), original)
    await screen.findByText(/foto subida/i)

    expect(reducirFoto).toHaveBeenCalledWith(original)
    const enviado = (subirFoto.mock.calls[0][0] as FormData).get('foto') as File
    expect(enviado.name).toBe('foto.jpg')
    expect(enviado.type).toBe('image/jpeg')
  })

  it('techdebt #906: si el navegador no puede leer la foto, avisa y no la sube', async () => {
    reducirFoto.mockResolvedValue({ ok: false, error: 'No se ha podido leer la imagen. Prueba con otro archivo.' })
    const usuario = userEvent.setup()
    abrir()
    await screen.findByText('Puerta cerrada')
    await usuario.upload(screen.getByLabelText('Foto de Puerta cerrada'), new File(['x'], 'a.heic', { type: 'image/heic' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/no se ha podido leer la imagen/i)
    expect(subirFoto).not.toHaveBeenCalled()
  })

  it('rechaza una foto con formato no admitido sin subirla', async () => {
    const usuario = userEvent.setup({ applyAccept: false })
    abrir()
    await screen.findByText('Puerta cerrada')
    await usuario.upload(screen.getByLabelText('Foto de Puerta cerrada'), new File(['x'], 'a.gif', { type: 'image/gif' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/formato no admitido/i)
    expect(subirFoto).not.toHaveBeenCalled()
  })

  it('reasigna la checklist a un entrenador del último turno', async () => {
    const usuario = userEvent.setup()
    const props = abrir()
    await screen.findByText('Puerta cerrada')
    await usuario.click(screen.getByRole('button', { name: /reasignar checklist/i }))
    await usuario.selectOptions(screen.getByLabelText('Reasignar a'), 'u2')
    await usuario.click(screen.getByRole('button', { name: 'Reasignar' }))
    await waitFor(() => expect(props.onReasignado).toHaveBeenCalled())
    expect(reasignar).toHaveBeenCalledWith({ tipo: 'sesion', id: 's1' }, 'u2')
  })

  it('muestra el error del servidor y no cierra', async () => {
    completar.mockResolvedValue({ ok: false, error: 'La checklist ha cambiado. Ábrela de nuevo.' })
    const usuario = userEvent.setup()
    const props = abrir()
    await screen.findByText('Puerta cerrada')
    await usuario.click(screen.getByLabelText('Puerta cerrada'))
    await usuario.click(screen.getByLabelText('Luces apagadas'))
    await usuario.upload(screen.getByLabelText('Foto de Puerta cerrada'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }))
    await screen.findByText(/foto subida/i)
    await usuario.click(screen.getByRole('button', { name: /completar y cerrar/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/ha cambiado/i)
    expect(props.onCompletado).not.toHaveBeenCalled()
  })

  it('enseña el error de carga', async () => {
    cargar.mockResolvedValue({ ok: false, error: 'Ya no hace falta pasar la checklist.' })
    abrir()
    expect(await screen.findByRole('alert')).toHaveTextContent(/ya no hace falta/i)
  })
})
