import { describe, it, expect, afterAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import PaginaInicio from '@/app/page'
import LayoutAdmin from '@/app/admin/layout'
import LayoutEntrenador from '@/app/entrenador/layout'
import LayoutFamilia from '@/app/familia/layout'
import LayoutDeportista from '@/app/deportista/layout'
import PaginaSinAcceso from '@/app/sin-acceso/page'
import { crearSesion } from '@/lib/auth/sesion'
import { accionComo, construirCookieSesion } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { crearPerfilDePrueba, personaIdDe } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Regresión de la techdebt #173: estas 3 puertas de acceso leían
// perfiles.rol/nombre vía PostgREST para decidir a dónde redirigir — sin el
// fallback de app_current_user_id() a auth.uid(), la lectura fallaba y un
// admin dejaba de llegar nunca a /admin (quedaba siempre en /entrenador, o
// no se le echaba de /admin ni de vuelta a él desde /entrenador).

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

/** Igual que accionComo(), para un usuario creado al vuelo (no está en USUARIOS_PRUEBA). */
async function comoUsuario<T>(usuarioId: string, accion: () => Promise<T>): Promise<T> {
  const token = await crearSesion(usuarioId)
  return almacenCookiePeticion.run(construirCookieSesion(token), accion)
}

async function capturarRedirect(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn()
  } catch (error: unknown) {
    const digest = (error as { digest?: unknown })?.digest
    if (typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) {
      return digest.split(';')[2]
    }
    throw error
  }
  throw new Error('Se esperaba un redirect y no se ha producido ninguno')
}

describe('PaginaInicio (raíz)', () => {
  it('redirige a un admin a /admin', async () => {
    const destino = await capturarRedirect(() => accionComo('admin', () => PaginaInicio()))
    expect(destino).toBe('/admin')
  })

  it('redirige a un entrenador a /entrenador', async () => {
    const destino = await capturarRedirect(() => accionComo('entrenadorAjeno', () => PaginaInicio()))
    expect(destino).toBe('/entrenador')
  })
})

describe('LayoutAdmin', () => {
  it('deja pasar a un admin', async () => {
    await expect(accionComo('admin', () => LayoutAdmin({ children: null }))).resolves.toBeTruthy()
  })

  it('redirige a un entrenador (no admin) a /', async () => {
    const destino = await capturarRedirect(() => accionComo('entrenadorAjeno', () => LayoutAdmin({ children: null })))
    expect(destino).toBe('/')
  })
})

describe('LayoutEntrenador', () => {
  it('deja pasar a un entrenador', async () => {
    await expect(
      accionComo('entrenadorAjeno', () => LayoutEntrenador({ children: null }))
    ).resolves.toBeTruthy()
  })

  it('redirige a un admin a /admin', async () => {
    const destino = await capturarRedirect(() => accionComo('admin', () => LayoutEntrenador({ children: null })))
    expect(destino).toBe('/admin')
  })

  // Bugfix #653: sin accederEntrenador ni accederDeportista se entraba igual.
  it.each(['secretaria', 'responsableMaterial'] as const)('redirige a %s a /', async (usuario) => {
    const destino = await capturarRedirect(() => accionComo(usuario, () => LayoutEntrenador({ children: null })))
    expect(destino).toBe('/')
  })

  it('redirige a un tutor (solo Familia) a /', async () => {
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`tutor-653-${randomUUID()}@test.local`, { rol: 'tutor' }))
    const destino = await capturarRedirect(() => comoUsuario(usuarioId, () => LayoutEntrenador({ children: null })))
    expect(destino).toBe('/')
  })

  it('redirige a /login sin sesión', async () => {
    const destino = await capturarRedirect(() => almacenCookiePeticion.run('', () => LayoutEntrenador({ children: null })))
    expect(destino).toBe('/login')
  })
})

// Feature #613: las áreas de entrenador, deportista y familia ya no se
// expulsan entre sí; cada una solo echa a quien no tiene su permiso.
describe('Áreas de una cuenta con varios roles (feature #613)', () => {
  async function crearEntrenadorConRoles(...otros: ('tutor' | 'deportista')[]): Promise<string> {
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`multirol-613-${randomUUID()}@test.local`, { rol: 'entrenador' }))
    const personaId = await personaIdDe(usuarioId)
    await conTransaccionPropietario(async (client) => {
      for (const rol of otros) {
        await client.query('insert into persona_roles (persona_id, rol, club_id) values ($1, $2, club_unico_id())', [personaId, rol])
      }
    })
    return usuarioId
  }

  it('un entrenador que es tutor entra en Familia y en Entrenador', async () => {
    const usuarioId = await crearEntrenadorConRoles('tutor')
    await expect(comoUsuario(usuarioId, () => LayoutFamilia({ children: null }))).resolves.toBeTruthy()
    await expect(comoUsuario(usuarioId, () => LayoutEntrenador({ children: null }))).resolves.toBeTruthy()
  })

  it('un entrenador que es deportista entra en Mi actividad', async () => {
    const usuarioId = await crearEntrenadorConRoles('deportista')
    await expect(comoUsuario(usuarioId, () => LayoutDeportista({ children: null }))).resolves.toBeTruthy()
  })

  it('un entrenador sin rol de tutor sigue sin entrar en Familia', async () => {
    const destino = await capturarRedirect(() => accionComo('entrenadorAjeno', () => LayoutFamilia({ children: null })))
    expect(destino).toBe('/')
  })

  it('un admin sigue yendo a /admin desde Familia', async () => {
    const destino = await capturarRedirect(() => accionComo('admin', () => LayoutFamilia({ children: null })))
    expect(destino).toBe('/admin')
  })
})

describe('PaginaSinAcceso (bugfix #653)', () => {
  it('se muestra a quien no tiene ningún área (tesorero), sin bucle desde /', async () => {
    const usuarioId = limpieza.usuario(await crearPerfilDePrueba(`tesorero-653-${randomUUID()}@test.local`))
    await conTransaccionPropietario((client) =>
      client.query("update persona_roles set rol = 'tesorero' where persona_id = (select persona_id from usuarios where id = $1)", [usuarioId])
    )

    expect(await capturarRedirect(() => comoUsuario(usuarioId, () => PaginaInicio()))).toBe('/sin-acceso')
    await expect(comoUsuario(usuarioId, () => PaginaSinAcceso())).resolves.toBeTruthy()
  })

  it('devuelve a su área a quien sí tiene una', async () => {
    const destino = await capturarRedirect(() => accionComo('entrenadorAjeno', () => PaginaSinAcceso()))
    expect(destino).toBe('/entrenador')
  })
})
