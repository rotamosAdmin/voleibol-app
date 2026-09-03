-- ============================================================
-- Issue #71 (bloque 2 y parte no cerrada del bloque 1): los cuadrantes
-- (admin y entrenador) mostraban siempre el entrenador PRINCIPAL DEL
-- EQUIPO bajo la etiqueta fija "Entrenador principal", nunca el
-- entrenador real de ese horario/sesión en concreto
-- ============================================================
-- Repasando el issue completo se detectó que la corrección anterior de
-- "Entrenador principal: Sin asignar" (RLS bloqueando el join a perfiles,
-- resuelto con nombres_perfiles()) solo arreglaba el síntoma visible en la
-- reproducción concreta del reporte — donde el nuevo entrenador coincidía
-- con el entrenador principal del equipo. Pero ni app/admin/cuadrante ni
-- app/entrenador/cuadrante llegaban a leer nunca
-- horarios_recurrentes.entrenador_habitual_id (para ocurrencias futuras
-- sin sesión) ni sesiones.entrenador_real_id (para ocurrencias ya
-- materializadas, incluidas las puntuales) — ambos mostraban siempre
-- equipos.entrenador_principal_id bajo una etiqueta fija "Entrenador
-- principal", sin contemplar los casos "Segundo entrenador" ni
-- "Entrenador temporal" que sí exige el criterio de aceptación del issue
-- ("Debe mostrarse con el rol que le corresponda...").
--
-- Cambio en el frontend (sin tocar tablas ni RLS): app/admin/cuadrante y
-- app/entrenador/cuadrante ahora calculan, por cada entrada, el
-- entrenador real (entrenador_real_id de la sesión materializada, o
-- entrenador_habitual_id del horario si todavía no hay sesión) y su rol
-- respecto al equipo (lib/rolEntrenador.ts, mismo criterio de tres roles
-- que ya usa app/entrenador/page.tsx).
--
-- Cambio en base de datos (este script): cuadrante_entrenamientos_puntuales()
-- no exponía entrenador_real_id de la sesión puntual — imprescindible para
-- poder calcular su rol igual que el resto de entradas. Se añade esa
-- columna a la salida. Como cambia el conjunto de columnas devuelto,
-- Postgres exige borrar la función antes de recrearla con la nueva forma
-- (no basta con CREATE OR REPLACE).
--
-- Seguro de re-ejecutar. Envuelto en una transacción.
-- ============================================================

begin;

drop function if exists "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date);

create or replace function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) returns table(
  "id" uuid,
  "fecha_hora" timestamp with time zone,
  "estado" text,
  "motivo_cancelacion" text,
  "equipo_nombre" text,
  "equipo_tipo_liga" text,
  "equipo_categoria" text,
  "equipo_entrenador_principal_id" uuid,
  "equipo_entrenador_secundario_id" uuid,
  "entrenador_principal_nombre" text,
  "entrenador_real_id" uuid,
  "pabellon_id" uuid,
  "pabellon_nombre" text,
  "cancha_id" uuid,
  "cancha_nombre" text
)
    language "sql" stable security definer
    set "search_path" to 'public'
    as $$
  select
    s.id,
    s.fecha_hora,
    s.estado,
    s.motivo_cancelacion,
    eq.nombre,
    eq.tipo_liga,
    eq.categoria,
    eq.entrenador_principal_id,
    eq.entrenador_secundario_id,
    ep.nombre,
    s.entrenador_real_id,
    p.id,
    p.nombre,
    c.id,
    c.nombre
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  join canchas c on c.id = s.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join perfiles ep on ep.id = eq.entrenador_principal_id
  where s.horario_recurrente_id is null
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
$$;

alter function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) owner to "postgres";

grant all on function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) to "anon";
grant all on function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) to "authenticated";
grant all on function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) to "service_role";

commit;
