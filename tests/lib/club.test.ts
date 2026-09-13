import { describe, it, expect } from 'vitest'
import { obtenerClubActual } from '@/lib/club'

// Issue #241 (Fase 0 de la #239): lee el club sembrado por la migración de
// la issue #240 contra Supabase local real (memoria del proyecto: nunca se
// mockea la base de datos en estos tests).

describe('obtenerClubActual', () => {
  it('devuelve el nombre del único club sembrado en la BD', async () => {
    const club = await obtenerClubActual()

    expect(club.nombre).toBeTruthy()
    expect(typeof club.nombre).toBe('string')
  })
})
