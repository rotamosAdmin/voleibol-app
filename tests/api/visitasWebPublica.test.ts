import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { POST } from '@/app/api/visitas-web-publica/route'
import { obtenerResumenVisitas } from '@/lib/webPublica/visitas'
import { ORIGEN_WEB_PUBLICA } from '@/lib/webPublica/formato'
import { contarTransacciones } from '../setup/contarTransacciones'
import { conTransaccionPropietario } from '../setup/conTransaccionPropietario'

// Feature #774: contador de visitas de la web pública. La ruta es pública y
// solo suma un recuento por página y día; descarta, sin tocar la base, lo que
// no es una visita del club. Los recuentos de la base local se guardan antes
// y se restauran al terminar: el test no deja ni quita filas.

const SLUG = 'club-de-prueba-774'
const NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'

type Fila = { pagina: string; dia: string; total: number }
let guardadas: Fila[] = []

function visita(cuerpo: unknown, cabeceras: Record<string, string> = {}) {
  return new Request('http://localhost/api/visitas-web-publica', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8', Origin: ORIGEN_WEB_PUBLICA, 'User-Agent': NAVEGADOR, ...cabeceras },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  })
}

async function recuento(): Promise<Fila[]> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<Fila>('select pagina, dia::text, total from visitas_web_publica order by pagina, dia')
  )
  return rows
}

async function totalDeHoy(pagina: string): Promise<number> {
  const { rows } = await conTransaccionPropietario((client) =>
    client.query<{ total: number }>(
      `select coalesce(sum(total), 0)::int as total from visitas_web_publica
        where pagina = $1 and dia = (now() at time zone zona_horaria_club())::date`,
      [pagina]
    )
  )
  return rows[0].total
}

async function vaciar() {
  await conTransaccionPropietario((client) => client.query('delete from visitas_web_publica'))
}

beforeAll(async () => {
  guardadas = await recuento()
})

afterAll(async () => {
  await conTransaccionPropietario(async (client) => {
    await client.query('delete from visitas_web_publica')
    for (const f of guardadas) {
      await client.query('insert into visitas_web_publica (pagina, dia, total) values ($1, $2, $3)', [f.pagina, f.dia, f.total])
    }
  })
})

beforeEach(async () => {
  process.env.WEB_PUBLICA_SLUG = SLUG
  await vaciar()
})

afterEach(() => {
  delete process.env.WEB_PUBLICA_SLUG
})

describe('POST /api/visitas-web-publica', () => {
  it('suma una visita a la página en el día de hoy de la zona del club, y otra más la segunda vez', async () => {
    expect((await POST(visita({ slug: SLUG, pagina: 'partidos' }))).status).toBe(204)
    expect(await totalDeHoy('partidos')).toBe(1)
    expect((await POST(visita({ slug: SLUG, pagina: 'partidos' }))).status).toBe(204)
    expect(await totalDeHoy('partidos')).toBe(2)
    expect(await totalDeHoy('clasificacion')).toBe(0)

    await POST(visita({ slug: SLUG, pagina: 'clasificacion' }))
    expect(await totalDeHoy('clasificacion')).toBe(1)
  })

  it('no se pierden visitas simultáneas', async () => {
    await Promise.all(Array.from({ length: 8 }, () => POST(visita({ slug: SLUG, pagina: 'partidos' }))))
    expect(await totalDeHoy('partidos')).toBe(8)
  })

  it('no guarda más que la página, el día y el total', async () => {
    const { rows } = await conTransaccionPropietario((client) =>
      client.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_name = 'visitas_web_publica' order by column_name"
      )
    )
    expect(rows.map((r) => r.column_name)).toEqual(['dia', 'pagina', 'total'])
  })

  it.each([
    ['otro origen', () => visita({ slug: SLUG, pagina: 'partidos' }, { Origin: 'https://otra-web.example' })],
    ['sin origen', () => visita({ slug: SLUG, pagina: 'partidos' }, { Origin: '' })],
    ['un rastreador', () => visita({ slug: SLUG, pagina: 'partidos' }, { 'User-Agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' })],
    ['sin user agent', () => visita({ slug: SLUG, pagina: 'partidos' }, { 'User-Agent': '' })],
    ['otro slug', () => visita({ slug: 'otro-club', pagina: 'partidos' })],
    ['una página que no cuenta', () => visita({ slug: SLUG, pagina: 'admin' })],
    ['un cuerpo que no es JSON', () => visita('esto no es json')],
    ['un cuerpo vacío', () => visita('')],
    ['un cuerpo que no es un objeto', () => visita('42')],
    ['un cuerpo demasiado grande', () => visita({ slug: SLUG, pagina: 'partidos', relleno: 'x'.repeat(1000) })],
  ])('descarta con 204, sin tocar la base: %s', async (_motivo, peticion) => {
    const { resultado, transacciones } = await contarTransacciones(() => POST(peticion()))
    expect(resultado.status).toBe(204)
    expect(transacciones).toEqual({ usuario: 0, sistema: 0 })
    expect(await recuento()).toEqual([])
  })

  it('si el servidor no conoce su slug (WEB_PUBLICA_SLUG), no cuenta nada', async () => {
    delete process.env.WEB_PUBLICA_SLUG
    const { resultado, transacciones } = await contarTransacciones(() => POST(visita({ slug: SLUG, pagina: 'partidos' })))
    expect(resultado.status).toBe(204)
    expect(transacciones).toEqual({ usuario: 0, sistema: 0 })
    expect(await recuento()).toEqual([])
  })

  it('no devuelve datos', async () => {
    const respuesta = await POST(visita({ slug: SLUG, pagina: 'partidos' }))
    expect(await respuesta.text()).toBe('')
  })
})

describe('obtenerResumenVisitas', () => {
  it('sin ninguna visita, avisa de que no hay y devuelve las dos páginas a cero', async () => {
    expect(await obtenerResumenVisitas()).toEqual({
      hayVisitas: false,
      paginas: [
        { pagina: 'partidos', ultimos7: 0, ultimos30: 0 },
        { pagina: 'clasificacion', ultimos7: 0, ultimos30: 0 },
      ],
    })
  })

  it('cuenta los últimos 7 y 30 días de cada página, contando hoy', async () => {
    await conTransaccionPropietario(async (client) => {
      for (const [pagina, desfase, total] of [
        ['partidos', 0, 5],
        ['partidos', 6, 4],
        ['partidos', 7, 3],
        ['partidos', 29, 2],
        ['partidos', 30, 100],
        ['clasificacion', 1, 7],
      ] as const) {
        await client.query(
          'insert into visitas_web_publica (pagina, dia, total) values ($1, (now() at time zone zona_horaria_club())::date - $2::int, $3)',
          [pagina, desfase, total]
        )
      }
    })
    expect(await obtenerResumenVisitas()).toEqual({
      hayVisitas: true,
      paginas: [
        { pagina: 'partidos', ultimos7: 9, ultimos30: 14 },
        { pagina: 'clasificacion', ultimos7: 7, ultimos30: 7 },
      ],
    })
  })
})
