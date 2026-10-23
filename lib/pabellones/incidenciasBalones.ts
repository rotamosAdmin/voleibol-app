import type { PoolClient } from 'pg'
import { notificarIncidencia } from '../notificarIncidencia'
import { enSegundoPlano } from '../segundoPlano'
import { TIPOS_BALON } from './tiposBalon'

// Feature #267: incidencia de material cuando faltan balones. La escritura va
// en `sincronizar_incidencia_balones()` (SECURITY DEFINER): quien lleva la
// sesión o el partido no puede actualizar `incidencias` por RLS. Todas las
// funciones corren en la transacción de quien las llama (también la de
// sistema del cierre automático); el aviso por email
// (`avisarIncidenciasBalones`) se manda después de confirmarla.

/** Cuándo se detectó que faltaban: al empezar o al terminar un entrenamiento, o al cerrar el material de un partido. */
export type OrigenBalones = 'inicio' | 'fin' | 'partido'

const MOMENTO: Record<OrigenBalones, string> = {
  inicio: 'al iniciar el entrenamiento',
  fin: 'al finalizar el entrenamiento',
  partido: 'al cerrar el material del partido',
}

export function etiquetaTipoBalon(tipo: string): string {
  return TIPOS_BALON.find((t) => t.id === tipo)?.etiqueta ?? tipo.toUpperCase()
}

export function textoBalones(cantidad: number, tipo: string): string {
  return `${cantidad} ${cantidad === 1 ? 'balón' : 'balones'} ${etiquetaTipoBalon(tipo)}`
}

/** Balones que faltan al iniciar: lo debido menos lo que cuenta el entrenador (nunca negativo). */
export function faltantesAlIniciar(debidos: number, recibidos: number): number {
  return Math.max(0, debidos - recibidos)
}

export function descripcionIncidenciaBalones(datos: {
  origen: OrigenBalones
  faltantes: number
  tipoBalon: string
  contexto: string
}): string {
  const verbo = datos.faltantes === 1 ? 'Falta' : 'Faltan'
  return `${verbo} ${textoBalones(datos.faltantes, datos.tipoBalon)} ${MOMENTO[datos.origen]}: ${datos.contexto}.`
}

type FilaSesionBalones = {
  id: string
  tipo_balon: string
  balones_recibidos: number | null
  balones_recibidos_confirmado: boolean
  balones_perdidos: number | null
  cancha_id: string | null
  pabellon_id: string | null
  equipo: string
  cancha: string | null
  pabellon: string | null
  debidos: number | null
}

async function sincronizar(
  client: PoolClient,
  datos: {
    sesionId: string | null
    partidoId: string | null
    origen: OrigenBalones
    canchaId: string
    pabellonId: string | null
    tipoBalon: string
    faltantes: number
    contexto: string
  }
): Promise<string | null> {
  const { rows } = await client.query<{ id: string | null }>(
    'select sincronizar_incidencia_balones($1, $2, $3, $4, $5, $6, $7, $8) as id',
    [
      datos.sesionId,
      datos.partidoId,
      datos.origen,
      datos.canchaId,
      datos.pabellonId,
      datos.tipoBalon,
      datos.faltantes,
      datos.faltantes > 0
        ? descripcionIncidenciaBalones({ origen: datos.origen, faltantes: datos.faltantes, tipoBalon: datos.tipoBalon, contexto: datos.contexto })
        : null,
    ]
  )
  return rows[0]?.id ?? null
}

/**
 * Abre, actualiza o retira la incidencia de balones de un entrenamiento.
 * `inicio`: faltan los debidos (`balones_debidos_sesion`) menos los que
 * cuenta el entrenador; `fin`: los perdidos. En un entrenamiento fusionado
 * (`parejaId`) se suman las dos pistas y la incidencia cuelga de la principal.
 * Devuelve el id si ha creado una incidencia nueva.
 */
