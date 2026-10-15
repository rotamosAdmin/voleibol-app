import { describe, it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import BotonPatrocinadores, { disposicionPatrocinadores } from '@/components/patrocinadores/BotonPatrocinadores'
import PatrocinadoresCabecera from '@/components/patrocinadores/PatrocinadoresCabecera'
import { obtenerPatrocinadoresAMostrar } from '@/lib/obtenerPatrocinadores'
import type { Patrocinador, PatrocinadorContacto } from '@/lib/patrocinadores'

// Feature #814: «Patrocinadores» en la cabecera, con una modal de los
// patrocinadores activos y su contacto.

vi.mock('@/lib/obtenerPatrocinadores', () => ({ obtenerPatrocinadoresAMostrar: vi.fn() }))
// Feature #819: fuera de una petición de Next, connection() no aplica.
vi.mock('next/server', () => ({ connection: vi.fn().mockResolvedValue(undefined) }))

afterEach(() => {
  vi.restoreAllMocks()
})

function patrocinador(n: number, extra: Partial<PatrocinadorContacto> = {}): PatrocinadorContacto {
  return {
    id: `p${n}`,
    nombre: `Patrocinador ${n}`,
    logoUrl: `/logo-${n}.png`,
    web: `https://www.p${n}.es`,
    descripcion: null,
    direccion: null,
    personaContacto: null,
    email: null,
    telefono: null,
    destinoLogo: 'web',
    accionContacto: 'web',
    ...extra,
  }
}

function abrir(lista: PatrocinadorContacto[]) {
  render(<BotonPatrocinadores patrocinadores={lista} />)
  fireEvent.click(screen.getByRole('button', { name: 'Patrocinadores' }))
  return within(screen.getByRole('dialog', { name: 'Patrocinadores' }))
}

describe('BotonPatrocinadores', () => {
  it('abre una modal con todos los patrocinadores, en su orden, con logotipo, nombre y contacto', () => {
    const dialogo = abrir([
      patrocinador(1, {
        descripcion: 'Material deportivo',
        direccion: 'C/ Deporte, 12',
        personaContacto: 'Ana',
        telefono: '918 123 456',
        email: 'info@p1.es',
      }),
      patrocinador(2),
    ])

    const filas = dialogo.getAllByRole('listitem').filter((li) => li.querySelector('img'))
    expect(filas).toHaveLength(2)
    expect(within(filas[0]).getByRole('img', { name: 'Patrocinador 1' })).toHaveAttribute('src', '/logo-1.png')
    for (const texto of ['Patrocinador 1', 'Material deportivo', 'C/ Deporte, 12', 'Ana', '918 123 456', 'info@p1.es', 'www.p1.es']) {
      expect(within(filas[0]).getByText(texto)).toBeInTheDocument()
    }
    expect(within(filas[1]).getByText('Patrocinador 2')).toBeInTheDocument()
  })

  it('la acción de contacto «web» enlaza a la web en una pestaña nueva, de forma segura', () => {
    const dialogo = abrir([patrocinador(1, { email: 'info@p1.es' })])

    const enlace = dialogo.getByRole('link', { name: /www\.p1\.es/ })
    expect(enlace).toHaveAttribute('href', 'https://www.p1.es')
    expect(enlace).toHaveAttribute('target', '_blank')
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer')
    // El email, que no es la acción de contacto, es texto.
    expect(dialogo.queryByRole('link', { name: /info@p1\.es/ })).not.toBeInTheDocument()
  })

  it('la acción «email» usa mailto: y «teléfono» tel:, sin pestaña nueva', () => {
    const dialogo = abrir([
      patrocinador(1, { email: 'info@p1.es', accionContacto: 'email' }),
      patrocinador(2, { telefono: '+34 918 123-456', accionContacto: 'telefono' }),
    ])

    const email = dialogo.getByRole('link', { name: 'info@p1.es' })
    expect(email).toHaveAttribute('href', 'mailto:info@p1.es')
    expect(email).not.toHaveAttribute('target')
    expect(dialogo.getByRole('link', { name: '+34 918 123-456' })).toHaveAttribute('href', 'tel:+34918123456')
    expect(dialogo.queryByRole('link', { name: /www\.p1\.es/ })).not.toBeInTheDocument()
  })

  it('con acción «Ninguna» y logotipo sin destino, ningún enlace', () => {
    const dialogo = abrir([patrocinador(1, { accionContacto: 'ninguna', destinoLogo: 'ninguno' })])

    expect(dialogo.queryAllByRole('link')).toHaveLength(0)
  })

  it('el logotipo enlaza a la web con «Al pulsar el logotipo: Abrir la web»', () => {
    const dialogo = abrir([patrocinador(1, { accionContacto: 'ninguna' })])

    const enlace = dialogo.getByRole('link', { name: /Patrocinador 1/ })
    expect(enlace).toHaveAttribute('href', 'https://www.p1.es')
    expect(enlace).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('el foco va al título al abrir y vuelve al botón al cerrar con «Cerrar», la X o Escape', () => {
    render(<BotonPatrocinadores patrocinadores={[patrocinador(1)]} />)
    const boton = screen.getByRole('button', { name: 'Patrocinadores' })

    const cierres: (() => void)[] = [
      () => fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Cerrar' })[1]),
      () => fireEvent.click(within(screen.getByRole('dialog')).getAllByRole('button', { name: 'Cerrar' })[0]),
      () => fireEvent.keyDown(document, { key: 'Escape' }),
    ]
    for (const cerrar of cierres) {
      fireEvent.click(boton)
      expect(screen.getByRole('heading', { name: 'Patrocinadores' })).toHaveFocus()
      cerrar()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(boton).toHaveFocus()
    }
  })
})

describe('disposicionPatrocinadores', () => {
  it('hasta 3, una columna; de 4 a 6, dos; desde 7, tres, con la modal más ancha', () => {
    expect(disposicionPatrocinadores(1)).toEqual({ columnas: 1, ancho: 'md' })
    expect(disposicionPatrocinadores(3)).toEqual({ columnas: 1, ancho: 'md' })
    expect(disposicionPatrocinadores(4)).toEqual({ columnas: 2, ancho: 'xl' })
    expect(disposicionPatrocinadores(6)).toEqual({ columnas: 2, ancho: 'xl' })
    expect(disposicionPatrocinadores(7)).toEqual({ columnas: 3, ancho: '2xl' })
    expect(disposicionPatrocinadores(20)).toEqual({ columnas: 3, ancho: '2xl' })
  })

  it('con muchos patrocinadores, la modal se ensancha y la lista va en columnas', () => {
    const dialogo = abrir(Array.from({ length: 8 }, (_, i) => patrocinador(i + 1)))

    const modal = screen.getByRole('dialog')
    expect(modal).toHaveClass('max-w-5xl')
    expect(dialogo.getAllByRole('list')[0]).toHaveClass('md:grid-cols-2', 'lg:grid-cols-3')
  })
})

describe('PatrocinadoresCabecera', () => {
  const completo: Patrocinador = { ...patrocinador(1), activo: true, orden: 1 }

  it('pide solo los activos y monta el botón sin el estado ni el orden', async () => {
    vi.mocked(obtenerPatrocinadoresAMostrar).mockResolvedValue([completo])

    const elemento = await PatrocinadoresCabecera()
    expect(obtenerPatrocinadoresAMostrar).toHaveBeenCalled()
    expect(elemento?.props.patrocinadores).toEqual([patrocinador(1)])
  })

  it('sin patrocinadores activos no pinta nada', async () => {
    vi.mocked(obtenerPatrocinadoresAMostrar).mockResolvedValue([])
    expect(await PatrocinadoresCabecera()).toBeNull()
  })

  it('si falla la consulta no pinta nada y lo registra', async () => {
    vi.mocked(obtenerPatrocinadoresAMostrar).mockRejectedValue(new Error('caída'))
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await PatrocinadoresCabecera()).toBeNull()
    expect(consola).toHaveBeenCalled()
  })
})
