/**
 * `npm run club:instalar -- <club>` (feature #786): deja un club recién
 * migrado (`esquema:club`) listo para hacer login — datos del club y del
 * responsable del tratamiento, política de privacidad v1 y primer
 * administrador. La lógica está en `instalarClub.ts`; aquí solo la consola:
 *
 *   1. muestra el proyecto Supabase de destino y pide confirmación;
 *   2. comprueba que el esquema está al día y que el club no está en uso
 *      (sin administrador ni política) antes de pedir nada;
 *   3. pide los datos, validando cada uno;
 *   4. muestra un resumen y la política tal como se publicará, y vuelve a
 *      pedir confirmación (la política es inmutable);
 *   5. instala todo en una transacción y muestra el usuario y la contraseña
 *      temporal del administrador una sola vez.
 *
 * Conecta con `DATABASE_URL` (dueño): en un club recién migrado el rol
 * `app_voleibol` aún puede no tener contraseña.
 */
import { createInterface, type Interface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { Pool } from 'pg'
import { opcionesConexion } from '@/lib/db/conexionSegura'
import { cargarClub, describirClub, ejecutar, ErrorEntornoClub, errorDeConexion, ocultarContrasena } from './entornoClub'
import {
  comprobarPrecondiciones,
  ETIQUETA_CAMPO_INSTALACION,
  instalarClub,
  politicaPrivacidad,
  validarDatosInstalacion,
  type CampoInstalacion,
  type DatosInstalacion,
  type EntradaInstalacion,
} from './instalarClub'

async function confirmar(rl: Interface, pregunta: string): Promise<boolean> {
  const respuesta = (await rl.question(`${pregunta} (s/N) `)).trim().toLowerCase()
  return respuesta === 's' || respuesta === 'si' || respuesta === 'sí'
}

/** Pide los campos en orden; repite cada uno mientras no sea válido. */
async function pedirDatos(rl: Interface): Promise<DatosInstalacion> {
  const entrada: EntradaInstalacion = {}
  const campos = Object.keys(ETIQUETA_CAMPO_INSTALACION) as CampoInstalacion[]
  for (const [i, campo] of campos.entries()) {
    if (campo === 'nombre') console.log('\nClub')
    if (campo === 'razonSocial') console.log('\nResponsable del tratamiento (aparece en la política de privacidad)')
    if (campo === 'adminNombre') console.log('\nPrimer administrador')
    for (;;) {
      entrada[campo] = await rl.question(`  ${ETIQUETA_CAMPO_INSTALACION[campo]}: `)
      const resultado = validarDatosInstalacion(entrada)
      const error = resultado.ok ? null : campos.slice(0, i + 1).map((c) => resultado.errores[c]).find(Boolean)
      if (!error) break
      console.log(`    ✖ ${error}`)
    }
  }
  const resultado = validarDatosInstalacion(entrada)
  if (!resultado.ok) throw new ErrorEntornoClub('Datos no válidos.')
  return resultado.datos
}

function resumen(datos: DatosInstalacion): string {
  const { club, admin } = datos
  const fila = (etiqueta: string, valor: string | null) => `  ${etiqueta.padEnd(30)} ${valor ?? '—'}`
  return [
    fila('Nombre oficial', club.nombre),
    fila('Nombre corto', club.nombreCorto),
    fila('Razón social', club.razonSocial),
    fila('CIF', club.cif),
    fila('Domicilio', club.domicilio),
    fila('Email de protección de datos', club.emailProteccionDatos),
    fila('Delegado de protección de datos', club.dpdContacto),
    fila('Administrador', [admin.nombrePila, admin.primerApellido, admin.segundoApellido].filter(Boolean).join(' ')),
    fila('Email del administrador', admin.email),
  ].join('\n')
}

ejecutar(async () => {
  const [nombre, ...sobran] = process.argv.slice(2)
  if (sobran.length > 0) throw new ErrorEntornoClub('Uso: npm run club:instalar -- <club>')

  const club = cargarClub(nombre, { requerirApp: false })
  console.log(describirClub(club))
  console.log(`  DATABASE_URL: ${ocultarContrasena(club.variables.DATABASE_URL)}`)

  const rl = createInterface({ input: stdin, output: stdout })
  const pool = new Pool({ ...opcionesConexion(club.variables.DATABASE_URL), max: 1 })
  try {
    if (!(await confirmar(rl, '\n¿Instalar en este club?'))) {
      console.log('Cancelado. Nada escrito.')
      return 1
    }

    const client = await pool.connect().catch((error: unknown) => {
      throw errorDeConexion(club.nombre, 'DATABASE_URL', club.variables.DATABASE_URL, error)
    })
    try {
      const problemas = await comprobarPrecondiciones(client)
      if (problemas.length > 0) throw new ErrorEntornoClub(`No se puede instalar:\n  ${problemas.join('\n  ')}`)

      const datos = await pedirDatos(rl)
      console.log(`\nResumen\n${resumen(datos)}`)
      console.log('\nPolítica de privacidad que se publicará como versión 1:\n')
      console.log(politicaPrivacidad(datos))
      console.log(
        '\nLa política publicada no se puede modificar: corregirla exigirá publicar una versión nueva' +
          ' y volver a pedir el acuse a todos.',
      )
      if (!(await confirmar(rl, `\n¿Escribir estos datos en el club «${club.nombre}»?`))) {
        console.log('Cancelado. Nada escrito.')
        return 1
      }

      await client.query('begin')
      let resultado
      try {
        resultado = await instalarClub(client, datos)
        await client.query('commit')
      } catch (error) {
        await client.query('rollback')
        if (error instanceof Error) throw new ErrorEntornoClub(`No se ha instalado nada:\n  ${error.message}`)
        throw error
      }

      console.log('\n✔ Club instalado. Datos de acceso del administrador (solo se muestran ahora):')
      console.log(`  Usuario:              ${resultado.username}`)
      console.log(`  Contraseña temporal:  ${resultado.contrasenaTemporal}`)
      console.log(
        '  Al entrar se le pedirá cambiarla.' +
          '\nLo demás (identidad completa, escudo, imagen de login, paleta, temporada y organizadores)' +
          ' se configura desde la app: Ajustes y Temporadas.',
      )
      return 0
    } finally {
      client.release()
    }
  } finally {
    rl.close()
    await pool.end()
  }
})
