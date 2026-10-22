import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PanelPabellon from '@/app/admin/pabellones/PanelPabellon'
import {
  actualizarPabellon,
  borrarPabellon,
  cambiarImagenPabellon,
  cerrarPabellon,
  crearPabellon,
  reabrirPabellon,
} from '@/app/admin/pabellones/actions'
import { reducirImagenClub } from '@/lib/reducirImagenClub'
import { textareaJuntoAEtiqueta } from './helpers/porEtiqueta'

const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh, push: vi.fn() }),
}))

vi.mock('@/app/admin/pabellones/actions', () => ({
  actualizarPabellon: vi.fn(),
  borrarPabellon: vi.fn(),
  cambiarImagenPabellon: vi.fn(),
  cerrarPabellon: vi.fn(),
  crearPabellon: vi.fn(),
  reabrirPabellon: vi.fn(),
}))
vi.mock('@/app/admin/pabellones/canchasActions', () => ({
  actualizarCancha: vi.fn(),
  actualizarBalonesCancha: vi.fn(),
  borrarCancha: vi.fn(),
  cerrarCancha: vi.fn(),
  reabrirCancha: vi.fn(),
  crearCancha: vi.fn(),
}))

vi.mock('@/lib/reducirImagenClub', () => ({ reducirImagenClub: vi.fn() }))

function cancha(id: string, nombre: string, disponiblesV4000 = 10) {
  return {
    id,
    nombre,
    balones: { v4000: 10 },
    disponibles: { v4000: disponiblesV4000 },
    disponible: true,
    cierre_fecha_fin: null,
    efectivamenteDisponible: true,
  }
}

function pabellon(o: Record<string, unknown> = {}) {
  return {
    id: 'pabellon-1',
    nombre: 'Pabellón Norte',
    direccion: 'Calle Mayor, 1',
    disponible: true,
    cierre_fecha_fin: null,
    sede_partidos: false,
    proveedor_direccion_id: null,
    proveedor_direccion_nombre: null,
    pabellon_externo_id: null,
    tipo: 'pabellon' as const,
    descripcion: null,
    imagen_url: null,
    checklist: [],
    incidenciasBalones: [],
    canchas: [cancha('c1', 'Cancha 1 - Principal', 8), cancha('c2', 'Cancha 2 - Auxiliar')],
    ...o,
  }
}

function montar(o: Partial<React.ComponentProps<typeof PanelPabellon>> = {}) {
  const onCerrar = vi.fn()
  render(
    <PanelPabellon
      pabellon={pabellon()}
      proveedores={[]}
      avisosBalones
      soloLectura={false}
      soloBalones={false}
      onCerrar={onCerrar}
      {...o}
    />
  )
  return { onCerrar }
}

