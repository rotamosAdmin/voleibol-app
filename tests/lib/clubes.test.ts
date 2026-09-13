import { describe, it, expect } from 'vitest'
import { admin } from '../setup/seedUsuarios'

// Techdebt #240 (Fase 0 del análisis funcional #239): comprueba que el
// backfill de la migración dejó exactamente un club, y que todas las filas
// ya existentes de personas/equipos/pabellones (sembradas antes de que
// club_id existiera) quedaron apuntando a él. `personas` hereda aquí el
// club_id que antes vivía en `perfiles` (techdebt #247).

describe('clubes (backfill de club_id)', () => {
  it('existe exactamente un club', async () => {
    const { data, error } = await admin.from('clubes').select('id')
    if (error) throw error
    expect(data).toHaveLength(1)
  })

  it('todas las filas de personas/equipos/pabellones apuntan al único club', async () => {
    const { data: clubes, error: errorClub } = await admin.from('clubes').select('id')
    if (errorClub) throw errorClub
    const clubId = clubes![0].id

    for (const tabla of ['personas', 'equipos', 'pabellones'] as const) {
      const { data, error } = await admin.from(tabla).select('id, club_id')
      if (error) throw error
      for (const fila of data ?? []) {
        expect(fila.club_id, `${tabla}.${fila.id} sin club_id`).toBe(clubId)
      }
    }
  })
})
