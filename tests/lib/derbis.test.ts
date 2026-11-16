import { describe, it, expect, vi } from 'vitest'
import type { PoolClient } from 'pg'
import { SQL_DERBI_CLAVE, clavesDeDerbi, derbisDeLasClaves, sinDerbisRepetidos } from '@/lib/competiciones/derbis'

// Features #833 y #1089: un partido entre dos equipos del club (liga, federado o ADS) se ve una sola vez
// y con sus dos equipos resaltados.
describe('sinDerbisRepetidos', () => {
  const clave = (f: { derbi_clave: string | null }) => f.derbi_clave

  it('deja una sola fila por derbi, la de menor id, y no toca el resto', () => {
    const filas = [
      { id: 'b', derbi_clave: 'liga:1' },
      { id: 'a', derbi_clave: 'liga:1' },
      { id: 'c', derbi_clave: 'liga:2' },
      { id: 'd', derbi_clave: null },
      { id: 'e', derbi_clave: null },
    ]

    expect(sinDerbisRepetidos(filas, clave).map((f) => f.id)).toEqual(['a', 'c', 'd', 'e'])
  })

  it('si solo hay una de las dos filas (ámbito de un entrenador, o «Equipo» elegido), la conserva', () => {
    expect(sinDerbisRepetidos([{ id: 'z', derbi_clave: 'liga:1' }], clave)).toHaveLength(1)
  })
})

describe('clavesDeDerbi', () => {
  it('liga y ADS: dos copias con un rival distinto cada una (cada equipo ve al otro) son un derbi', () => {
    const copias = [
      { clave: 'p:1', rival: 'Senior B', clubIdExterno: null, rivalClubIdExterno: null },
      { clave: 'p:1', rival: 'Senior A', clubIdExterno: null, rivalClubIdExterno: null },
    ]
    expect([...clavesDeDerbi(copias)]).toEqual(['p:1'])
  })

  it('federado: el mismo club en los dos lados es un derbi, aunque las dos copias digan el mismo rival', () => {
    const copias = [
      { clave: 'p:2', rival: 'CV COLLADO VILLALBA B', clubIdExterno: '77', rivalClubIdExterno: '77' },
      { clave: 'p:2', rival: 'CV COLLADO VILLALBA B', clubIdExterno: '77', rivalClubIdExterno: '77' },
    ]
    expect(clavesDeDerbi(copias).has('p:2')).toBe(true)
  })

  it('federado: un partido del otro equipo contra un tercero, importado en las dos competiciones, no es un derbi', () => {
    const copias = [
      { clave: 'p:3', rival: 'CV Tercero', clubIdExterno: '77', rivalClubIdExterno: '90' },
      { clave: 'p:3', rival: 'cv  tercero', clubIdExterno: '77', rivalClubIdExterno: '90' },
    ]
    expect(clavesDeDerbi(copias).size).toBe(0)
  })

  it('una sola copia, o claves distintas, no son derbi', () => {
    expect(
      clavesDeDerbi([
        { clave: 'p:4', rival: 'A', clubIdExterno: '77', rivalClubIdExterno: '77' },
        { clave: 'p:5', rival: 'B', clubIdExterno: '77', rivalClubIdExterno: '77' },
      ]).size
    ).toBe(0)
  })
})

describe('derbisDeLasClaves', () => {
  function clienteCon(filas: object[]) {
    const query = vi.fn().mockResolvedValue({ rows: filas })
    return { cliente: { query } as unknown as PoolClient, query }
  }

  it('sin claves no consulta nada', async () => {
    const { cliente, query } = clienteCon([])
    expect((await derbisDeLasClaves(cliente, [null, undefined])).size).toBe(0)
    expect(query).not.toHaveBeenCalled()
  })

  it('consulta todas las copias de esas claves y devuelve las que son un derbi', async () => {
    const { cliente, query } = clienteCon([
      { clave: 'prov:10', rival: 'B', club_id_externo: null, rival_club_id_externo: null },
      { clave: 'prov:10', rival: 'A', club_id_externo: null, rival_club_id_externo: null },
      { clave: 'prov:11', rival: 'X', club_id_externo: null, rival_club_id_externo: null },
      { clave: 'prov:99', rival: 'Y', club_id_externo: null, rival_club_id_externo: null },
      { clave: 'prov:99', rival: 'Z', club_id_externo: null, rival_club_id_externo: null },
    ])

    const derbis = await derbisDeLasClaves(cliente, ['prov:10', 'prov:10', 'prov:11', null])

    expect([...derbis]).toEqual(['prov:10'])
    expect(query.mock.calls[0][1][0]).toEqual(['10', '11'])
  })
})

describe('SQL_DERBI_CLAVE', () => {
  it('cubre liga, federado y ADS, y no csv ni manual (su id de partido no es único)', () => {
    for (const adaptador of ['liga', 'fmvb', 'rfevb', 'clupik']) expect(SQL_DERBI_CLAVE).toContain(`'${adaptador}'`)
    expect(SQL_DERBI_CLAVE).not.toContain("'csv'")
    expect(SQL_DERBI_CLAVE).not.toContain("'manual'")
  })
})
