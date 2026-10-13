import { describe, it, expect } from 'vitest'
import { obtenerClubActual, obtenerResponsableTratamiento } from '@/lib/club'

// Issue #241 (Fase 0 de la #239): lee el club sembrado por la migración de
// la issue #240 contra Supabase local real (memoria del proyecto: nunca se
// mockea la base de datos en estos tests).

describe('obtenerClubActual', () => {
  it('devuelve el nombre del único club sembrado en la BD', async () => {
    const club = await obtenerClubActual()

    expect(club.nombre).toBeTruthy()
    expect(typeof club.nombre).toBe('string')
  })

  // Feature #672: lo que pintan la cabecera y el login.
  it('incluye el nombre corto y las imágenes del club', async () => {
    const club = await obtenerClubActual()

    expect(club.nombreCorto).toBeTruthy()
    expect(club).toHaveProperty('escudoUrl')
    expect(club).toHaveProperty('loginImagenUrl')
  })
})

// Feature #575 (épica #572): datos del responsable del tratamiento del club
// piloto — en la base local, de la migración 575-datos-responsable-club; en
// una base nueva (CI), de tests/setup/clubPiloto.ts (techdebt #784).
describe('obtenerResponsableTratamiento', () => {
  it('devuelve los datos del club piloto, sin DPD', async () => {
    const responsable = await obtenerResponsableTratamiento()

    expect(responsable).toEqual({
      razonSocial: 'Club Voleibol Collado Villalba',
      cif: 'G80696065',
      domicilio: 'Calle las Águedas, 295, 28400 Collado Villalba, Madrid',
      emailProteccionDatos: expect.any(String),
      dpdContacto: null,
    })
  })
})
