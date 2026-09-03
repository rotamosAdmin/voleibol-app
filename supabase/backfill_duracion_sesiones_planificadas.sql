-- ============================================================
-- Bug: asegurarSesionesDeHoy() nunca copiaba duracion_minutos del horario
-- planificado a la sesión generada — causaba falsos conflictos
-- ============================================================
-- Reportado indirectamente por el usuario al revisar el diagnóstico de
-- coherencia: INFA ADS A (martes 17:00–18:15, 75 min) y CADETE ADS A
-- (martes 18:15–19:15) se marcaban como solapadas cuando en realidad son
-- consecutivas, sin hueco de solape.
--
-- Causa: `lib/generarSesiones.ts` (`asegurarSesionesDeHoy()`) nunca
-- seleccionaba ni copiaba `duracion_minutos` del horario planificado al
-- crear la fila de `sesiones` — la columna se quedaba en NULL. Toda
-- comprobación de conflicto de la app usa `coalesce(duracion_minutos, 90)`
-- como red de seguridad (comprobar_conflicto_horario(),
-- sesion_sigue_en_conflicto(), el trigger
-- comprobar_conflicto_al_generar_sesion()), así que una sesión planificada
-- de, por ejemplo, 75 minutos se trataba como si durara 90 en CUALQUIER
-- comprobación de solapamiento — suficiente para invadir el siguiente
-- hueco aunque en la agenda real no hubiera ningún solape. Ya corregido en
-- el código (`lib/generarSesiones.ts` copia ahora `horario.duracion_minutos`
-- en ambas ramas del insert), pero las sesiones YA materializadas antes de
-- este fix se quedaron con la columna en NULL.
--
-- Qué hace: rellena `duracion_minutos` en toda sesión planificada
-- (horario_recurrente_id no nulo) que todavía lo tenga NULL, con el
-- `duracion_minutos` ACTUAL de su horario. Limitación conocida: si el
-- horario cambió de duración después de que esa sesión se generara, esto
-- usa el valor de hoy, no el histórico real (nunca se guardó) — es la
-- mejor aproximación posible, y de todas formas mucho más correcta que el
-- 90 con el que se estaba comprobando hasta ahora.
--
-- Seguro de re-ejecutar (solo toca filas con duracion_minutos IS NULL).
-- ============================================================

begin;

do $$
declare
  v_n integer;
begin
  update sesiones s
     set duracion_minutos = h.duracion_minutos
    from horarios_recurrentes h
   where h.id = s.horario_recurrente_id
     and s.duracion_minutos is null;
  get diagnostics v_n = row_count;
  raise notice 'Sesiones planificadas con duracion_minutos rellenado: %', v_n;
end $$;

commit;
