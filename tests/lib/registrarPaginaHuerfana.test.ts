import { randomUUID } from 'node:crypto'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { registrarPaginaHuerfana } from '@/lib/operaciones/registrarPaginaHuerfana'
import { accionComo } from '../setup/peticionComo'
import { almacenCookiePeticion } from '../setup/mockNextHeaders'
import { admin } from '../setup/seedUsuarios'
import { registroDeLimpieza } from '../setup/limpiezaDatosPrueba'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

const limpieza = registroDeLimpieza()

// El tope de alertas abiertas (5) cuenta todas las de «Página no
// encontrada», no solo las de este fichero: las que ya hubiera abiertas en
// la base local se resuelven al empezar y se reabren al terminar.
let abiertasPrevias: string[] = []
beforeAll(async () => {
  abiertasPrevias = await conTransaccionPropietario(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `update operaciones set estado = 'resuelta'
        where tipo = 'alerta' and estado = 'abierta' and starts_with(descripcion, 'Página no encontrada: ')
        returning id`
    )
    return rows.map((fila) => fila.id)
  })
})
afterAll(async () => {
  await limpieza.limpiar()
  await conTransaccionPropietario((client) =>
    client.query(`update operaciones set estado = 'abierta' where id = any($1::uuid[])`, [abiertasPrevias])
  )
})

async function alertasDeRuta(ruta: string) {
  const { data } = await admin
    .from('operaciones')
    .select('id, tipo, estado, area_responsable, descripcion, creador_id')
    .like('descripcion', `Página no encontrada: ${ruta}%`)
  for (const fila of data ?? []) limpieza.operacion(fila.id as string)
  return data ?? []
}

async function resolverAlertas(ids: string[]): Promise<void> {
  await conTransaccionPropietario((client) =>
    client.query(`update operaciones set estado = 'resuelta' where id = any($1::uuid[])`, [ids])
  )
}

// Feature #310: app/not-found.tsx dispara esto al montar. Bugfix #888: es un
// endpoint público, así que solo registra con sesión, deduplica y tiene tope.
describe('registrarPaginaHuerfana', () => {
  it('sin sesión no registra nada', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`

    await almacenCookiePeticion.run('', () => registrarPaginaHuerfana(ruta))

    expect(await alertasDeRuta(ruta)).toHaveLength(0)
  })

  it('con sesión, registra una alerta del sistema con la ruta y quién la visitó', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(ruta))

    const alertas = await alertasDeRuta(ruta)
    expect(alertas).toHaveLength(1)
    expect(alertas[0].tipo).toBe('alerta')
    expect(alertas[0].estado).toBe('abierta')
    expect(alertas[0].area_responsable).toBe('Administración')
    expect(alertas[0].descripcion).toContain('visitada por')
    // La alerta la genera el sistema, no la persona logueada — igual que el
    // resto de alertas (issue #336): sin creador_id aunque hubiera sesión.
    expect(alertas[0].creador_id).toBeNull()
    await resolverAlertas(alertas.map((a) => a.id as string))
  })

  it('dos visitas a la misma ruta dejan una sola alerta abierta', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(ruta))
    await accionComo('admin', () => registrarPaginaHuerfana(ruta))

    const alertas = await alertasDeRuta(ruta)
    expect(alertas).toHaveLength(1)
    await resolverAlertas(alertas.map((a) => a.id as string))
  })

  it('con la alerta ya resuelta, una nueva visita vuelve a registrarla', async () => {
    const ruta = `/ruta-inventada-${randomUUID()}`
    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(ruta))
    await resolverAlertas((await alertasDeRuta(ruta)).map((a) => a.id as string))

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(ruta))

    const alertas = await alertasDeRuta(ruta)
    expect(alertas).toHaveLength(2)
    await resolverAlertas(alertas.map((a) => a.id as string))
  })

  it('una ruta con % no se confunde con otra que encaje como patrón', async () => {
    const sufijo = randomUUID()
    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(`/a%-${sufijo}`))

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(`/abc-${sufijo}`))

    const alertas = [...(await alertasDeRuta(`/a%-${sufijo}`)), ...(await alertasDeRuta(`/abc-${sufijo}`))]
    const distintas = new Set(alertas.map((a) => a.id))
    expect(distintas.size).toBe(2)
    await resolverAlertas([...distintas] as string[])
  })

  it('guarda solo el pathname, sin query, y como mucho 300 caracteres', async () => {
    const prefijo = `/ruta-inventada-${randomUUID()}`
    const ruta = `${prefijo}${'x'.repeat(100_000)}?token=secreto#ancla`

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(ruta))

    const alertas = await alertasDeRuta(prefijo)
    expect(alertas).toHaveLength(1)
    const descripcion = alertas[0].descripcion as string
    expect(descripcion).not.toContain('token=secreto')
    expect(descripcion.split(' (visitada por ')[0]).toBe(`Página no encontrada: ${ruta.slice(0, 300)}`)
    await resolverAlertas(alertas.map((a) => a.id as string))
  })

  it('lo que no tiene forma de ruta no se registra', async () => {
    const texto = `sin-barra-${randomUUID()}`

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(texto))
    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana({ ruta: texto } as unknown as string))

    expect(await alertasDeRuta(texto)).toHaveLength(0)
  })

  it('con 5 alertas abiertas no se registra ninguna más', async () => {
    const ids = await conTransaccionPropietario(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into operaciones (tipo, area_responsable, descripcion)
         select 'alerta', 'Administración', 'Página no encontrada: /relleno-' || gen_random_uuid()
           from generate_series(1, 5 - (
             select count(*) from operaciones
              where tipo = 'alerta' and estado = 'abierta' and starts_with(descripcion, 'Página no encontrada: ')))
         returning id`
      )
      return rows.map((fila) => fila.id)
    })
    for (const id of ids) limpieza.operacion(id)
    const ruta = `/ruta-inventada-${randomUUID()}`

    await accionComo('entrenadorPrincipal', () => registrarPaginaHuerfana(ruta))

    expect(await alertasDeRuta(ruta)).toHaveLength(0)
  })
})
