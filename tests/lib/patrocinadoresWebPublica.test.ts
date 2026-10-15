import { describe, it, expect } from 'vitest'
import { patrocinadoresWebPublica } from '@/lib/webPublica/patrocinadoresWebPublica'
import { VERSION_FORMATO_WEB_PUBLICA, type DatosWebPublica } from '@/lib/webPublica/formato'

// Bugfix #823: patrocinadores de la franja del pie de la web pública, en su
// orden o barajados en cada carga con «Orden aleatorio» (#819).

const LISTA: NonNullable<DatosWebPublica['patrocinadores']> = ['a', 'b', 'c'].map((id) => ({
  id,
  nombre: `Patrocinador ${id}`,
  logoUrl: `patrocinadores/${id}.png`,
  web: `https://${id}.es`,
  destinoLogo: 'web' as const,
}))

function datos(extra: Partial<DatosWebPublica> & { aleatorio?: boolean } = {}): DatosWebPublica {
  const { aleatorio, ...resto } = extra
  return {
    version: VERSION_FORMATO_WEB_PUBLICA,
    generadoEn: '2026-10-15T10:00:00.000Z',
    club: { nombre: 'Club', nombreCorto: 'Club', escudoUrl: null, paleta: null, patrocinadoresOrdenAleatorio: aleatorio },
    temporadaNombre: null,
    equipos: [],
    partidos: [],
    clasificaciones: [],
    patrocinadores: LISTA,
    ...resto,
  }
}

describe('patrocinadoresWebPublica', () => {
  it('sin «Orden aleatorio», en su orden y con el logotipo relativo a la carpeta del club', () => {
    const resultado = patrocinadoresWebPublica(datos({ aleatorio: false }), '../', () => 0)
    expect(resultado.map((p) => p.id)).toEqual(['a', 'b', 'c'])
    expect(resultado[0].logoUrl).toBe('../patrocinadores/a.png')
  })

  it('con «Orden aleatorio», barajados (Fisher-Yates) sin perder ninguno', () => {
    // Con 0 siempre: cada posición desde el final se cambia con la primera.
    expect(patrocinadoresWebPublica(datos({ aleatorio: true }), '', () => 0).map((p) => p.id)).toEqual(['b', 'c', 'a'])
  })

  it('un datos.json anterior al bugfix (sin patrocinadores ni el ajuste) da una lista vacía', () => {
    const anterior = datos({ patrocinadores: undefined })
    delete anterior.club.patrocinadoresOrdenAleatorio
    expect(patrocinadoresWebPublica(anterior, '')).toEqual([])
  })
})
