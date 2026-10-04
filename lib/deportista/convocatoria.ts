/**
 * Situación de una deportista frente a la convocatoria de un partido
 * (feature #546). `null` = no aplica: el partido no tiene convocatoria
 * (todas convocadas por defecto, sin etiqueta), o quien mira no es
 * deportista con alta activa en el equipo (entrenador, admin…).
 */
export type EstadoConvocatoria = 'en_convocatoria' | 'fuera_convocatoria'

/**
 * Expresión SQL que calcula `EstadoConvocatoria` para una persona —
 * compartida por todas las consultas que construyen un
 * `ProximoPartidoDeportista`. Requiere los alias `p` (`partidos`) y `e`
 * (`eventos`); `persona` es otra expresión SQL con el `personas.id` de quien
 * mira (normalmente `coalesce($n::uuid, (select persona_id from usuarios …))`).
 */
export function sqlEstadoConvocatoria(persona: string): string {
  return `case
    when p.convocatoria_generada_en is null then null
    when not exists (select 1 from equipo_deportistas edc
                      where edc.equipo_id = e.equipo_id and edc.persona_id = ${persona} and edc.fecha_baja is null) then null
    when exists (select 1 from convocatorias_partido cp
                  where cp.partido_id = p.id and cp.deportista_id = ${persona}) then 'en_convocatoria'
    else 'fuera_convocatoria'
  end`
}
