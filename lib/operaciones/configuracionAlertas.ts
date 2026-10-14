import type { PoolClient } from 'pg'

/**
 * Catálogo de alertas automáticas de "operaciones" que el admin puede
 * activar/desactivar (feature #570). Nombre y descripción viven aquí, no en
 * BD: "configuracion_alertas" solo guarda si cada `codigo` está activo
 * (su CHECK admite exactamente estos códigos — añadir una alerta nueva
 * exige ampliar ambos a la vez).
 */
export const CATALOGO_ALERTAS = [
  {
    codigo: 'entrenamiento_insuficiente',
    nombre: 'Entrenamiento insuficiente esta semana',
    descripcion: 'Al abrir la bandeja, avisa de cada equipo que lleva menos entrenamientos de los que marca su horario semanal (de lunes a ayer).',
  },
  {
    codigo: 'pagina_no_encontrada',
    nombre: 'Página no encontrada',
    descripcion: 'Registra una alerta cada vez que alguien visita una dirección de la aplicación que no existe.',
  },
  {
    // Feature #585 (compliance/09).
    codigo: 'invitacion_no_aceptada',
    nombre: 'Invitación no aceptada',
    descripcion: 'Al abrir la bandeja, avisa de cada persona que tiene cuenta desde hace 30 días o más y nunca ha entrado, para decidir si reenviar la invitación, darla de baja o suprimir sus datos.',
  },
  {
    // Techdebt #654 (lib/auth/limiteIntentos.ts).
    codigo: 'intentos_acceso_repetidos',
    nombre: 'Intentos de acceso repetidos',
    descripcion: 'Avisa cuando la cuenta de una persona se bloquea 3 veces en 24 horas por contraseñas incorrectas, señal de que alguien puede estar intentando adivinarla.',
  },
  {
    // Feature #769 (lib/competiciones/actaIrregular.ts).
    codigo: 'acta_irregular',
    nombre: 'Acta irregular',
    descripcion: 'Al sincronizar una competición, avisa de cada partido que la federación da por terminado sin que ningún equipo haya ganado 3 sets, para reclamar el acta y volver a cargar el resultado.',
  },
  {
    // Feature #601 (lib/competiciones/actualizarPartidosJugados.ts).
    codigo: 'partido_sin_resultado',
    nombre: 'Partido sin resultado',
    descripcion: 'Avisa de cada partido sincronizado que, 3 horas después de empezar y tras 3 intentos de actualización automática, sigue sin resultado, para pedirlo a mano.',
  },
] as const

export type CodigoAlerta = (typeof CATALOGO_ALERTAS)[number]['codigo']

export type ConfiguracionAlerta = { codigo: CodigoAlerta; activa: boolean }

export function esCodigoAlerta(valor: string): valor is CodigoAlerta {
  return CATALOGO_ALERTAS.some((a) => a.codigo === valor)
}

/**
 * Estado de cada alerta del catálogo, en el orden del catálogo. Una alerta
 * sin fila en BD cuenta como activa — así un entorno sin la fila sembrada
 * conserva el comportamiento anterior a la #570 (siempre activa).
 */
export async function obtenerConfiguracionAlertas(client: PoolClient): Promise<ConfiguracionAlerta[]> {
  const { rows } = await client.query<{ codigo: string; activa: boolean }>(
    'select codigo, activa from configuracion_alertas where club_id = club_unico_id()'
  )
  const activaPorCodigo = new Map(rows.map((r) => [r.codigo, r.activa]))
  return CATALOGO_ALERTAS.map((a) => ({ codigo: a.codigo, activa: activaPorCodigo.get(a.codigo) ?? true }))
}

export async function alertaActiva(client: PoolClient, codigo: CodigoAlerta): Promise<boolean> {
  const { rows } = await client.query<{ activa: boolean }>(
    'select activa from configuracion_alertas where club_id = club_unico_id() and codigo = $1',
    [codigo]
  )
  return rows[0]?.activa ?? true
}
