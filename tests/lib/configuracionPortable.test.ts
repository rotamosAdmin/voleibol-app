import { describe, it, expect } from 'vitest'
import {
  FORMATO_CONFIGURACION,
  VERSION_ESQUEMA_CONFIGURACION,
  construirConfiguracionPortable,
  nombreArchivoConfiguracion,
} from '@/lib/configuracionPortable'
import type { DatosIdentidadClub } from '@/lib/identidadClub'
import { PALETA_POR_DEFECTO } from '@/lib/paletaClub'

// Feature #677: formato del fichero de "Exportar configuración" — lista
// cerrada de campos, versión del esquema y nombre del archivo.

const IDENTIDAD: DatosIdentidadClub = {
  nombre: 'Club Voleibol Collado Villalba',
  nombreCorto: 'Collado Villalba',
  nombreApp: null,
  subtitulo: null,
  ciudad: 'Collado Villalba, Madrid',
  emailContacto: 'club@cvillalba.es',
  telefono: null,
  web: null,
  descripcion: null,
  cif: 'G12345678',
  numeroRegistro: null,
  fechaConstitucion: '2005-03-15',
  redInstagram: 'cvillalba',
  redX: null,
  redFacebook: null,
  redYoutube: null,
}

const CONTEXTO = { exportadoEn: '2026-10-10T16:00:00.000Z', versionAplicacion: '1.0.0' }

describe('construirConfiguracionPortable', () => {
  it('incluye formato, versión del esquema y los valores de las tres pestañas', () => {
    const configuracion = construirConfiguracionPortable(
      { identidad: IDENTIDAD, paleta: PALETA_POR_DEFECTO, duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary' },
      { escudo: null, login: { incluida: false, motivo: 'm' } },
      CONTEXTO
    )

    expect(configuracion).toEqual({
      formato: FORMATO_CONFIGURACION,
      versionEsquema: VERSION_ESQUEMA_CONFIGURACION,
      ...CONTEXTO,
      identidad: IDENTIDAD,
      apariencia: { paleta: PALETA_POR_DEFECTO },
      general: { duracionEntrenamientoMinutos: 75, zonaHoraria: 'Atlantic/Canary' },
      imagenes: { escudo: null, login: { incluida: false, motivo: 'm' } },
    })
  })

  it('no exporta ningún campo que no esté en la lista, aunque llegue en los datos', () => {
    const identidadConExtras = {
      ...IDENTIDAD,
      id: 'a7c1…',
      domicilio: 'Calle Falsa 1',
      passwordHash: 'x',
      escudoUrl: '/escudo.png',
    } as DatosIdentidadClub

    const configuracion = construirConfiguracionPortable(
      { identidad: identidadConExtras, paleta: null, duracionEntrenamientoMinutos: 90, zonaHoraria: 'Europe/Madrid' },
      { escudo: null, login: null },
      CONTEXTO
    )

    expect(Object.keys(configuracion.identidad).sort()).toEqual(Object.keys(IDENTIDAD).sort())
    expect(JSON.stringify(configuracion)).not.toMatch(/domicilio|passwordHash|escudoUrl|a7c1/)
    expect(configuracion.apariencia).toEqual({ paleta: null })
  })
})

describe('nombreArchivoConfiguracion', () => {
  it('usa el nombre corto sin tildes ni símbolos y la fecha', () => {
    expect(nombreArchivoConfiguracion('Collado Villalba', '2026-10-10')).toBe('configuracion-collado-villalba-2026-10-10.json')
    expect(nombreArchivoConfiguracion('C.V. Móstoles ', '2026-10-10')).toBe('configuracion-c-v-mostoles-2026-10-10.json')
    expect(nombreArchivoConfiguracion('¡!', '2026-10-10')).toBe('configuracion-club-2026-10-10.json')
  })
})
