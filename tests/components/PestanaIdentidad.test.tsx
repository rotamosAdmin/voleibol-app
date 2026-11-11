import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import PestanaIdentidad from '@/app/admin/ajustes/identidad/PestanaIdentidad'
import type { IdentidadClub } from '@/lib/club'

// Feature #672 (mockup docs/mockups/adjustments/Identidad_Desktop.png):
// pestaña Identidad — datos en solo lectura, "Editar" en un Modal, imágenes
// y "Guardar cambios" / "Descartar cambios" con aviso de cambios pendientes.

const guardarIdentidadClub = vi.fn()
const exportarConfiguracionClub = vi.fn()
vi.mock('@/app/admin/ajustes/identidad/actions', () => ({
  guardarIdentidadClub: (fd: FormData) => guardarIdentidadClub(fd),
  exportarConfiguracionClub: () => exportarConfiguracionClub(),
}))
const refrescar = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: refrescar }) }))
const reducirImagenClub = vi.fn()
vi.mock('@/lib/reducirImagenClub', () => ({
  reducirImagenClub: (archivo: File, tipo: string) => reducirImagenClub(archivo, tipo),
}))

const IDENTIDAD: IdentidadClub = {
  nombre: 'Club Voleibol Collado Villalba',
  nombreCorto: 'Collado Villalba',
  nombreApp: 'Voleibol CVillalba',
  subtitulo: 'Club de Voleibol',
  ciudad: 'Collado Villalba, Madrid',
  emailContacto: 'club@cvillalba.es',
  telefono: '+34 600 000 000',
  web: 'https://www.cvillalba.es',
  descripcion: 'Club de voleibol de Collado Villalba.',
  cif: 'G12345678',
  numeroRegistro: 'CAM-5678',
  fechaConstitucion: '2005-03-15',
  redInstagram: 'cvillalba',
  redX: null,
  redFacebook: null,
  redYoutube: null,
  escudoUrl: '/escudo.png',
  loginImagenUrl: '/login-hero.png',
}

const VERSION = { version: '1.0.0', fechaCompilacion: '2026-10-09T23:32:00.000Z' }

function montar() {
  return render(<PestanaIdentidad identidad={IDENTIDAD} version={VERSION} />)
}

function botonGuardar() {
  return screen.getByRole('button', { name: /Guardar cambios/ })
}

function editarCiudad(valor: string) {
  fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
  const dialogo = screen.getByRole('dialog', { name: 'Datos del club' })
  fireEvent.change(within(dialogo).getByLabelText('Ciudad'), { target: { value: valor } })
  fireEvent.click(within(dialogo).getByRole('button', { name: 'Aplicar' }))
}

beforeEach(() => {
  guardarIdentidadClub.mockReset()
  exportarConfiguracionClub.mockReset()
  reducirImagenClub.mockReset()
  refrescar.mockReset()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:vista'), revokeObjectURL: vi.fn() }))
})

