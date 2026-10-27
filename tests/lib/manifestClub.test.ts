import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import manifest, * as moduloManifiesto from '@/app/manifest'
import { paletaDesdeBD } from '@/lib/paletaClub'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #1015: manifiesto de la aplicación instalable de cada club, contra
// la BD local real. Modifica `escudo_url` y `paleta` de la fila única de
// `clubes`, que no es de prueba: se guardan antes y se restauran al terminar
// (docs/TESTING.md, «Limpieza de datos de prueba»).

let original: { escudo_url: string | null; paleta: unknown; nombre: string; nombre_corto: string; nombre_app: string | null }

beforeAll(async () => {
  original = await conTransaccionPropietario(
    async (client) => (await client.query('select escudo_url, paleta, nombre, nombre_corto, nombre_app from clubes limit 1')).rows[0]
  )
})

afterAll(async () => {
  await conTransaccionPropietario((client) =>
    client.query('update clubes set escudo_url = $1, paleta = $2::jsonb, nombre_app = $3', [
      original.escudo_url,
      original.paleta === null ? null : JSON.stringify(original.paleta),
      original.nombre_app,
    ])
  )
})

describe('app/manifest.ts', () => {
  it('se genera en cada petición: lee el club de la base y no puede cachearse', () => {
    expect(moduloManifiesto.dynamic).toBe('force-dynamic')
  })

  it('con escudo: nombre, colores de la paleta e iconos de 192 y 512 px del club', async () => {
    await conTransaccionPropietario((client) =>
      client.query(`update clubes set escudo_url = $1, paleta = '{"primario":"#112233","fondo":"#FFEEDD"}'::jsonb`, [
        'http://127.0.0.1:54321/storage/v1/object/public/club/escudo-manifiesto.png',
      ])
    )

    const resultado = await manifest()

    expect(resultado).toMatchObject({
      name: original.nombre,
      short_name: original.nombre_app ?? original.nombre_corto,
      lang: 'es',
      start_url: '/',
      scope: '/',
      display: 'standalone',
    })
    expect(resultado.theme_color?.toLowerCase()).toBe('#112233')
    expect(resultado.background_color?.toLowerCase()).toBe('#ffeedd')
    expect(resultado.icons).toHaveLength(2)
    expect(resultado.icons?.map((icono) => icono.sizes)).toEqual(['192x192', '512x512'])
    expect(resultado.icons?.[0].src).toMatch(/^\/api\/club\/icono\?tam=192&v=[0-9a-f]{10}$/)
    expect(resultado.icons?.[1].src).toMatch(/^\/api\/club\/icono\?tam=512&v=[0-9a-f]{10}$/)
    expect(resultado.icons?.every((icono) => icono.type === 'image/png')).toBe(true)
  })

  // Feature #1020: el nombre con el que se instala sale de Ajustes › Identidad.
  it('short_name es el nombre de la aplicación y, sin él, el nombre corto', async () => {
    await conTransaccionPropietario((client) => client.query(`update clubes set nombre_app = 'Voleibol CVillalba'`))
    expect((await manifest()).short_name).toBe('Voleibol CVillalba')

    await conTransaccionPropietario((client) => client.query('update clubes set nombre_app = null'))
    expect((await manifest()).short_name).toBe(original.nombre_corto)
  })

  it('sin escudo no declara iconos (el navegador no ofrece instalar) y usa la paleta por defecto', async () => {
    await conTransaccionPropietario((client) => client.query('update clubes set escudo_url = null, paleta = null'))

    const resultado = await manifest()

    expect(resultado.icons).toEqual([])
    expect(resultado.theme_color).toBe(paletaDesdeBD(null).primario)
    expect(resultado.background_color).toBe(paletaDesdeBD(null).fondo)
  })
})