export async function sincronizarBalonesSesion(
  client: PoolClient,
  datos: { sesionId: string; parejaId?: string | null; origen: 'inicio' | 'fin' }
): Promise<string | null> {
  const ids = [datos.sesionId, ...(datos.parejaId ? [datos.parejaId] : [])]
  const { rows } = await client.query<FilaSesionBalones>(
    `select s.id, s.tipo_balon, s.balones_recibidos, s.balones_recibidos_confirmado, s.balones_perdidos, e.cancha_id,
            pabellon_efectivo(e.cancha_id, e.pabellon_id) as pabellon_id,
            eq.nombre as equipo, ca.nombre as cancha, pa.nombre as pabellon,
            balones_debidos_sesion(s.id) as debidos
       from sesiones s
       join eventos e on e.id = s.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
      where s.id = any($1::uuid[])`,
    [ids]
  )
  const principal = rows.find((f) => f.id === datos.sesionId)
  if (!principal?.cancha_id) return null

  let faltantes: number
  if (datos.origen === 'fin') {
    faltantes = rows.reduce((total, f) => total + (f.balones_perdidos ?? 0), 0)
  } else {
    // Sin recuento del entrenador (solo el ajuste automático a los
    // disponibles de la página), no hay nada que comparar.
    if (principal.balones_recibidos === null || !principal.balones_recibidos_confirmado) return null
    const debidos = rows.reduce((total, f) => total + (f.debidos ?? 0), 0)
    const recibidos = rows.reduce((total, f) => total + (f.balones_recibidos ?? 0), 0)
    faltantes = faltantesAlIniciar(debidos, recibidos)
  }

  return sincronizar(client, {
    sesionId: principal.id,
    partidoId: null,
    origen: datos.origen,
    canchaId: principal.cancha_id,
    pabellonId: principal.pabellon_id,
    tipoBalon: principal.tipo_balon,
    faltantes,
    contexto: `${principal.equipo} · ${principal.pabellon ?? ''} ${principal.cancha ?? ''}`.replace(/\s+/g, ' ').trim(),
  })
}

/**
 * Al cerrar un entrenamiento, las dos incidencias: lo que faltaba al iniciar
 * y lo perdido. La de inicio se sincroniza aquí y no en cada pulsación del
 * contador (bugfix #887), así una corrección mientras se cuenta no crea,
 * borra y vuelve a crear la incidencia ni repite el aviso. Devuelve los ids
 * de las que ha creado.
 */
export async function sincronizarBalonesAlCerrar(
  client: PoolClient,
  datos: { sesionId: string; parejaId?: string | null }
): Promise<Array<string | null>> {
  return [
    await sincronizarBalonesSesion(client, { ...datos, origen: 'inicio' }),
    await sincronizarBalonesSesion(client, { ...datos, origen: 'fin' }),
  ]
}

/** Incidencia de los balones no devueltos de un partido local con la cancha asignada. */
export async function sincronizarBalonesPartido(client: PoolClient, partidoId: string): Promise<string | null> {
  const { rows } = await client.query<{
    tipo_balon: string
    balones_no_devueltos: number | null
    cancha_id: string | null
    pabellon_id: string | null
    equipo: string
    rival: string | null
    cancha: string | null
    pabellon: string | null
  }>(
    `select p.tipo_balon, p.balones_no_devueltos, e.cancha_id, pabellon_efectivo(e.cancha_id, e.pabellon_id) as pabellon_id,
            eq.nombre as equipo, p.rival, ca.nombre as cancha, pa.nombre as pabellon
       from partidos p
       join eventos e on e.id = p.evento_id
       join equipos eq on eq.id = e.equipo_id
       left join canchas ca on ca.id = e.cancha_id
       left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
      where p.id = $1 and p.es_local`,
    [partidoId]
  )
  const fila = rows[0]
  if (!fila?.cancha_id) return null

  return sincronizar(client, {
    sesionId: null,
    partidoId,
    origen: 'partido',
    canchaId: fila.cancha_id,
    pabellonId: fila.pabellon_id,
    tipoBalon: fila.tipo_balon,
    faltantes: fila.balones_no_devueltos ?? 0,
    contexto: `${fila.equipo}${fila.rival ? ` – ${fila.rival}` : ''} · ${fila.pabellon ?? ''} ${fila.cancha ?? ''}`.replace(/\s+/g, ' ').trim(),
  })
}

/** Avisa por email, tras la respuesta, de las incidencias recién creadas; un fallo del correo no afecta a quien las provocó. */
export function avisarIncidenciasBalones(ids: Array<string | null | undefined>): void {
  for (const id of ids) {
    if (id) enSegundoPlano('incidencia de balones', () => notificarIncidencia(id))
  }
}
