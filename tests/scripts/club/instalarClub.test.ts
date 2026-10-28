import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PoolClient } from 'pg'
import { verificarContrasena } from '@/lib/auth/contrasena'
import { leerPlantillaPoliticaPrivacidad, rellenarPlantillaPoliticaPrivacidad } from '@/lib/compliance/plantillaPoliticaPrivacidad'
import {
  comprobarPrecondiciones,
  instalarClub,
  migracionesPendientes,
  validarDatosInstalacion,
  type DatosInstalacion,
  type EntradaInstalacion,
} from '@/scripts/club/instalarClub'
import { conTransaccionPropietario } from '../../setup/conTransaccionPropietario'

// Feature #786: instalador de club (npm run club:instalar). Contra la BD
// local todo va dentro de una transacción de dueño que se deshace
// (`sinConfirmar`, como en tests/lib/acuseTextosLegales.test.ts):
// textos_legales es inmutable y la versión 1 publicada no se podría borrar.
// La base local ya está instalada (administradores y política v1-v3): para
// el caso feliz se quitan dentro de esa misma transacción, desactivando el
// trigger de inmutabilidad — el ALTER TABLE también se deshace.

class Deshacer<T> extends Error {
  constructor(readonly resultado: T) {
    super('deshacer')
  }
}

async function sinConfirmar<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  try {
    await conTransaccionPropietario(async (client) => {
      throw new Deshacer(await fn(client))
    })
  } catch (error) {
    if (error instanceof Deshacer) return error.resultado as T
    throw error
  }
  throw new Error('inalcanzable')
}

/** Deja la base como un club recién migrado: sin administradores ni política. */
async function comoClubNuevo(client: PoolClient) {
  await client.query(`delete from persona_roles where rol = 'admin'`)
  await client.query(`alter table textos_legales disable trigger textos_legales_inmutable`)
  await client.query(`delete from aceptaciones_textos_legales
       where texto_legal_id in (select id from textos_legales where tipo = 'privacidad')`)
  await client.query(`delete from textos_legales where tipo = 'privacidad'`)
}

const ENTRADA: EntradaInstalacion = {
  nombre: '  Club Voleibol   Dragons ',
  nombreCorto: 'Dragons',
  razonSocial: 'Asociación Deportiva Dragons',
  cif: 'g12345678',
  domicilio: 'Calle Mayor, 1, 28000 Madrid',
  emailProteccionDatos: 'Datos@Dragons.test',
  dpdContacto: '',
  adminNombre: 'Ana',
  adminPrimerApellido: 'Instaladora',
  adminSegundoApellido: '',
  adminEmail: '',
}

function datosValidos(entrada: EntradaInstalacion = ENTRADA): DatosInstalacion {
  const resultado = validarDatosInstalacion(entrada)
  if (!resultado.ok) throw new Error(JSON.stringify(resultado.errores))
  return resultado.datos
}

describe('validarDatosInstalacion', () => {
  it('normaliza los datos válidos (espacios, CIF en mayúsculas, email en minúsculas, opcionales a null)', () => {
    expect(datosValidos()).toEqual({
      club: {
        nombre: 'Club Voleibol Dragons',
        nombreCorto: 'Dragons',
        razonSocial: 'Asociación Deportiva Dragons',
        cif: 'G12345678',
        domicilio: 'Calle Mayor, 1, 28000 Madrid',
        emailProteccionDatos: 'datos@dragons.test',
        dpdContacto: null,
      },
      admin: { nombrePila: 'Ana', primerApellido: 'Instaladora', segundoApellido: null, email: null },
    })
  })

  it('exige los datos del club, del responsable y el nombre y primer apellido del administrador', () => {
    const resultado = validarDatosInstalacion({})
    expect(resultado.ok).toBe(false)
    if (resultado.ok) return
    expect(Object.keys(resultado.errores).sort()).toEqual(
      ['adminNombre', 'cif', 'domicilio', 'emailProteccionDatos', 'nombre', 'nombreCorto', 'razonSocial'].sort(),
    )
  })

  it('con nombre pero sin primer apellido, el error va al primer apellido', () => {
    const resultado = validarDatosInstalacion({ ...ENTRADA, adminPrimerApellido: ' ' })
    expect(resultado.ok ? null : resultado.errores).toEqual({ adminPrimerApellido: 'El primer apellido es obligatorio' })
  })

  it('rechaza emails no válidos', () => {
    const resultado = validarDatosInstalacion({ ...ENTRADA, emailProteccionDatos: 'no-es-email', adminEmail: 'ana@' })
    expect(resultado.ok ? null : resultado.errores).toEqual({
      emailProteccionDatos: 'Email no válido.',
      adminEmail: 'Email no válido.',
    })
  })

  it('conserva el DPD y el email del administrador si se indican', () => {
    const datos = datosValidos({ ...ENTRADA, dpdContacto: 'dpd@dragons.test', adminEmail: ' Ana@Dragons.test ' })
    expect(datos.club.dpdContacto).toBe('dpd@dragons.test')
    expect(datos.admin.email).toBe('ana@dragons.test')
  })
})

