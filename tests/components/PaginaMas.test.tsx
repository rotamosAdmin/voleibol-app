import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import PaginaMas from '@/app/admin/mas/page'
import { cerrarSesion } from '@/lib/actions/auth'
import { exigirPermiso } from '@/lib/auth/permisos'

// Cubre la issue #321 (mockup F056_Admin_Mobile_More.png): la pantalla
// "Más" del BottomNav de Admin, con solo los módulos reales de la app —
// no los que muestra la maqueta sin tabla ni funcionalidad detrás
// (Configuración, Documentación, Comunicaciones, Material, Instalaciones,
// Ayuda), delimitado en el análisis #320.

const routerPush = vi.fn()
const routerRefresh = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPush, refresh: routerRefresh }),
}))

vi.mock('@/lib/actions/auth', () => ({
  cerrarSesion: vi.fn(),
}))

// La guardia de permiso (feature #581) se prueba en
// tests/lib/paginasAdminLecturas.test.ts; aquí solo el contenido, con la
// identidad de un director técnico (feature #603: ve lo mismo que el admin).
vi.mock('@/lib/auth/permisos', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/permisos')>()),
  exigirPermiso: vi.fn().mockResolvedValue({
    usuarioId: 'u',
    personaId: 'p',
    nombre: 'Prueba',
    email: null,
    username: null,
    roles: ['director_tecnico'],
  }),
}))

describe('PaginaMas (admin)', () => {
  beforeEach(() => {
    routerPush.mockClear()
    routerRefresh.mockClear()
    vi.mocked(cerrarSesion).mockReset().mockResolvedValue(undefined)
  })

  it('enlaza a los módulos reales que no caben en el BottomNav', async () => {
    render(await PaginaMas())

    expect(screen.getByRole('link', { name: /Operaciones/ })).toHaveAttribute('href', '/admin/operaciones')
    expect(screen.getByRole('link', { name: /Pabellones y canchas/ })).toHaveAttribute('href', '/admin/pabellones')
    expect(screen.getByRole('link', { name: /Cuadrante/ })).toHaveAttribute('href', '/admin/cuadrante')
    expect(screen.getByRole('link', { name: /Reasignaciones/ })).toHaveAttribute('href', '/admin/reasignaciones')
    expect(screen.getByRole('link', { name: /Estadísticas/ })).toHaveAttribute('href', '/admin/estadisticas')
    // Feature #577: la política de privacidad, accesible también con sesión;
    // desde la #863 abre una modal en vez de navegar.
    expect(screen.getByRole('button', { name: /Privacidad/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Privacidad/ })).not.toBeInTheDocument()
  })

  it('no repite Inicio/Personas/Temporadas (ya están en el BottomNav, issue #362)', async () => {
    render(await PaginaMas())

    expect(screen.queryByRole('link', { name: 'Personas' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Temporadas' })).not.toBeInTheDocument()
  })

  it('la fila "Cerrar sesión" cierra sesión y redirige a login', async () => {
    const usuario = userEvent.setup()
    render(await PaginaMas())

    await usuario.click(screen.getByRole('button', { name: 'Cerrar sesión' }))

    await waitFor(() => expect(routerRefresh).toHaveBeenCalled())
    expect(cerrarSesion).toHaveBeenCalled()
    expect(routerPush).toHaveBeenCalledWith('/login')
  })

  // Feature #670: Ajustes (el "Configuración" del mockup) solo para el admin.
  it('enlaza a Ajustes solo para el admin, no para el director técnico', async () => {
    const { unmount } = render(await PaginaMas())
    expect(screen.queryByRole('link', { name: /Ajustes/ })).not.toBeInTheDocument()
    unmount()

    vi.mocked(exigirPermiso).mockResolvedValueOnce({
      usuarioId: 'u',
      personaId: 'p',
      nombre: 'Prueba',
      nombrePila: 'Prueba',
      primerApellido: '',
      email: null,
      username: null,
      roles: ['admin'],
    })
    render(await PaginaMas())
    expect(screen.getByRole('link', { name: /Ajustes/ })).toHaveAttribute('href', '/admin/ajustes')
  })
})
