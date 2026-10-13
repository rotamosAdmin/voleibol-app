import { Client } from 'pg'
import {
  leerPlantillaPoliticaPrivacidad,
  rellenarPlantillaPoliticaPrivacidad,
  type DatosPoliticaPrivacidad,
} from '@/lib/compliance/plantillaPoliticaPrivacidad'
import { DATABASE_URL_PROPIETARIO } from './config'

/**
 * Datos del club piloto en la base de los tests — techdebt #784. Las
 * migraciones ya no los siembran (una base nueva arranca con un club
 * genérico), pero los tests cuentan con ellos: el responsable del
 * tratamiento (#575) y la política de privacidad publicada (#577), que
 * piden el email de invitación y el acuse de los usuarios de prueba.
 *
 * Solo rellena lo que falta: en la base local, migrada antes de la #784,
 * no toca nada (ya tiene los datos y las versiones 1-3 de la política); en
 * la base de CI, siempre nueva, deja el club como estaba antes de la #784.
 * Como USUARIOS_PRUEBA, no se borra al terminar: es la base sobre la que
 * corren los tests, no un dato que cree un test.
 */
const CLUB_PILOTO: DatosPoliticaPrivacidad & { nombreCorto: string } = {
  nombre: 'Club Voleibol Collado Villalba',
  nombreCorto: 'Collado Villalba',
  razonSocial: 'Club Voleibol Collado Villalba',
  cif: 'G80696065',
  domicilio: 'Calle las Águedas, 295, 28400 Collado Villalba, Madrid',
  emailProteccionDatos: 'proteccion-datos@test.local',
  dpdContacto: null,
}

export async function prepararClubPiloto() {
  const client = new Client({ connectionString: DATABASE_URL_PROPIETARIO })
  await client.connect()
  try {
    await client.query('begin')
    await client.query(
      `update clubes
          set nombre = $1, nombre_corto = $2, razon_social = $3, cif = $4,
              domicilio = $5, email_proteccion_datos = $6, dpd_contacto = $7
        where razon_social is null`,
      [
        CLUB_PILOTO.nombre,
        CLUB_PILOTO.nombreCorto,
        CLUB_PILOTO.razonSocial,
        CLUB_PILOTO.cif,
        CLUB_PILOTO.domicilio,
        CLUB_PILOTO.emailProteccionDatos,
        CLUB_PILOTO.dpdContacto,
      ]
    )
    await client.query(
      `insert into textos_legales (tipo, version, contenido)
       select 'privacidad', 1, $1
        where not exists (select 1 from textos_legales where club_id = club_unico_id() and tipo = 'privacidad')`,
      [rellenarPlantillaPoliticaPrivacidad(leerPlantillaPoliticaPrivacidad(), CLUB_PILOTO)]
    )
    await client.query('commit')
  } catch (error) {
    await client.query('rollback')
    throw error
  } finally {
    await client.end()
  }
}
