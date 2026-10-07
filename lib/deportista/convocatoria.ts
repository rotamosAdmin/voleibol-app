/**
 * Situación de una deportista frente a la convocatoria de un partido
 * (feature #546). `null` = no aplica: el partido no tiene convocatoria
 * (todas convocadas por defecto, sin etiqueta), o quien mira no es
 * deportista con alta activa en el equipo (entrenador, admin…) ni está
 * convocada puntualmente desde otro equipo (feature #630).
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
    when ${sqlConvocadaEnPartido(persona)} then 'en_convocatoria'
    when not exists (select 1 from equipo_deportistas edc
                      where edc.equipo_id = e.equipo_id and edc.persona_id = ${persona} and edc.fecha_baja is null) then null
    else 'fuera_convocatoria'
  end`
}

/**
 * Condición SQL "la persona está en la convocatoria de este partido" —
 * requiere el alias `p` (`partidos`). Feature #630: las vistas de
 * Deportista/Familia la suman (`or`) al filtro por sus equipos, para que el
 * partido de otro equipo al que la han convocado puntualmente aparezca como
 * uno más del suyo. Solo hay filas en `convocatorias_partido` si la
 * convocatoria está generada, y al desconvocarla desaparece sola.
 */
export function sqlConvocadaEnPartido(persona: string): string {
  return `exists (select 1 from convocatorias_partido cpp
                   where cpp.partido_id = p.id and cpp.deportista_id = ${persona})`
}
