-- ============================================================
-- Feature #4 (ampliación): deshacer cancelaciones desde el propio cuadrante
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama feature/4-cancelar-entrenos), posterior a haber
-- ejecutado ya cancelacion_entrenamientos.sql y
-- deshacer_cancelacion_motivo.sql.
--
-- Motivo del cambio: la historia de usuario original pedía que una
-- ocurrencia cancelada dejara de verse del todo en el cuadrante del
-- entrenador. En la práctica, eso hacía imposible deshacer una cancelación
-- por error de una ocurrencia FUTURA hasta que llegaba el propio día del
-- entrenamiento — momento en el que ya podía ser tarde (otro entrenador
-- había podido ocupar el hueco). Se corrige: las ocurrencias canceladas ya
-- NO se ocultan del cuadrante del entrenador; se muestran con la etiqueta
-- "Cancelado" (igual que ya hacía el cuadrante del admin) y con un botón
-- "Deshacer" mientras el hueco siga libre. Queda anotado en docs/TODO.md
-- como mejora futura que solo la vea quien canceló, no todo el mundo.
--
-- Qué hace:
--   - deshacer_cancelacion_ocurrencia(p_horario_id, p_fecha, p_motivo):
--     antes no comprobaba si alguien había ocupado ya el hueco (al no
--     usarse todavía desde ningún botón, no hacía falta). Ahora, antes de
--     borrar el override, reutiliza comprobar_conflicto_horario() con la
--     fecha/hora que tendría la ocurrencia si se reactivara: si hay
--     cualquier solapamiento (p. ej. un puntual creado en ese hueco),
--     rechaza la operación con el mismo mensaje que
--     deshacer_cancelacion_entrenamiento().
--   - cuadrante_entrenamientos_puntuales(desde, hasta): deja de excluir las
--     sesiones puntuales canceladas (antes solo devolvía `estado <>
--     'cancelada'`) y añade `motivo_cancelacion` a la salida — necesario
--     para que el cuadrante del entrenador también pueda mostrar y
--     deshacer un puntual futuro cancelado, no solo un planificado.
--
-- Seguro de re-ejecutar: DROP FUNCTION explícito antes de recrear la que
-- cambia sus columnas de salida. Envuelto en una transacción — si
-- cualquier sentencia falla, no se aplica nada.
-- ============================================================

begin;

drop function if exists "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text);

create or replace function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) returns "void"
    language "plpgsql" security definer
    set "search_path" to 'public'
    as $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_hora_inicio time;
  v_duracion integer;
  v_puede_cancelar boolean;
  v_borradas integer;
  v_fecha_hora timestamptz;
  v_hay_conflicto boolean;
begin
  select equipo_id, cancha_id, hora_inicio, duracion_minutos
    into v_equipo_id, v_cancha_id, v_hora_inicio, v_duracion
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco:
  -- reutiliza comprobar_conflicto_horario() con la fecha/hora que tendría
  -- esta ocurrencia si se reactivara. Como el override de esta misma
  -- ocurrencia todavía existe en este punto, comprobar_conflicto_horario()
  -- ya lo excluye de sus propios resultados (ver
  -- cancelacion_entrenamientos.sql) — no puede aparecer como conflicto
  -- contra sí misma.
  v_fecha_hora := (p_fecha + v_hora_inicio) at time zone 'Europe/Madrid';

  select exists (
    select 1 from comprobar_conflicto_horario(v_cancha_id, v_fecha_hora, coalesce(v_duracion, 90))
  ) into v_hay_conflicto;

  if v_hay_conflicto then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  delete from horarios_ocurrencias_canceladas
   where horario_recurrente_id = p_horario_id
     and fecha = p_fecha;
  get diagnostics v_borradas = row_count;

  if v_borradas = 0 then
    raise exception 'Esta fecha no estaba cancelada';
  end if;

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, auth.uid());
end;
$$;

alter function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) owner to "postgres";

grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "anon";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "authenticated";
grant all on function "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" uuid, "p_fecha" date, "p_motivo" text) to "service_role";

drop function if exists "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date);

create or replace function "public"."cuadrante_entrenamientos_puntuales"("p_desde" date, "p_hasta" date) returns table(
    "id" uuid, "fecha_hora" timestamp with time zone, "estado" text, "motivo_cancelacion" text,
    "equipo_nombre" text, "equipo_tipo_liga" text, "equipo_categoria" text,
    "equipo_entrenador_principal_id" uuid, "equipo_entrenador_secundario_id" uuid,
    "entrenador_principal_nombre" text,
    "pabellon_id" uuid, "pabellon_nombre" text, "cancha_id" uuid, "cancha_nombre" text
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
