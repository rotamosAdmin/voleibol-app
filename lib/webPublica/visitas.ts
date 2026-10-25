import { conTransaccionSistema } from '@/lib/db/conTransaccion'
import { PAGINAS_VISITAS, type PaginaVisitas } from './enviarVisita'

/** Visitas de una página de la web pública en los últimos 7 y 30 días (el de hoy incluido). */
export type VisitasDePagina = { pagina: PaginaVisitas; ultimos7: number; ultimos30: number }

export type ResumenVisitas = {
  /** Hay algún recuento guardado (la purga conserva 12 meses). */
  hayVisitas: boolean
  paginas: VisitasDePagina[]
}

/**
 * Suma una visita a la página en el día de hoy de la zona del club. Solo
 * recuenta: no recibe ni guarda nada de quien visita (feature #774). El
 * `ON CONFLICT` hace atómico el incremento.
 */
export async function registrarVisita(pagina: PaginaVisitas): Promise<void> {
  await conTransaccionSistema((client) =>
    client.query(
      `insert into visitas_web_publica (pagina, dia, total)
       values ($1, (now() at time zone zona_horaria_club())::date, 1)
       on conflict (pagina, dia) do update set total = visitas_web_publica.total + 1`,
      [pagina]
    )
  )
}

/**
 * Lo que enseña Ajustes › KPI. El que llame ya ha comprobado el permiso
 * (`gestionarClub`): la tabla solo se toca desde el camino de sistema.
 */
export async function obtenerResumenVisitas(): Promise<ResumenVisitas> {
  const { rows, hayVisitas } = await conTransaccionSistema(async (client) => {
    const resultado = await client.query<{ pagina: PaginaVisitas; ultimos7: number; ultimos30: number }>(
      `with hoy as (select (now() at time zone zona_horaria_club())::date as dia)
       select v.pagina,
              coalesce(sum(v.total) filter (where v.dia > hoy.dia - 7), 0)::int as ultimos7,
              coalesce(sum(v.total) filter (where v.dia > hoy.dia - 30), 0)::int as ultimos30
         from visitas_web_publica v, hoy
        group by v.pagina`
    )
    return { rows: resultado.rows, hayVisitas: resultado.rows.length > 0 }
  })
  return {
    hayVisitas,
    paginas: PAGINAS_VISITAS.map((pagina) => rows.find((f) => f.pagina === pagina) ?? { pagina, ultimos7: 0, ultimos30: 0 }),
  }
}
