import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import FichaDeportista, { type DatosFichaDeportista } from '@/app/admin/personas/deportistas/[id]/FichaDeportista'
import { actualizarDatosPersona, subirFotoPersona } from '@/app/admin/personas/actions'

const routerRefresh = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: routerRefresh }),
}))

vi.mock('@/app/admin/personas/actions', () => ({
  actualizarDatosPersona: vi.fn(),
  subirFotoPersona: vi.fn(),
}))

function edadEsperada(fechaNacimientoISO: string): number {
  const fecha = new Date(fechaNacimientoISO)
  const hoy = new Date()
  let edad = hoy.getFullYear() - fecha.getFullYear()
  const cumpleEsteAnio = new Date(hoy.getFullYear(), fecha.getMonth(), fecha.getDate())
  if (hoy < cumpleEsteAnio) edad--
  return edad
}

const DATOS_BASE: DatosFichaDeportista = {
  deportista: {
    id: 'd1',
    nombre: 'Carla Blanco',
    email: 'carla.login@email.com',
    username: null,
    telefono: '622334455',
    dni: '12345678A',
    email_contacto: 'carla@email.com',
    direccion: 'C/ Las Rozas, 12',
    foto_url: null,
    fecha_nacimiento: '2012-09-08',
    activo: true,
    ultimo_login_en: null,
  },
  equipoActual: {
    id: 'eq1',
    nombre: 'Cadete A',
    categoria: 'cadete',
    temporadaId: 't1',
    temporadaNombre: '2025/2026',
    dorsal: 12,
    posiciones: [
      { posicion: 'receptor_atacante', esPrincipal: true },
      { posicion: 'opuesto', esPrincipal: false },
    ],
  },
  equiposActivos: [{ id: 'eq1', nombre: 'Cadete A', temporadaId: 't1' }],
  historial: [
    { id: 'ej1', equipoNombre: 'Cadete A', categoria: 'cadete', temporadaNombre: '2025/2026', dorsal: 12 },
    { id: 'ej2', equipoNombre: 'Infantil A', categoria: 'infantil', temporadaNombre: '2024/2025', dorsal: 8 },
  ],
  tutores: [{ nombre: 'Laura Pérez', telefono: '645678901', email: 'laura.perez@email.com' }],
  hermanos: [{ id: 'd2', nombre: 'Sofía Blanco' }],
  invitacionEnviadaEn: '2026-09-08T09:00:00Z',
}

beforeEach(() => {
  routerRefresh.mockReset()
  vi.mocked(actualizarDatosPersona).mockReset()
  vi.mocked(subirFotoPersona).mockReset()
})

describe('FichaDeportista', () => {
  it('muestra los datos personales, incluida la edad calculada', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getAllByText('Carla Blanco').length).toBeGreaterThan(0)
    expect(screen.getAllByText('12345678A').length).toBeGreaterThan(0)
    const edad = edadEsperada('2012-09-08')
    expect(screen.getAllByText(`08/09/2012 (${edad} años)`).length).toBeGreaterThan(0)
  })

  it('muestra un único campo Email (el de login), sin desdoblar login/contacto', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getByText('Email')).toBeInTheDocument()
    expect(screen.queryByText('Email de login')).not.toBeInTheDocument()
    expect(screen.queryByText('Email de contacto (opcional)')).not.toBeInTheDocument()
    expect(screen.getAllByText('carla.login@email.com').length).toBeGreaterThan(0)
  })

  it('muestra la información deportiva del equipo actual con posición principal primero', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getAllByText('Cadete A').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Receptor/a-atacante · Opuesto/a').length).toBeGreaterThan(0)
    expect(screen.getAllByText('12').length).toBeGreaterThan(0)
  })

  it('sin equipo activo, muestra el EmptyState de información deportiva', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, equipoActual: null }} />)

    expect(screen.getByText('Sin equipo asignado')).toBeInTheDocument()
  })

  it('muestra el preview de historial deportivo y cambia a la pestaña Historial con "Ver todo"', async () => {
    const usuario = userEvent.setup()
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getByText(/Infantil A/)).toBeInTheDocument()

    await usuario.click(screen.getByRole('button', { name: /Ver todo/ }))

    expect(screen.getByRole('button', { name: /Historial/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('table')).toBeInTheDocument()
  })

  it('sin historial, muestra el EmptyState correspondiente', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, historial: [] }} />)

    expect(screen.getByText('Sin historial deportivo')).toBeInTheDocument()
  })

  it('muestra tutores y hermanos, con enlace a la ficha del hermano si tiene usuario propio', () => {
    render(<FichaDeportista datos={DATOS_BASE} />)

    expect(screen.getByText('Laura Pérez')).toBeInTheDocument()
    expect(screen.getByText('645678901')).toBeInTheDocument()
    const enlace = screen.getByRole('link', { name: /Sofía Blanco/ })
    expect(enlace).toHaveAttribute('href', '/admin/personas/deportistas/d2')
  })

  it('un hermano sin usuario propio se muestra como texto plano, sin enlace', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, hermanos: [{ id: null, nombre: 'Sofía Blanco' }] }} />)

    expect(screen.getByText('Sofía Blanco')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Sofía Blanco/ })).not.toBeInTheDocument()
  })

  it('sin tutores ni hermanos, muestra el EmptyState de familia', () => {
    render(<FichaDeportista datos={{ ...DATOS_BASE, tutores: [], hermanos: [] }} />)

    expect(screen.getByText('Sin familia vinculada')).toBeInTheDocument()
  })

  it('abre el modal de edición de datos personales al pulsar Editar', async () => {
    const usuario = userEvent.setup()
    render(<FichaDeportista datos={DATOS_BASE} />)

    await usuario.click(screen.getByRole('button', { name: 'Editar' }))
    expect(screen.getByText('Editar datos personales')).toBeInTheDocument()
  })
})