describe('PestanaIdentidad', () => {
  it('muestra los datos del club, las imágenes y la versión, sin cambios pendientes', () => {
    montar()

    expect(screen.getByRole('heading', { name: 'Club Voleibol Collado Villalba' })).toBeInTheDocument()
    expect(screen.getByText('Club de Voleibol')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'www.cvillalba.es' })).toHaveAttribute('href', 'https://www.cvillalba.es')
    expect(screen.getByText('15/03/2005')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Instagram: @cvillalba' })).toHaveAttribute('href', 'https://www.instagram.com/cvillalba')
    expect(screen.getByAltText('Vista previa: escudo del club')).toHaveAttribute('src', '/escudo.png')
    expect(screen.getByText('v1.0.0')).toBeInTheDocument()
    // Feature #1075: versión y fecha de despliegue (en la zona del club, sin hora); sin entorno ni migración.
    expect(screen.getByText('10/10/2026')).toBeInTheDocument()
    expect(screen.queryByText(/Entorno|Base de datos|identidad-club/)).not.toBeInTheDocument()
    expect(screen.getByText('Los cambios no se aplicarán hasta que los guardes.')).toBeInTheDocument()
    expect(botonGuardar()).toBeDisabled()
  })

  // Feature #1020: el nombre de la app se ve en los datos, no solo al editar.
  it('muestra el nombre de la aplicación y, sin él, el nombre corto', () => {
    const { unmount } = montar()
    expect(screen.getByText('Voleibol CVillalba')).toBeInTheDocument()
    unmount()

    render(<PestanaIdentidad identidad={{ ...IDENTIDAD, nombreApp: null }} version={VERSION} />)
    expect(screen.getByText('Collado Villalba (nombre corto)')).toBeInTheDocument()
  })

  it('"Editar" abre el formulario; "Aplicar" deja el cambio pendiente y "Descartar" lo deshace', () => {
    montar()

    editarCiudad('Galapagar, Madrid')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Galapagar, Madrid')).toBeInTheDocument()
    expect(screen.getByText('Tienes cambios sin guardar.')).toBeInTheDocument()
    expect(botonGuardar()).toBeEnabled()

    fireEvent.click(screen.getByRole('button', { name: /Descartar cambios/ }))

    expect(screen.getByText('Collado Villalba, Madrid')).toBeInTheDocument()
    expect(botonGuardar()).toBeDisabled()
  })

  it('el formulario marca los obligatorios y valida junto al campo', () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Datos del club' })

    expect(within(dialogo).getByLabelText('Nombre oficial *')).toBeInTheDocument()
    expect(within(dialogo).getByLabelText('Nombre corto *')).toBeInTheDocument()
    fireEvent.change(within(dialogo).getByLabelText('Nombre corto *'), { target: { value: '' } })
    fireEvent.change(within(dialogo).getByLabelText('Email de contacto'), { target: { value: 'club@' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Aplicar' }))

    expect(within(dialogo).getByText('Este campo es obligatorio.')).toBeInTheDocument()
    expect(within(dialogo).getByText('Email no válido.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('guarda la pestaña completa y confirma solo tras la respuesta del servidor', async () => {
    let resolver!: (valor: unknown) => void
    guardarIdentidadClub.mockReturnValue(new Promise((r) => (resolver = r)))
    montar()
    editarCiudad('Galapagar, Madrid')

    fireEvent.click(botonGuardar())

    expect(screen.getByRole('button', { name: /Guardando/ })).toBeDisabled()
    expect(screen.queryByText('Cambios guardados.')).not.toBeInTheDocument()
    const enviado = guardarIdentidadClub.mock.calls[0][0] as FormData
    expect(JSON.parse(enviado.get('datos') as string)).toMatchObject({ ciudad: 'Galapagar, Madrid', nombre: IDENTIDAD.nombre })

    resolver({ ok: true, identidad: { ...IDENTIDAD, ciudad: 'Galapagar, Madrid' } })

    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument()
    expect(screen.getByText('Los cambios no se aplicarán hasta que los guardes.')).toBeInTheDocument()
    expect(botonGuardar()).toBeDisabled()
  })

  it('si el guardado falla, mantiene lo editado y muestra el error', async () => {
    guardarIdentidadClub.mockResolvedValue({ ok: false, error: 'No se han podido guardar los cambios. Inténtalo de nuevo.' })
    montar()
    editarCiudad('Galapagar, Madrid')

    fireEvent.click(botonGuardar())

    expect(await screen.findByRole('alert')).toHaveTextContent('No se han podido guardar los cambios.')
    expect(screen.getByText('Galapagar, Madrid')).toBeInTheDocument()
    expect(botonGuardar()).toBeEnabled()
  })

  it('con errores de campo del servidor, reabre el formulario señalándolos', async () => {
    guardarIdentidadClub.mockResolvedValue({ ok: false, error: 'Revisa los campos marcados.', errores: { web: 'Dirección web no válida.' } })
    montar()
    editarCiudad('Galapagar, Madrid')

    fireEvent.click(botonGuardar())

    const dialogo = await screen.findByRole('dialog', { name: 'Datos del club' })
    expect(within(dialogo).getByText('Dirección web no válida.')).toBeInTheDocument()
  })

  it('valida el tipo de la imagen elegida antes de procesarla', () => {
    montar()

    fireEvent.change(screen.getByLabelText('Escudo del club: elegir archivo'), {
      target: { files: [new File(['x'], 'escudo.gif', { type: 'image/gif' })] },
    })

    expect(screen.getByRole('alert')).toHaveTextContent('Formato no admitido (image/gif). Usa PNG, JPG o WEBP.')
    expect(reducirImagenClub).not.toHaveBeenCalled()
    expect(botonGuardar()).toBeDisabled()
  })

  it('una imagen nueva se previsualiza y se envía al guardar', async () => {
    const reducida = new Blob(['png'], { type: 'image/png' })
    reducirImagenClub.mockResolvedValue({ ok: true, imagen: reducida })
    guardarIdentidadClub.mockResolvedValue({ ok: true, identidad: IDENTIDAD })
    montar()

    fireEvent.change(screen.getByLabelText('Escudo del club: elegir archivo'), {
      target: { files: [new File(['x'], 'escudo.png', { type: 'image/png' })] },
    })

    await waitFor(() => expect(screen.getByAltText('Vista previa: escudo del club')).toHaveAttribute('src', 'blob:vista'))
    expect(screen.getByText('· Cambio sin guardar')).toBeInTheDocument()
    fireEvent.click(botonGuardar())
    await screen.findByText('Cambios guardados.')
    const enviado = guardarIdentidadClub.mock.calls[0][0] as FormData
    expect(enviado.get('imagen-escudo')).toBeInstanceOf(Blob)
    expect(enviado.get('eliminar-escudo')).toBeNull()
  })

  it('"Eliminar" quita la imagen de la vista previa y se envía al guardar', async () => {
    guardarIdentidadClub.mockResolvedValue({ ok: true, identidad: { ...IDENTIDAD, loginImagenUrl: null } })
    montar()

    const bloque = screen.getByRole('group', { name: 'Imagen login' })
    fireEvent.click(within(bloque).getByRole('button', { name: /Eliminar/ }))

    expect(within(bloque).getByText('Sin imagen')).toBeInTheDocument()
    expect(within(bloque).getByRole('button', { name: /Subir imagen/ })).toBeInTheDocument()
    fireEvent.click(botonGuardar())
    await screen.findByText('Cambios guardados.')
    expect((guardarIdentidadClub.mock.calls[0][0] as FormData).get('eliminar-login')).toBe('1')
  })

  it('avisa antes de salir por un enlace interno con cambios sin guardar', () => {
    const confirmar = vi.fn(() => false)
    vi.stubGlobal('confirm', confirmar)
    render(
      <>
        <a href="/admin/personas">Personas</a>
        <PestanaIdentidad identidad={IDENTIDAD} version={VERSION} />
      </>
    )
    const enlace = screen.getByRole('link', { name: 'Personas' })

    // Sin cambios, no pregunta.
    fireEvent.click(enlace)
    expect(confirmar).not.toHaveBeenCalled()

    editarCiudad('Galapagar, Madrid')
    const evento = new MouseEvent('click', { bubbles: true, cancelable: true })
    enlace.dispatchEvent(evento)

    expect(confirmar).toHaveBeenCalledWith('Tienes cambios sin guardar en Identidad. ¿Salir y descartarlos?')
    expect(evento.defaultPrevented).toBe(true)
  })

  describe('Exportar configuración (feature #677)', () => {
    it('descarga el JSON que devuelve el servidor con su nombre', async () => {
      exportarConfiguracionClub.mockResolvedValue({ ok: true, nombreArchivo: 'configuracion-collado-villalba-2026-10-10.json', contenido: '{}' })
      const descargas: string[] = []
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        descargas.push(this.download)
      })
      montar()

      fireEvent.click(screen.getByRole('button', { name: /Exportar configuración/ }))

      await waitFor(() => expect(descargas).toEqual(['configuracion-collado-villalba-2026-10-10.json']))
      expect(exportarConfiguracionClub).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('alert')).toBeNull()
      click.mockRestore()
    })

    it('muestra el error del servidor', async () => {
      exportarConfiguracionClub.mockResolvedValue({ ok: false, error: 'No se ha podido exportar la configuración. Inténtalo de nuevo.' })
      montar()

      fireEvent.click(screen.getByRole('button', { name: /Exportar configuración/ }))

      expect(await screen.findByRole('alert')).toHaveTextContent('No se ha podido exportar la configuración. Inténtalo de nuevo.')
    })

    it('con cambios sin guardar, avisa de que se exporta lo guardado', () => {
      montar()
      expect(screen.queryByText(/los cambios sin guardar no se incluyen/)).toBeNull()

      editarCiudad('Galapagar, Madrid')

      expect(screen.getByText(/^Se exporta la configuración guardada: los cambios sin guardar no se incluyen\./)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Exportar configuración/ })).toBeEnabled()
    })
  })
  it('en Editar, avisa en vivo si el nombre oficial no termina en el nombre corto, sin impedir aplicar', () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Editar/ }))
    const dialogo = screen.getByRole('dialog', { name: 'Datos del club' })
    expect(within(dialogo).queryByText(/sin la línea pequeña/)).toBeNull()

    fireEvent.change(within(dialogo).getByLabelText('Nombre oficial *'), { target: { value: 'Dragons Voleibol Moralzarzal' } })
    expect(within(dialogo).getByRole('status')).toHaveTextContent('La cabecera mostrará solo «Collado Villalba», sin la línea pequeña')

    fireEvent.change(within(dialogo).getByLabelText('Nombre corto *'), { target: { value: 'Moralzarzal' } })
    expect(within(dialogo).queryByText(/sin la línea pequeña/)).toBeNull()

    fireEvent.change(within(dialogo).getByLabelText('Nombre corto *'), { target: { value: 'Collado Villalba' } })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Aplicar' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Dragons Voleibol Moralzarzal' })).toBeInTheDocument()
  })

  describe('Importar configuración (issue #725)', () => {
    const fetchMock = vi.fn()

    beforeEach(() => {
      fetchMock.mockReset()
      vi.stubGlobal('fetch', fetchMock)
    })

    function respuesta(cuerpo: unknown) {
      return { json: async () => cuerpo }
    }

    function elegirArchivo(contenido: string, nombre = 'configuracion-otro-2026-10-10.json') {
      const archivo = new File([contenido], nombre, { type: 'application/json' })
      fireEvent.change(screen.getByLabelText('Importar configuración: elegir archivo'), { target: { files: [archivo] } })
    }

    const CONFIGURACION = { formato: 'voleibol-app/configuracion-club', versionEsquema: 1 }

    it('muestra el resumen de cambios y, al confirmar, aplica y refresca la pestaña', async () => {
      fetchMock
        .mockResolvedValueOnce(
          respuesta({
            ok: true,
            cambios: [
              { seccion: 'Identidad', campo: 'Nombre corto', antes: 'Collado Villalba', despues: 'Otro Club' },
              { seccion: 'Apariencia', campo: 'Color primario', antes: '#0F5A2A', despues: '#0B4A22' },
            ],
            avisos: ['Imagen login: no viene en el archivo. Se conserva la actual; cárgala por separado en Ajustes › Identidad.'],
          })
        )
        .mockResolvedValueOnce(respuesta({ ok: true, avisos: [] }))
      montar()

      elegirArchivo(JSON.stringify(CONFIGURACION))

      const dialogo = await screen.findByRole('dialog', { name: 'Importar configuración' })
      expect(within(dialogo).getByText('configuracion-otro-2026-10-10.json')).toBeInTheDocument()
      expect(within(dialogo).getByText('Nombre corto')).toBeInTheDocument()
      expect(within(dialogo).getByText('Otro Club')).toBeInTheDocument()
      expect(within(dialogo).getByText('#0B4A22')).toBeInTheDocument()
      expect(within(dialogo).getByText(/Imagen login: no viene en el archivo/)).toBeInTheDocument()
      expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ modo: 'previsualizar', configuracion: CONFIGURACION })

      fireEvent.click(within(dialogo).getByRole('button', { name: /Aplicar configuración/ }))

      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ modo: 'aplicar', configuracion: CONFIGURACION })
      expect(screen.getByRole('status')).toHaveTextContent('Configuración importada.')
      expect(refrescar).toHaveBeenCalledTimes(1)
    })

    it('con un archivo que no es JSON, lo explica sin llamar al servidor', async () => {
      montar()

      elegirArchivo('esto no es json')

      const dialogo = await screen.findByRole('dialog', { name: 'Importar configuración' })
      expect(within(dialogo).getByRole('alert')).toHaveTextContent(/no es una configuración exportada/)
      expect(within(dialogo).queryByRole('button', { name: /Aplicar configuración/ })).toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()
    })

    it('muestra los errores de validación del servidor y no deja aplicar', async () => {
      fetchMock.mockResolvedValueOnce(
        respuesta({ ok: false, error: 'El archivo no se puede importar.', errores: ['Identidad › Email de contacto: Email no válido.'] })
      )
      montar()

      elegirArchivo(JSON.stringify(CONFIGURACION))

      const dialogo = await screen.findByRole('dialog', { name: 'Importar configuración' })
      const alerta = within(dialogo).getByRole('alert')
      expect(alerta).toHaveTextContent('El archivo no se puede importar.')
      expect(alerta).toHaveTextContent('Identidad › Email de contacto: Email no válido.')
      expect(within(dialogo).queryByRole('button', { name: /Aplicar configuración/ })).toBeNull()
    })

    it('sin cambios, lo dice y no ofrece aplicar', async () => {
      fetchMock.mockResolvedValueOnce(respuesta({ ok: true, cambios: [], avisos: [] }))
      montar()

      elegirArchivo(JSON.stringify(CONFIGURACION))

      const dialogo = await screen.findByRole('dialog', { name: 'Importar configuración' })
      expect(within(dialogo).getByText(/no hay nada que cambiar/)).toBeInTheDocument()
      expect(within(dialogo).queryByRole('button', { name: /Aplicar configuración/ })).toBeNull()
    })

    it('con un error al aplicar, mantiene el resumen y muestra el error', async () => {
      fetchMock
        .mockResolvedValueOnce(respuesta({ ok: true, cambios: [{ seccion: 'General', campo: 'Duración por defecto de entrenamiento', antes: '90 min', despues: '75 min' }], avisos: [] }))
        .mockResolvedValueOnce(respuesta({ ok: false, error: 'No se ha podido importar la configuración. Inténtalo de nuevo.' }))
      montar()
      elegirArchivo(JSON.stringify(CONFIGURACION))
      const dialogo = await screen.findByRole('dialog', { name: 'Importar configuración' })

      fireEvent.click(within(dialogo).getByRole('button', { name: /Aplicar configuración/ }))

      expect(await within(dialogo).findByRole('alert')).toHaveTextContent('No se ha podido importar la configuración. Inténtalo de nuevo.')
      expect(within(dialogo).getByText('75 min')).toBeInTheDocument()
      expect(refrescar).not.toHaveBeenCalled()
    })

    it('con cambios sin guardar, importar está deshabilitado', () => {
      montar()
      expect(screen.getByRole('button', { name: /Importar configuración/ })).toBeEnabled()

      editarCiudad('Galapagar, Madrid')

      expect(screen.getByRole('button', { name: /Importar configuración/ })).toBeDisabled()
      expect(screen.getByText(/Para importar, guárdalos o descártalos antes\./)).toBeInTheDocument()
    })

    it('al llegar la identidad importada, la pestaña la muestra como guardada', () => {
      const { rerender } = montar()

      rerender(<PestanaIdentidad identidad={{ ...IDENTIDAD, nombre: 'Club Voleibol Importado' }} version={VERSION} />)

      expect(screen.getByRole('heading', { name: 'Club Voleibol Importado' })).toBeInTheDocument()
      expect(botonGuardar()).toBeDisabled()
    })
  })
})
