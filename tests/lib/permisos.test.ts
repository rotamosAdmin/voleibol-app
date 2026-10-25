import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  PERMISOS_POR_ROL,
  ROLES_DE_ADMINISTRACION,
  comprobarPermiso,
  comprobarPermisoSobrePersonas,
  puede,
  rutaInicial,
  tienePermiso,
  type Permiso,
} from '@/lib/auth/permisos'
import type { IdentidadUsuario, Rol } from '@/lib/auth/roles'
import { conTransaccion } from '@/lib/db/conTransaccion'
import { crearPerfilDePrueba, personaIdDe, USUARIOS_PRUEBA } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

const limpieza = registroDeLimpieza()
afterAll(() => limpieza.limpiar())

function identidadCon(roles: Rol[]): IdentidadUsuario {
  return { usuarioId: 'u', personaId: 'p', nombre: 'Prueba', nombrePila: 'Prueba', primerApellido: '', email: null, username: null, roles }
}

describe('matriz de permisos (feature #581)', () => {
  it.each<[Rol, Permiso[]]>([
    [
      'admin',
      [
        'accederAdmin',
        'gestionarDeportivo',
        'verPabellones',
        'accederOperaciones',
        'gestionarBalones',
        'verEstadisticas',
        'gestionarClub',
        'gestionarPersonas',
        'gestionarAdministradores',
        'suprimirPersonas',
        'introducirResultadosLiga',
        'corregirPartidoFinalizadoLiga',
      ],
    ],
    ['secretaria', ['accederAdmin', 'gestionarPersonas']],
    ['entrenador', ['accederEntrenador', 'verContactoDeportistas']],
    ['deportista', ['accederDeportista']],
    ['tutor', ['accederFamilia']],
    ['director_tecnico', ['accederAdmin', 'gestionarDeportivo', 'verPabellones', 'accederOperaciones', 'verEstadisticas', 'introducirResultadosLiga']],
    ['responsable_material', ['accederAdmin', 'verPabellones', 'gestionarBalones', 'accederOperaciones', 'verEstadisticas']],
    ['arbitro', ['accederArbitro', 'introducirResultadosLiga']],
    ['tesorero', []],
  ])('%s tiene exactamente %j', (rol, permisos) => {
    expect([...PERMISOS_POR_ROL[rol]].sort()).toEqual([...permisos].sort())
  })

  it('la secretaria no gestiona el club ni da de alta administración', () => {
    const secretaria = identidadCon(['secretaria'])
    expect(puede(secretaria, 'gestionarPersonas')).toBe(true)
    expect(puede(secretaria, 'gestionarClub')).toBe(false)
    expect(puede(secretaria, 'gestionarAdministradores')).toBe(false)
  })

  it('el director técnico gestiona lo deportivo, pero no el club ni las personas (feature #603)', () => {
    const director = identidadCon(['director_tecnico'])
    expect(puede(director, 'gestionarDeportivo')).toBe(true)
    expect(puede(director, 'verPabellones')).toBe(true)
    expect(puede(director, 'accederOperaciones')).toBe(true)
    expect(puede(director, 'gestionarClub')).toBe(false)
    expect(puede(director, 'gestionarPersonas')).toBe(false)
  })

  it('el responsable de material gestiona balones, pero nada deportivo, del club ni de personas (feature #604)', () => {
    const material = identidadCon(['responsable_material'])
    expect(puede(material, 'gestionarBalones')).toBe(true)
    expect(puede(material, 'verEstadisticas')).toBe(true)
    expect(puede(material, 'accederOperaciones')).toBe(true)
    expect(puede(material, 'gestionarDeportivo')).toBe(false)
    expect(puede(material, 'gestionarClub')).toBe(false)
    expect(puede(material, 'gestionarPersonas')).toBe(false)
  })

  it('el árbitro solo lleva los partidos de liga: ni Administración ni personas (feature #831)', () => {
    const arbitro = identidadCon(['arbitro'])
    expect(puede(arbitro, 'accederArbitro')).toBe(true)
    expect(puede(arbitro, 'introducirResultadosLiga')).toBe(true)
    expect(puede(arbitro, 'accederAdmin')).toBe(false)
    expect(puede(arbitro, 'gestionarDeportivo')).toBe(false)
    expect(puede(arbitro, 'gestionarPersonas')).toBe(false)
    expect(puede(arbitro, 'accederEntrenador')).toBe(false)
  })

  it('con varios roles se suman los permisos', () => {
    expect(tienePermiso(['secretaria', 'tutor'], 'accederFamilia')).toBe(true)
    expect(tienePermiso(['secretaria', 'tutor'], 'gestionarPersonas')).toBe(true)
  })

  it('sin identidad no hay ningún permiso', () => {
    expect(puede(null, 'accederAdmin')).toBe(false)
  })

  it('los roles de administración son admin, secretaria, director técnico y responsable de material', () => {
    expect([...ROLES_DE_ADMINISTRACION].sort()).toEqual(['admin', 'director_tecnico', 'responsable_material', 'secretaria'])
  })
})