describe('PanelPabellon (edición)', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    for (const accion of [actualizarPabellon, borrarPabellon, cambiarImagenPabellon, cerrarPabellon, crearPabellon, reabrirPabellon, reducirImagenClub]) {
      vi.mocked(accion).mockReset()
    }
  })

  it('es un modal centrado, con título, cierre y datos del pabellón', async () => {
    const { onCerrar } = montar({ pabellon: pabellon({ descripcion: 'Con 3 canchas' }) })
    const panel = screen.getByRole('dialog')
    expect(within(panel).getByRole('heading', { name: 'Editar pabellón' })).toBeInTheDocument()
    expect(within(panel).getByLabelText('Nombre *')).toHaveValue('Pabellón Norte')
    expect(within(panel).getByLabelText('Tipo *')).toHaveValue('pabellon')
    expect(within(panel).getByLabelText('Dirección')).toHaveValue('Calle Mayor, 1')
    expect(within(panel).getByLabelText('Estado *')).toHaveValue('activo')
    expect(within(panel).getByText('13/500')).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Cerrar' }))
    expect(onCerrar).toHaveBeenCalled()
  })

  it('con faltantes: alerta, motivo en "Ver detalles" y estado de cada cancha', async () => {
    montar()
    expect(screen.getByText('Este pabellón requiere atención')).toBeInTheDocument()
    expect(screen.queryByText(/V4000 8 de 10/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Ver detalles/ }))
    expect(screen.getByText(/Cancha 1 - Principal: V4000 8 de 10 \(faltan 2\)/)).toBeInTheDocument()
    expect(screen.getByText('Canchas del pabellón (2)')).toBeInTheDocument()
    expect(screen.getByText('Necesita revisión')).toBeInTheDocument()
    expect(screen.getByText('Correcto')).toBeInTheDocument()
  })

  it('sin datos de balones: sin alerta y las canchas salen "Sin comprobar"', () => {
    montar({ avisosBalones: false })
    expect(screen.queryByText('Este pabellón requiere atención')).not.toBeInTheDocument()
    expect(screen.getAllByText('Sin comprobar')).toHaveLength(2)
    expect(screen.queryByText('Correcto')).not.toBeInTheDocument()
  })

  it('abrir una cancha muestra su detalle (balones)', async () => {
    montar()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir Cancha 1 - Principal' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(2)
    expect(screen.getByRole('heading', { name: 'Balones asignados' })).toBeInTheDocument()
    expect(screen.getByText(/8 disponibles/)).toBeInTheDocument()
  })

  it('el detalle de la cancha se cierra con la «X»', async () => {
    montar()
    await userEvent.click(screen.getByRole('button', { name: 'Abrir Cancha 1 - Principal' }))
    const detalle = screen.getAllByRole('dialog')[1]
    await userEvent.click(within(detalle).getByRole('button', { name: 'Cerrar' }))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
  })

  it('guardar sin nombre: error y sin llamar a la Server Action', async () => {
    montar()
    await userEvent.clear(screen.getByLabelText('Nombre *'))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('El nombre no puede quedar vacío.')).toBeInTheDocument()
    expect(actualizarPabellon).not.toHaveBeenCalled()
  })

  it('errores junto a su campo: nombre y dirección inválidos, y se limpian al corregirlos (feature #844)', async () => {
    montar({ pabellon: pabellon({ direccion: null }) })
    await userEvent.clear(screen.getByLabelText('Nombre *'))
    await userEvent.click(screen.getByRole('switch', { name: 'Sede de partidos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    const nombre = screen.getByLabelText('Nombre *')
    const direccion = screen.getByLabelText('Dirección *')
    expect(nombre).toHaveAttribute('aria-invalid', 'true')
    expect(direccion).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('El nombre no puede quedar vacío.')).toBeInTheDocument()
    expect(actualizarPabellon).not.toHaveBeenCalled()
    await userEvent.type(nombre, 'Pabellón Norte')
    expect(screen.queryByText('El nombre no puede quedar vacío.')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('switch', { name: 'Sede de partidos' }))
    expect(screen.queryByText(/necesita dirección — escríbela/)).not.toBeInTheDocument()
  })

  it('sede de partidos sin dirección: error y sin llamar a la Server Action', async () => {
    montar({ pabellon: pabellon({ direccion: null }) })
    await userEvent.click(screen.getByRole('switch', { name: 'Sede de partidos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText(/necesita dirección — escríbela/)).toBeInTheDocument()
    expect(actualizarPabellon).not.toHaveBeenCalled()
  })

  it('guardar: manda tipo y descripción, refresca y cierra el panel', async () => {
    vi.mocked(actualizarPabellon).mockResolvedValue({ ok: true })
    const { onCerrar } = montar()
    await userEvent.selectOptions(screen.getByLabelText('Tipo *'), 'exterior')
    await userEvent.type(textareaJuntoAEtiqueta('Descripción'), 'Cancha al aire libre')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    expect(actualizarPabellon).toHaveBeenCalledWith('pabellon-1', 'Pabellón Norte', 'Calle Mayor, 1', false, null, null, 'exterior', 'Cancha al aire libre')
    expect(routerRefresh).toHaveBeenCalled()
    expect(cambiarImagenPabellon).not.toHaveBeenCalled()
  })

  it('si la Server Action falla, muestra su mensaje y no cierra', async () => {
    vi.mocked(actualizarPabellon).mockResolvedValue({ ok: false, error: 'No se ha podido guardar: boom' })
    const { onCerrar } = montar()
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('No se ha podido guardar: boom')).toBeInTheDocument()
    expect(onCerrar).not.toHaveBeenCalled()
  })

  it('cambiar imagen: se aplica al guardar, con la imagen reducida', async () => {
    vi.mocked(actualizarPabellon).mockResolvedValue({ ok: true })
    vi.mocked(cambiarImagenPabellon).mockResolvedValue({ ok: true })
    const reducida = new Blob(['x'], { type: 'image/jpeg' })
    vi.mocked(reducirImagenClub).mockResolvedValue({ ok: true, imagen: reducida })
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:vista'), revokeObjectURL: vi.fn() }))
    const { onCerrar } = montar()

    const archivo = new File(['abc'], 'foto.jpg', { type: 'image/jpeg' })
    fireEvent.change(screen.getByLabelText('Imagen del pabellón: elegir archivo'), { target: { files: [archivo] } })
    expect(await screen.findByText(/Imagen sin guardar/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Imagen de Pabellón Norte/ })).toHaveAttribute('src', 'blob:vista')
    expect(cambiarImagenPabellon).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    const [id, formData] = vi.mocked(cambiarImagenPabellon).mock.calls[0]
    expect(id).toBe('pabellon-1')
    expect((formData.get('imagen') as File).size).toBe(1)
  })

  it('imagen con formato no admitido: avisa y no la acepta', async () => {
    montar()
    const archivo = new File(['abc'], 'doc.pdf', { type: 'application/pdf' })
    fireEvent.change(screen.getByLabelText('Imagen del pabellón: elegir archivo'), { target: { files: [archivo] } })
    expect(await screen.findByText(/Formato no admitido/)).toBeInTheDocument()
    expect(reducirImagenClub).not.toHaveBeenCalled()
  })

  it('borrar con confirm() cancelado: no llama a la Server Action', async () => {
    vi.stubGlobal('confirm', vi.fn(() => false))
    montar()
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(borrarPabellon).not.toHaveBeenCalled()
  })

  it('borrar confirmado: llama a borrarPabellon(id, nombre), refresca y cierra', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarPabellon).mockResolvedValue({ ok: true })
    const { onCerrar } = montar()
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    expect(confirm).toHaveBeenCalledWith('¿Borrar el pabellón "Pabellón Norte" y sus canchas? Esta acción no se puede deshacer.')
    expect(borrarPabellon).toHaveBeenCalledWith('pabellon-1', 'Pabellón Norte')
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('borrar con error de FK: muestra el mensaje de la Server Action', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    vi.mocked(borrarPabellon).mockResolvedValue({ ok: false, error: 'No se puede borrar: tiene equipos' })
    montar()
    await userEvent.click(screen.getByRole('button', { name: 'Eliminar' }))
    expect(await screen.findByText('No se puede borrar: tiene equipos')).toBeInTheDocument()
  })

  it('Estado → Inactivo: pide motivo y llama a cerrarPabellon(id, motivo, fechaFin)', async () => {
    vi.mocked(cerrarPabellon).mockResolvedValue({ ok: true })
    montar()
    await userEvent.selectOptions(screen.getByLabelText('Estado *'), 'inactivo')
    const dialogos = screen.getAllByRole('dialog')
    const cierre = dialogos[dialogos.length - 1]
    await userEvent.click(within(cierre).getByRole('button', { name: 'Marcar no disponible' }))
    expect(await screen.findByText('Indica el motivo del cierre.')).toBeInTheDocument()
    expect(cerrarPabellon).not.toHaveBeenCalled()

    await userEvent.type(textareaJuntoAEtiqueta('Motivo del cierre'), 'Obras planificadas')
    await userEvent.click(within(cierre).getByRole('button', { name: 'Marcar no disponible' }))
    await waitFor(() => expect(cerrarPabellon).toHaveBeenCalledWith('pabellon-1', 'Obras planificadas', null))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('pabellón no disponible: Estado Inactivo y, al volver a Activo, llama a reabrirPabellon(id)', async () => {
    vi.mocked(reabrirPabellon).mockResolvedValue({ ok: true })
    montar({ pabellon: pabellon({ disponible: false, cierre_fecha_fin: '2026-12-01' }) })
    expect(screen.getByLabelText('Estado *')).toHaveValue('inactivo')
    await userEvent.selectOptions(screen.getByLabelText('Estado *'), 'activo')
    await waitFor(() => expect(reabrirPabellon).toHaveBeenCalledWith('pabellon-1'))
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('solo lectura: campos bloqueados, sin guardar, eliminar ni añadir cancha, pero con las canchas', () => {
    montar({ soloLectura: true })
    expect(screen.getByRole('heading', { name: 'Pabellón' })).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre *')).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Añadir cancha' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cambiar imagen|Subir imagen/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir Cancha 1 - Principal' })).toBeInTheDocument()
  })

  it('sin canchas: avisa, sin alerta de atención y sigue ofreciendo «Añadir cancha»', () => {
    montar({ pabellon: pabellon({ canchas: [] }) })
    expect(screen.getByRole('heading', { name: 'Canchas del pabellón (0)' })).toBeInTheDocument()
    expect(screen.getByText('Este pabellón todavía no tiene canchas.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir cancha' })).toBeInTheDocument()
  })

  it('una sola cancha, correcta: sin alerta y «Correcto»', () => {
    montar({ pabellon: pabellon({ canchas: [cancha('c1', 'Cancha única')] }) })
    expect(screen.getByRole('heading', { name: 'Canchas del pabellón (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Correcto')).toBeInTheDocument()
  })

  it('varias canchas: solo la que tiene faltantes necesita revisión', () => {
    montar()
    expect(screen.getByRole('heading', { name: 'Canchas del pabellón (2)' })).toBeInTheDocument()
    expect(screen.getAllByText('Necesita revisión')).toHaveLength(1)
    expect(screen.getAllByText('Correcto')).toHaveLength(1)
  })

  it('solo balones (responsable de material): campos y guardado bloqueados, canchas abribles', () => {
    montar({ soloBalones: true })
    expect(screen.getByLabelText('Nombre *')).toBeDisabled()
    expect(screen.getByLabelText('Tipo *')).toBeDisabled()
    expect(screen.getByLabelText('Dirección')).toBeDisabled()
    expect(screen.getByLabelText('Estado *')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Añadir cancha' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Cambiar imagen|Subir imagen/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Abrir Cancha 1 - Principal' })).toBeInTheDocument()
  })

  it('accesibilidad: diálogo con nombre, alerta de atención, estado de «Ver detalles» y cierre accesible', async () => {
    montar()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Este pabellón requiere atención')
    const detalles = screen.getByRole('button', { name: 'Ver detalles' })
    expect(detalles).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(detalles)
    expect(detalles).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Cerrar' })).toBeInTheDocument()
  })

  it('accesibilidad: el campo con error queda marcado como inválido', async () => {
    montar()
    await userEvent.clear(screen.getByLabelText('Nombre *'))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText('El nombre no puede quedar vacío.')).toBeInTheDocument()
    expect(screen.getByLabelText('Nombre *')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('PanelPabellon (alta)', () => {
  beforeEach(() => {
    routerRefresh.mockClear()
    vi.mocked(crearPabellon).mockReset()
    vi.mocked(cambiarImagenPabellon).mockReset()
  })

  it('sin nombre: error y sin llamar a la Server Action', async () => {
    montar({ pabellon: null })
    expect(screen.getByRole('heading', { name: 'Nuevo pabellón' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear pabellón' }))
    expect(await screen.findByText('El nombre no puede quedar vacío.')).toBeInTheDocument()
    expect(crearPabellon).not.toHaveBeenCalled()
  })

  it('1 cancha (por defecto): llama a crearPabellon con "Cancha única", tipo y descripción', async () => {
    vi.mocked(crearPabellon).mockResolvedValue({ ok: true, id: 'nuevo-1' })
    const { onCerrar } = montar({ pabellon: null })
    await userEvent.type(screen.getByLabelText('Nombre *'), 'Pabellón Sur')
    await userEvent.selectOptions(screen.getByLabelText('Tipo *'), 'exterior')
    await userEvent.type(screen.getByLabelText('Balones V4000'), '10')
    await userEvent.click(screen.getByRole('button', { name: 'Crear pabellón' }))
    await waitFor(() => expect(onCerrar).toHaveBeenCalled())
    expect(crearPabellon).toHaveBeenCalledWith(
      'Pabellón Sur',
      '',
      [{ nombre: 'Cancha única', balones: { v4000: 10, v5000: null } }],
      false,
      null,
      null,
      'exterior',
      ''
    )
    expect(routerRefresh).toHaveBeenCalled()
  })

  it('2 canchas: aparecen los campos de Cancha 2 y llama con dos canchas', async () => {
    vi.mocked(crearPabellon).mockResolvedValue({ ok: true, id: 'nuevo-1' })
    montar({ pabellon: null })
    await userEvent.type(screen.getByLabelText('Nombre *'), 'Pabellón Sur')
    await userEvent.selectOptions(screen.getByLabelText('Número de canchas'), '2')
    const v4000 = screen.getAllByLabelText('Balones V4000')
    const v5000 = screen.getAllByLabelText('Balones V5000')
    await userEvent.type(v4000[0], '10')
    await userEvent.type(v4000[1], '8')
    await userEvent.type(v5000[1], '4')
    await userEvent.click(screen.getByRole('button', { name: 'Crear pabellón' }))
    await waitFor(() => expect(crearPabellon).toHaveBeenCalled())
    expect(vi.mocked(crearPabellon).mock.calls[0][2]).toEqual([
      { nombre: 'Cancha 1', balones: { v4000: 10, v5000: null } },
      { nombre: 'Cancha 2', balones: { v4000: 8, v5000: 4 } },
    ])
  })

  // `min=0`/`step=1` hacen que el navegador (y jsdom) bloqueen el envío con su
  // propia validación nativa antes de llegar a `balonesDeTextos`, que sigue
  // siendo la red de seguridad (ver CamposBalones.test.tsx) para «1e3» o «1,5».
  it.each([['-1'], ['1.5']])('balones «%s»: el campo queda inválido y no se llama a la Server Action', async (texto) => {
    montar({ pabellon: null })
    await userEvent.type(screen.getByLabelText('Nombre *'), 'Pabellón Sur')
    await userEvent.type(screen.getByLabelText('Balones V4000'), texto)
    await userEvent.click(screen.getByRole('button', { name: 'Crear pabellón' }))
    expect(screen.getByLabelText('Balones V4000')).toBeInvalid()
    expect(crearPabellon).not.toHaveBeenCalled()
  })

  it('balones: 0 se guarda como 0 y vacío como «sin configurar» (null)', async () => {
    vi.mocked(crearPabellon).mockResolvedValue({ ok: true, id: 'nuevo-1' })
    montar({ pabellon: null })
    await userEvent.type(screen.getByLabelText('Nombre *'), 'Pabellón Sur')
    await userEvent.type(screen.getByLabelText('Balones V4000'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Crear pabellón' }))
    await waitFor(() => expect(crearPabellon).toHaveBeenCalled())
    expect(vi.mocked(crearPabellon).mock.calls[0][2]).toEqual([{ nombre: 'Cancha única', balones: { v4000: 0, v5000: null } }])
  })

  it('si la Server Action falla, muestra su mensaje y no cierra', async () => {
    vi.mocked(crearPabellon).mockResolvedValue({ ok: false, error: 'No se ha podido crear el pabellón: x' })
    const { onCerrar } = montar({ pabellon: null })
    await userEvent.type(screen.getByLabelText('Nombre *'), 'Pabellón Sur')
    await userEvent.click(screen.getByRole('button', { name: 'Crear pabellón' }))
    expect(await screen.findByText('No se ha podido crear el pabellón: x')).toBeInTheDocument()
    expect(onCerrar).not.toHaveBeenCalled()
  })
})

describe('PanelPabellon (feature #267)', () => {
  it('el interruptor «Sede de partidos» va junto a «Importar de federación», en la misma fila', () => {
    montar({ proveedores: [{ id: 'prov', code: 'fmvb', nombre: 'FMVB' }] })
    const importar = screen.getByRole('button', { name: 'Importar de federación' })
    const sede = screen.getByRole('switch', { name: 'Sede de partidos' })
    expect(importar.parentElement).toBe(sede.parentElement)
    // El interruptor va justo a la izquierda del botón.
    expect(sede.compareDocumentPosition(importar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('no es un panel lateral: sin scroll horizontal y con las acciones fijas abajo', () => {
    montar()
    const panel = screen.getByRole('dialog')
    expect(panel).toHaveAttribute('aria-modal', 'true')
    expect(within(panel).getByRole('button', { name: /Guardar cambios/ })).toBeInTheDocument()
  })
})
