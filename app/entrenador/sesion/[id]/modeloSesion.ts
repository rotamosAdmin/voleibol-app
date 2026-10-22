export type Entrenador = { id: string; nombre: string }

export type Sesion = {
  id: string
  fecha_hora: string
  duracion_minutos: number | null
  balones_recibidos: number | null
  balones_perdidos: number
  estado: string
  tipo_balon: string
  motivo_cancelacion: string | null
  entrenador_asignado_id: string | null
  entrenador_real_id: string | null
  horario_planificado_id: string | null
  nota_horario_real: string | null
  conflicto_aviso: string | null
  comentario_cierre_automatico: string | null
  equipos: { nombre: string; tipo_liga: string | null } | null
  canchas: { nombre: string; pabellones: { nombre: string; direccion?: string | null } | null } | null
  entrenador_real: { nombre: string } | null
  entrenador_asignado: { nombre: string } | null
}

/** Lo que el servidor necesita de la sesión para avisar de una cancelación o de su reversión. */
export function datosSesionParaAviso(sesion: Sesion) {
  return {
    equipoNombre: sesion.equipos?.nombre ?? '—',
    pabellonNombre: sesion.canchas?.pabellones?.nombre ?? null,
    canchaNombre: sesion.canchas?.nombre ?? null,
    fechaHora: sesion.fecha_hora,
    duracionMinutos: sesion.duracion_minutos ?? null,
  }
}