describe('rutaInicial', () => {
  it.each<[Rol[], string]>([
    [['admin'], '/admin'],
    [['secretaria'], '/admin/personas'],
    [['director_tecnico'], '/admin'],
    [['director_tecnico', 'entrenador'], '/admin'],
    [['responsable_material'], '/admin/operaciones'],
    [['responsable_material', 'entrenador'], '/admin/operaciones'],
    [['responsable_material', 'director_tecnico'], '/admin'],
    [['arbitro'], '/arbitro'],
    [['arbitro', 'entrenador'], '/arbitro'],
    [['director_tecnico', 'arbitro'], '/admin'],
    [['entrenador'], '/entrenador'],
    [['deportista'], '/deportista'],
    [['tutor'], '/familia'],
    [['deportista', 'tutor'], '/deportista'],
    [['secretaria', 'tutor'], '/admin/personas'],
    [['admin', 'entrenador'], '/admin'],
    [['tesorero'], '/sin-acceso'],
    [[], '/sin-acceso'],
  ])('%j aterriza en %s', (roles, ruta) => {
    expect(rutaInicial(identidadCon(roles))).toBe(ruta)
  })
})

async function idDe(usuario: keyof typeof USUARIOS_PRUEBA): Promise<string> {
  return conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ id: string }>('select id from usuarios where email = $1', [
      USUARIOS_PRUEBA[usuario].email,
    ])
    return rows[0].id
  })
}

describe('comprobarPermiso / comprobarPermisoSobrePersonas (con la base de datos)', () => {
  it('lee los roles del usuario de la transacción', async () => {
    const secretaria = await idDe('secretaria')
    const resultado = await conTransaccion(
      async (client) => ({
        personas: await comprobarPermiso(client, 'gestionarPersonas'),
        club: await comprobarPermiso(client, 'gestionarClub'),
      }),
      secretaria
    )
    expect(resultado).toEqual({ personas: true, club: false })
  })

  it('una secretaria gestiona a un entrenador, pero no a un admin ni a otra secretaria', async () => {
    const secretaria = await idDe('secretaria')
    const entrenador = await personaIdDe(
      limpieza.usuario(await crearPerfilDePrueba(`permisos-entrenador-${randomUUID()}@test.local`))
    )
    const otroAdmin = await personaIdDe(
      limpieza.usuario(await crearPerfilDePrueba(`permisos-admin-${randomUUID()}@test.local`, { rol: 'admin' }))
    )
    const otraSecretaria = await personaIdDe(
      limpieza.usuario(
        await crearPerfilDePrueba(`permisos-secretaria-${randomUUID()}@test.local`, { rol: 'secretaria' })
      )
    )

    const resultado = await conTransaccion(
      async (client) => ({
        entrenador: await comprobarPermisoSobrePersonas(client, [entrenador]),
        admin: await comprobarPermisoSobrePersonas(client, [otroAdmin]),
        secretaria: await comprobarPermisoSobrePersonas(client, [otraSecretaria]),
        mezcla: await comprobarPermisoSobrePersonas(client, [entrenador, otroAdmin]),
      }),
      secretaria
    )
    expect(resultado).toEqual({ entrenador: true, admin: false, secretaria: false, mezcla: false })

    const comoAdmin = await conTransaccion(
      (client) => comprobarPermisoSobrePersonas(client, [otroAdmin, otraSecretaria]),
      await idDe('admin')
    )
    expect(comoAdmin).toBe(true)
  })

  it('un entrenador no gestiona personas', async () => {
    const resultado = await conTransaccion(
      (client) => comprobarPermisoSobrePersonas(client, []),
      await idDe('entrenadorPrincipal')
    )
    expect(resultado).toBe(false)
  })
})