describe('migracionesPendientes', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'migraciones-'))
  })
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('lista las migraciones del directorio que la base no tiene aplicadas', async () => {
    const pendientes = await sinConfirmar(async (client) => {
      const { rows } = await client.query<{ name: string }>('select name from pgmigrations order by run_on limit 1')
      writeFileSync(path.join(dir, `${rows[0].name}.sql`), '')
      writeFileSync(path.join(dir, '9999999999999_no-aplicada.sql'), '')
      writeFileSync(path.join(dir, 'LEEME.md'), '')
      return migracionesPendientes(client, dir)
    })
    expect(pendientes).toEqual(['9999999999999_no-aplicada'])
  })

  it('la base local está al día', async () => {
    expect(await sinConfirmar((client) => migracionesPendientes(client))).toEqual([])
  })
})

describe('instalarClub — BD local', () => {
  let antes: Record<string, number>

  async function contarFilas(): Promise<Record<string, number>> {
    return conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<Record<string, number>>(
        `select (select count(*)::int from personas) as personas,
                (select count(*)::int from usuarios) as usuarios,
                (select count(*)::int from persona_roles) as persona_roles,
                (select count(*)::int from textos_legales) as textos_legales,
                (select count(*)::int from auditoria_datos_personales) as auditoria`,
      )
      return rows[0]
    })
  }

  beforeAll(async () => {
    antes = await contarFilas()
  })

  afterAll(async () => {
    expect(await contarFilas()).toEqual(antes)
  })

  it('se niega en un club en uso (con administrador y política publicada)', async () => {
    const problemas = await sinConfirmar((client) => comprobarPrecondiciones(client))
    expect(problemas).toEqual([
      expect.stringMatching(/ya tiene (un administrador|\d+ administradores)/),
      expect.stringMatching(/ya tiene una política de privacidad publicada/),
    ])
    await expect(sinConfirmar((client) => instalarClub(client, datosValidos()))).rejects.toThrow(/club en uso/)
  })

  it('instala el club: datos del responsable, política v1 y primer administrador con contraseña temporal', async () => {
    const email = `instalador-${randomUUID()}@test.local`
    const datos = datosValidos({ ...ENTRADA, adminEmail: email, dpdContacto: 'dpd@dragons.test' })

    const { resultado, club, politicas, admin, problemasDespues } = await sinConfirmar(async (client) => {
      await comoClubNuevo(client)
      expect(await comprobarPrecondiciones(client)).toEqual([])

      const resultado = await instalarClub(client, datos)
      const { rows: club } = await client.query(
        `select nombre, nombre_corto, razon_social, cif, domicilio, email_proteccion_datos, dpd_contacto
           from clubes where id = club_unico_id()`,
      )
      const { rows: politicas } = await client.query(
        `select version, contenido from textos_legales where tipo = 'privacidad' order by version`,
      )
      const { rows: admin } = await client.query(
        `select u.username, u.email, c.password_hash, u.debe_cambiar_contrasena, u.activo,
                p.nombre_pila, p.primer_apellido, p.segundo_apellido,
                array(select rol from persona_roles r where r.persona_id = p.id) as roles
           from usuarios u join personas p on p.id = u.persona_id
           left join credenciales_usuario c on c.usuario_id = u.id
          where u.username = $1`,
        [resultado.username],
      )
      return { resultado, club: club[0], politicas, admin: admin[0], problemasDespues: await comprobarPrecondiciones(client) }
    })

    expect(club).toEqual({
      nombre: 'Club Voleibol Dragons',
      nombre_corto: 'Dragons',
      razon_social: 'Asociación Deportiva Dragons',
      cif: 'G12345678',
      domicilio: 'Calle Mayor, 1, 28000 Madrid',
      email_proteccion_datos: 'datos@dragons.test',
      dpd_contacto: 'dpd@dragons.test',
    })

    expect(politicas).toHaveLength(1)
    expect(politicas[0].version).toBe(1)
    expect(politicas[0].contenido).toBe(rellenarPlantillaPoliticaPrivacidad(leerPlantillaPoliticaPrivacidad(), datos.club))
    expect(politicas[0].contenido).not.toContain('{{')

    expect(resultado.username).toMatch(/^ana\./)
    expect(admin).toMatchObject({
      email,
      debe_cambiar_contrasena: true,
      activo: true,
      nombre_pila: 'Ana',
      primer_apellido: 'Instaladora',
      segundo_apellido: null,
      roles: ['admin'],
    })
    expect(await verificarContrasena(resultado.contrasenaTemporal, admin.password_hash)).toBe(true)

    expect(problemasDespues).toEqual([
      expect.stringMatching(/ya tiene un administrador/),
      expect.stringMatching(/ya tiene una política de privacidad publicada/),
    ])
  })

  it('sin DPD, la política no incluye su línea', async () => {
    const politica = await sinConfirmar(async (client) => {
      await comoClubNuevo(client)
      await instalarClub(client, datosValidos())
      const { rows } = await client.query(`select contenido from textos_legales where tipo = 'privacidad'`)
      return rows[0].contenido as string
    })
    expect(politica).not.toContain('Delegado de protección de datos')
    expect(politica).toContain('Asociación Deportiva Dragons')
  })

  it('no instala nada si el email del administrador ya tiene cuenta', async () => {
    await expect(
      sinConfirmar(async (client) => {
        await comoClubNuevo(client)
        const { rows } = await client.query<{ email: string }>('select email from usuarios where email is not null limit 1')
        return instalarClub(client, datosValidos({ ...ENTRADA, adminEmail: rows[0].email }))
      }),
    ).rejects.toThrow(/Ya existe una cuenta/)
  })
})
