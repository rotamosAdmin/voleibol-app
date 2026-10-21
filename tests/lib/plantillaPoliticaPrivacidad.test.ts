import { describe, it, expect } from 'vitest'
import {
  leerPlantillaPoliticaPrivacidad,
  rellenarPlantillaPoliticaPrivacidad,
} from '@/lib/compliance/plantillaPoliticaPrivacidad'
import { obtenerClubActual, obtenerResponsableTratamiento } from '@/lib/club'
import { obtenerTextoLegalVigente } from '@/lib/textosLegales'

// Techdebt #784: la plantilla de compliance/03 rellena con los datos de un
// club, igual que el INSERT de la migración que publica la versión vigente.

const DATOS = {
  nombre: 'Club Voleibol Prueba',
  razonSocial: 'Asociación Club Voleibol Prueba',
  cif: 'G00000000',
  domicilio: 'Calle Falsa, 1, 28000 Madrid',
  emailProteccionDatos: 'privacidad@prueba.test',
  dpdContacto: null,
}

describe('leerPlantillaPoliticaPrivacidad', () => {
  it('empieza en "Información básica" (sin las notas de mantenimiento) y sin retornos de carro', () => {
    const plantilla = leerPlantillaPoliticaPrivacidad()

    expect(plantilla).toMatch(/^## Información básica sobre protección de datos\n/)
    expect(plantilla).not.toContain('Texto fuente de la página de privacidad')
    expect(plantilla).not.toContain('\r')
  })
})

describe('rellenarPlantillaPoliticaPrivacidad', () => {
  it('sustituye todos los marcadores con los datos del club', () => {
    const texto = rellenarPlantillaPoliticaPrivacidad(leerPlantillaPoliticaPrivacidad(), DATOS)

    expect(texto).toContain('| **Responsable** | Asociación Club Voleibol Prueba (Club Voleibol Prueba), CIF G00000000. |')
    expect(texto).toContain('Calle Falsa, 1, 28000 Madrid')
    expect(texto).toContain('privacidad@prueba.test')
    expect(texto).not.toContain('{{')
  })

  it('sin DPD, quita su línea; con DPD, la rellena', () => {
    const plantilla = leerPlantillaPoliticaPrivacidad()

    expect(rellenarPlantillaPoliticaPrivacidad(plantilla, DATOS)).not.toContain('Delegado de protección de datos')
    expect(rellenarPlantillaPoliticaPrivacidad(plantilla, { ...DATOS, dpdContacto: 'dpd@prueba.test' })).toContain(
      '- **Delegado de protección de datos:** dpd@prueba.test\n'
    )
  })

  it('con los datos del club de la base, coincide con su política vigente', async () => {
    // En local, la versión 4 de la migración 903: si alguien cambia la
    // plantilla sin publicar una versión nueva (o al revés), se nota aquí.
    const [club, responsable, vigente] = await Promise.all([
      obtenerClubActual(),
      obtenerResponsableTratamiento(),
      obtenerTextoLegalVigente('privacidad'),
    ])

    const texto = rellenarPlantillaPoliticaPrivacidad(leerPlantillaPoliticaPrivacidad(), {
      nombre: club.nombre,
      razonSocial: responsable.razonSocial!,
      cif: responsable.cif!,
      domicilio: responsable.domicilio!,
      emailProteccionDatos: responsable.emailProteccionDatos!,
      dpdContacto: responsable.dpdContacto,
    })
    expect(texto).toBe(vigente!.contenido)
  })
})
