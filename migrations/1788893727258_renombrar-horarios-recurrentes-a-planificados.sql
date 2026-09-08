-- Up Migration
--
-- Techdebt #31: unifica la terminología interna del modelo de datos con la
-- que ya usa la interfaz desde la feature #18 ("recurrente" -> "planificado").
-- Solo renombra objetos y actualiza el texto SQL embebido en los cuerpos de
-- función que referenciaban los nombres antiguos — sin cambios de
-- comportamiento funcional.

-- 1. Tabla
ALTER TABLE "public"."horarios_recurrentes" RENAME TO "horarios_planificados";

-- 2. Columnas
ALTER TABLE "public"."sesiones" RENAME COLUMN "horario_recurrente_id" TO "horario_planificado_id";
ALTER TABLE "public"."historial_cancelaciones" RENAME COLUMN "horario_recurrente_id" TO "horario_planificado_id";
ALTER TABLE "public"."horarios_ocurrencias_canceladas" RENAME COLUMN "horario_recurrente_id" TO "horario_planificado_id";

-- 3. Restricciones con el nombre antiguo incrustado (no siguen
--    automáticamente al ALTER TABLE/COLUMN RENAME, a diferencia de RLS y
--    triggers, que sí siguen al objeto).
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_recurrentes_pkey" TO "horarios_planificados_pkey";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_recurrentes_dia_semana_check" TO "horarios_planificados_dia_semana_check";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_recurrentes_cancha_id_fkey" TO "horarios_planificados_cancha_id_fkey";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_recurrentes_entrenador_habitual_id_fkey" TO "horarios_planificados_entrenador_habitual_id_fkey";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_recurrentes_equipo_id_fkey" TO "horarios_planificados_equipo_id_fkey";
ALTER TABLE "public"."historial_cancelaciones" RENAME CONSTRAINT "historial_cancelaciones_horario_recurrente_id_fkey" TO "historial_cancelaciones_horario_planificado_id_fkey";
ALTER TABLE "public"."horarios_ocurrencias_canceladas" RENAME CONSTRAINT "horarios_ocurrencias_canceladas_horario_recurrente_id_fkey" TO "horarios_ocurrencias_canceladas_horario_planificado_id_fkey";
ALTER TABLE "public"."sesiones" RENAME CONSTRAINT "sesiones_horario_recurrente_id_fkey" TO "sesiones_horario_planificado_id_fkey";

-- 4. Trigger (por consistencia; no es estrictamente necesario para el
--    objetivo, pero evita dejar "recurrente" en el único trigger que
--    depende de esta columna).
ALTER TRIGGER "al_generar_sesion_recurrente_comprobar_conflicto" ON "public"."sesiones" RENAME TO "al_generar_sesion_planificada_comprobar_conflicto";

-- 5. Función que se renombra (conserva sus GRANT al hacer RENAME)
ALTER FUNCTION "public"."borrar_horario_recurrente"("p_horario_id" "uuid") RENAME TO "borrar_horario_planificado";

-- 6. Funciones cuyo cuerpo referencia el nombre antiguo: Postgres no
--    reescribe el texto SQL dentro de los cuerpos de función al hacer un
--    rename de tabla/columna, hay que recrearlas.

CREATE OR REPLACE FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_pabellon_id uuid;
  v_horario_planificado_id uuid;
  v_equipo_nombre text;
  v_cancha_nombre text;
  v_pabellon_nombre text;
  v_contexto_origen text;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar entrenamientos puntuales';
  end if;

  select s.cancha_id, s.horario_planificado_id, eq.nombre, c.nombre, p.nombre, p.id
    into v_cancha_id, v_horario_planificado_id, v_equipo_nombre, v_cancha_nombre, v_pabellon_nombre, v_pabellon_id
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    join canchas c on c.id = s.cancha_id
    join pabellones p on p.id = c.pabellon_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_horario_planificado_id is not null then
    raise exception 'Esta función solo borra entrenamientos puntuales, no sesiones generadas por un horario planificado';
  end if;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático (no manual desde /admin/incidencias): lo lee el trigger
  -- registrar_resolucion_incidencia() para decidir si atribuye
  -- resuelta_por a app_current_user_id() o lo deja en null.
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Mismo formato de contexto que usan admin/incidencias y los emails
  -- (equipo · pabellón cancha (entrenamiento)), capturado ANTES de borrar
  -- la sesión — es la única forma de conservar el equipo, que solo se
  -- puede derivar hoy vía join desde sesiones.equipo_id.
  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

  -- Si esta sesión tenía su propia incidencia de conflicto abierta, hay que
  -- resolverla ANTES de borrar la sesión: el ON DELETE CASCADE de
  -- incidencias.sesion_id la borraría físicamente en cuanto se borre la
  -- sesión (sin pasar nunca por 'resuelta' ni quedar disponible para el
  -- email de "conflicto resuelto"). Se desvincula de la sesión y se
  -- reasocia a la cancha/pabellón (como una incidencia general) para que
  -- sobreviva al borrado; la descripción guarda el mismo contexto que tenía
  -- la incidencia mientras estaba abierta (equipo/pabellón/cancha), ya que
  -- una vez borrada la sesión no hay forma de recuperarlo por join.
  return query
  update incidencias
     set estado = 'resuelta',
         sesion_id = null,
         cancha_id = v_cancha_id,
         pabellon_id = v_pabellon_id,
         descripcion = 'Conflicto de horario resuelto: se ha eliminado el entrenamiento puntual que lo causaba — ' || v_contexto_origen || '.'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  -- El resto de incidencias de esta sesión (no relacionadas con conflicto),
  -- su historial de balones y su historial de reasignaciones sí se borran
  -- en cascada (FK ON DELETE CASCADE) junto con la sesión.
  delete from sesiones where id = p_sesion_id;

  -- Igual que en cancelar_entrenamiento() y borrar_horario_planificado(): si
  -- otra sesión de la misma cancha tenía un aviso de conflicto precisamente
  -- contra esta, ahora puede resolverse.
  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar horarios planificados';
  end if;

  select cancha_id into v_cancha_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  delete from horarios_planificados where id = p_horario_id;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Las sesiones ya generadas de este horario no se borran (la FK las deja
  -- con horario_planificado_id = null, ON DELETE SET NULL), pero cualquier
  -- OTRA sesión de la misma cancha que tuviera un aviso de conflicto puede
  -- haberlo tenido precisamente contra este horario (si nunca llegó a
  -- materializarse una sesión suya ese día, el aviso vivía solo en la otra
  -- sesión). Se revisan todas y se resuelve la que ya no tenga con qué
  -- solaparse.
  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_puede_cancelar boolean;
  v_otra record;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_planificado_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  -- Puede cancelar quien lleva la sesión ahora mismo, a quien estaba
  -- asignada por horario, o el entrenador principal/secundario del equipo
  -- (aunque ahora mismo no sea quien la lleva) — ver issue #4.
  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para cancelar esta sesión';
  end if;

  if v_estado_actual = 'finalizada' then
    raise exception 'No se puede cancelar un entrenamiento ya finalizado';
  end if;

  if v_estado_actual = 'cancelada' then
    return;
  end if;

  update sesiones
     set estado = 'cancelada',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Una sesión cancelada no puede seguir "colisionando" con nada: resuelve
  -- sus propias incidencias de conflicto abiertas (si las tenía, p. ej. si
  -- era ella la que se creó solapada con otra).
  return query
  update incidencias
     set estado = 'resuelta'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  -- Revisa el resto de sesiones activas de la misma cancha que tenían un
  -- aviso de conflicto: si la que acabamos de cancelar era la única causa,
  -- sesion_sigue_en_conflicto() ya no encontrará nada (ni otra sesión
  -- activa, ni un horario planificado vigente sin materializar) y se
  -- resuelve.
  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.id <> p_sesion_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_ya_existe boolean;
begin
  select equipo_id, cancha_id, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_entrenador_habitual_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  -- Además de admin y principal/secundario del equipo, puede cancelar quien
  -- lleve esta ocurrencia por asignación aunque sea un tercero
  -- ("Entrenador temporal", lib/rolEntrenador.ts) — bug #80: ya podía
  -- cancelar la misma sesión una vez materializada
  -- (cancelar_entrenamiento() ya incluye entrenador_real_id/
  -- entrenador_asignado_id), pero no una ocurrencia futura sin sesión aún.
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  -- Si ya se materializó una sesión de este horario para esta fecha (p. ej.
  -- es hoy y el entrenador ya entró a /entrenador), no se cancela por aquí
  -- — esta función es solo para ocurrencias futuras sin sesión generada.
  select exists (
    select 1 from sesiones
    where horario_planificado_id = p_horario_id
      and (fecha_hora at time zone 'Europe/Madrid')::date = p_fecha
  ) into v_ya_existe;

  if v_ya_existe then
    raise exception 'Ya existe una sesión generada para esta fecha; cancélala desde su propia pantalla';
  end if;

  insert into horarios_ocurrencias_canceladas (horario_planificado_id, fecha, motivo, cancelado_por)
  values (p_horario_id, p_fecha, p_motivo, app_current_user_id())
  on conflict (horario_planificado_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_planificado_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  -- Una sesión que nace ya cancelada (ocurrencia de hoy que tenía un
  -- override en horarios_ocurrencias_canceladas) no puede "colisionar" con
  -- nada: no tiene sentido avisar de un conflicto contra un entrenamiento
  -- que no va a darse.
  if new.estado = 'cancelada' then
    return new;
  end if;

  -- Se dispara solo al generarse una sesión planificada (ver WHEN del
  -- trigger). Cubre el caso inverso al de crear_entrenamiento_puntual():
  -- un entrenamiento puntual creado ANTES de que este horario planificado
  -- se materializara (se generan de forma perezosa, al entrar el
  -- entrenador habitual a su cuadrante), que en su momento no pudo
  -- detectar el conflicto porque esta sesión todavía no existía.
  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = new.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and s.fecha_hora < new.fecha_hora + make_interval(mins => coalesce(new.duracion_minutos, 90))
      and new.fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.id;
  end loop;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento planificado se ha detectado que coincide con otro ya planificado en la misma cancha.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90) RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with parametros as (
    select (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local
  ),
  -- Ocurrencias candidatas de ayer, hoy y mañana (relativas a fecha_local):
  -- un horario planificado que cruza la medianoche puede solaparse con la
  -- franja comprobada aunque su día de la semana no coincida con el de
  -- p_fecha_hora (bug #10).
  dias_candidatos as (
    select (par.fecha_local + d.desplazamiento)::date as fecha_ocurrencia,
           extract(dow from par.fecha_local + d.desplazamiento)::int as dia_semana_ocurrencia
    from parametros par
    cross join (values (-1), (0), (1)) as d(desplazamiento)
  )
  select s.id, eq.nombre, to_char(s.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  where s.cancha_id = p_cancha_id
    and s.estado <> 'cancelada'
    and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))

  union all

  -- Horarios planificados vigentes cuya ocurrencia (de ayer, hoy o mañana)
  -- todavía no tiene una sesión generada para esa fecha (se generan de
  -- forma perezosa) — sin esto, ese hueco es invisible para el chequeo de
  -- arriba, que solo mira "sesiones" ya materializadas.
  select
    null::uuid,
    eq.nombre,
    left(h.hora_inicio::text, 5)
  from horarios_planificados h
  join equipos eq on eq.id = h.equipo_id
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where h.cancha_id = p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      where s2.horario_planificado_id = h.id
        and s2.estado <> 'cancelada'
        and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_planificado_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    );
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  if not exists (select 1 from horarios_planificados where id = p_horario_id) then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Se llama ANTES de guardar el cambio de entrenador habitual (issue #79):
  -- por eso el candidato a nuevo entrenador se pasa como parámetro
  -- (p_nuevo_entrenador_habitual_id) en vez de leerse de
  -- horarios_planificados, que en este momento todavía tiene el valor
  -- antiguo — así el cliente puede ofrecer una opción real de "cancelar,
  -- no guardar nada" sin haber tocado ya la planificación.
  --
  -- Devuelve una fila solo si la sesión de HOY de este horario ('pendiente'
  -- o 'en_curso', mientras su fecha_hora no se haya alcanzado todavía —
  -- antes solo miraba 'pendiente', así que una sesión ya abierta por el
  -- entrenador antes de su hora real quedaba invisible para este chequeo)
  -- ya fue reasignada manualmente (entrenador_real_id distinto de
  -- entrenador_asignado_id) a alguien que además es distinto del candidato
  -- a nuevo entrenador habitual — si coincide con él (caso A), no hace
  -- falta preguntar nada. El cliente usa el resultado de esta función para
  -- decidir si hace falta preguntar al admin (caso B) antes de guardar el
  -- horario y llamar a sincronizar_entrenador_sesion_planificada_hoy().
  return query
  select s.id, p.nombre
  from sesiones s
  join perfiles p on p.id = s.entrenador_real_id
  where s.horario_planificado_id = p_horario_id
    and s.estado in ('pendiente', 'en_curso')
    and now() < s.fecha_hora
    and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from p_nuevo_entrenador_habitual_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
begin
  insert into sesiones (
    horario_planificado_id, equipo_id, cancha_id,
    entrenador_asignado_id, entrenador_real_id,
    fecha_hora, duracion_minutos, tipo_balon, balones_recibidos, estado
  ) values (
    null, p_equipo_id, p_cancha_id,
    app_current_user_id(), app_current_user_id(),
    p_fecha_hora, p_duracion_minutos, p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Conflicto con sesiones ya existentes (planificadas ya generadas, u otras puntuales)
  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
     where id = v_conflicto.id;
  end loop;

  -- Conflicto con horarios planificados vigentes cuya sesión de este día
  -- todavía no se ha generado. Se comprueban las ocurrencias de ayer, hoy y
  -- mañana (relativas a la fecha local): un horario que cruza la
  -- medianoche puede solaparse aunque su día de la semana no coincida con
  -- el de p_fecha_hora (bug #10).
  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;

  if exists (
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.cancha_id = p_cancha_id
      and h.vigente_desde <= dc.fecha_ocurrencia
      and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
      and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora
            < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s2
        where s2.horario_planificado_id = h.id
          and s2.estado <> 'cancelada'
          and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
      and not exists (
        select 1 from horarios_ocurrencias_canceladas hoc
        where hoc.horario_planificado_id = h.id
          and hoc.fecha = dc.fecha_ocurrencia
      )
  ) then
    v_hay_conflicto := true;
  end if;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nueva_sesion_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario y cancha con otro ya planificado.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_planificado_id uuid;
  v_puede_cancelar boolean;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_planificado_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_planificado_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco: se
  -- reutiliza el mismo chequeo de solapamiento que usa cancelar_entrenamiento()
  -- para resolver conflictos huérfanos — ver issue #4.
  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_planificado_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_planificado_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_hora_inicio time;
  v_duracion integer;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_borradas integer;
  v_fecha_hora timestamptz;
  v_hay_conflicto boolean;
begin
  select equipo_id, cancha_id, hora_inicio, duracion_minutos, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_hora_inicio, v_duracion, v_entrenador_habitual_id
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  -- Mismo criterio ampliado que cancelar_ocurrencia_horario() (bug #80).
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco:
  -- reutiliza comprobar_conflicto_horario() con la fecha/hora que tendría
  -- esta ocurrencia si se reactivara. Como el override de esta misma
  -- ocurrencia todavía existe en este punto, comprobar_conflicto_horario()
  -- ya lo excluye de sus propios resultados — no puede aparecer como
  -- conflicto contra sí misma.
  v_fecha_hora := (p_fecha + v_hora_inicio) at time zone 'Europe/Madrid';

  select exists (
    select 1 from comprobar_conflicto_horario(v_cancha_id, v_fecha_hora, coalesce(v_duracion, 90))
  ) into v_hay_conflicto;

  if v_hay_conflicto then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  delete from horarios_ocurrencias_canceladas
   where horario_planificado_id = p_horario_id
     and fecha = p_fecha;
  get diagnostics v_borradas = row_count;

  if v_borradas = 0 then
    raise exception 'Esta fecha no estaba cancelada';
  end if;

  insert into historial_cancelaciones (horario_planificado_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text" DEFAULT NULL::"text") RETURNS TABLE("entrenador_id" "uuid", "nombre" "text", "sesiones_esperadas" bigint, "sesiones_registradas" bigint, "balones_perdidos" bigint, "reasignaciones" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar estas estadísticas';
  end if;

  return query
  with fechas as (
    select generate_series(p_desde, p_hasta, interval '1 day')::date as fecha
  ),
  esperadas as (
    select h.entrenador_habitual_id as entrenador_id, count(distinct f.fecha) as total
    from horarios_planificados h
    join equipos eq on eq.id = h.equipo_id
    join fechas f on extract(dow from f.fecha)::int = h.dia_semana
    where f.fecha >= h.vigente_desde
      and (h.vigente_hasta is null or f.fecha <= h.vigente_hasta)
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
    group by h.entrenador_habitual_id
  ),
  sesiones_filtradas as (
    select s.*
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    where s.fecha_hora::date between p_desde and p_hasta
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
  ),
  registradas as (
    select entrenador_asignado_id as entrenador_id, count(distinct sesiones_filtradas.fecha_hora::date) as total
    from sesiones_filtradas
    group by entrenador_asignado_id
  ),
  perdidos as (
    select entrenador_real_id as entrenador_id, sum(sesiones_filtradas.balones_perdidos) as total
    from sesiones_filtradas
    group by entrenador_real_id
  ),
  reasigna as (
    select entrenador_asignado_id as entrenador_id, count(*) as total
    from sesiones_filtradas
    where entrenador_real_id is distinct from entrenador_asignado_id
    group by entrenador_asignado_id
  )
  select
    p.id,
    p.nombre,
    coalesce(esperadas.total, 0),
    coalesce(registradas.total, 0),
    coalesce(perdidos.total, 0),
    coalesce(reasigna.total, 0)
  from perfiles p
  left join esperadas on esperadas.entrenador_id = p.id
  left join registradas on registradas.entrenador_id = p.id
  left join perdidos on perdidos.entrenador_id = p.id
  left join reasigna on reasigna.entrenador_id = p.id
  where p.rol = 'entrenador'
  order by p.nombre;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_sesion record;
  v_fecha_local date;
begin
  select cancha_id, fecha_hora, duracion_minutos, horario_planificado_id
    into v_sesion
    from sesiones
   where id = p_sesion_id;

  if not found then
    return false;
  end if;

  v_fecha_local := (v_sesion.fecha_hora at time zone 'Europe/Madrid')::date;

  return exists (
    select 1
    from sesiones s2
    where s2.cancha_id = v_sesion.cancha_id
      and s2.id <> p_sesion_id
      and s2.estado <> 'cancelada'
      and s2.fecha_hora < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora < s2.fecha_hora + make_interval(mins => coalesce(s2.duracion_minutos, 90))
  ) or exists (
    -- Se comprueban las ocurrencias de ayer, hoy y mañana (relativas a la
    -- fecha local de la sesión): un horario que cruza la medianoche puede
    -- solaparse aunque su día de la semana no coincida con el de la sesión
    -- comprobada (bug #10).
    select 1
    from horarios_planificados h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.cancha_id = v_sesion.cancha_id
      and (v_sesion.horario_planificado_id is null or h.id <> v_sesion.horario_planificado_id)
      and h.vigente_desde <= dc.fecha_ocurrencia
      and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
      and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora
            < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s3
        where s3.horario_planificado_id = h.id
          and s3.estado <> 'cancelada'
          and (s3.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean DEFAULT false) RETURNS TABLE("sesion_id" "uuid", "entrenador_anterior_id" "uuid", "entrenador_nuevo_nombre" "text", "equipo_nombre" "text", "pabellon_nombre" "text", "cancha_nombre" "text", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_habitual uuid;
  v_sesion record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede sincronizar el entrenador de una sesión planificada';
  end if;

  select entrenador_habitual_id into v_entrenador_habitual
    from horarios_planificados
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Localiza la sesión de HOY de este horario mientras no haya arrancado
  -- todavía: 'pendiente' o 'en_curso' (issue #79 amplía desde solo
  -- 'pendiente' — un entrenador puede haber abierto la pantalla de sesión
  -- antes de la hora real), y solo si su fecha_hora de inicio aún no se ha
  -- alcanzado. Una sesión ya iniciada (independientemente de su estado) o
  -- cancelada se deja tal cual — no es un descuido, es el criterio de
  -- aceptación de la issue.
  select s.id, s.entrenador_asignado_id, s.entrenador_real_id,
         s.equipo_id, s.cancha_id, s.fecha_hora
    into v_sesion
    from sesiones s
   where s.horario_planificado_id = p_horario_id
     and s.estado in ('pendiente', 'en_curso')
     and now() < s.fecha_hora
     and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date;

  if not found then
    return;
  end if;

  -- Caso A (el nuevo entrenador habitual ya lleva la sesión de hoy) y el
  -- caso sin reasignación previa se sincronizan siempre, sin preguntar. El
  -- caso B (reasignada a un tercero distinto del nuevo habitual) solo se
  -- sincroniza si el admin ha confirmado explícitamente
  -- (p_deshacer_reasignacion = true) — ver
  -- comprobar_reasignacion_sesion_planificada_hoy(), que se llama antes
  -- desde el cliente para saber si hace falta preguntar. Ningún caso
  -- registra nada en historial_reasignaciones: es una decisión
  -- administrativa sobre la planificación, no una reasignación voluntaria
  -- del entrenador.
  if v_sesion.entrenador_real_id = v_entrenador_habitual
     or v_sesion.entrenador_real_id is not distinct from v_sesion.entrenador_asignado_id
     or p_deshacer_reasignacion
  then
    update sesiones
       set entrenador_asignado_id = v_entrenador_habitual,
           entrenador_real_id = v_entrenador_habitual
     where id = v_sesion.id;
  end if;

  -- Solo se notifica al entrenador saliente cuando de verdad se sustituye
  -- una reasignación manual previa a un tercero distinto (caso B, "cambiar
  -- también esta sesión") — nunca en el caso A ni cuando no había
  -- reasignación previa, ni cuando el admin elige "solo para las
  -- siguientes" (p_deshacer_reasignacion = false).
  if v_sesion.entrenador_real_id is distinct from v_sesion.entrenador_asignado_id
     and v_sesion.entrenador_real_id is distinct from v_entrenador_habitual
     and p_deshacer_reasignacion
  then
    return query
    select
      v_sesion.id,
      v_sesion.entrenador_real_id,
      p.nombre,
      eq.nombre,
      pab.nombre,
      c.nombre,
      v_sesion.fecha_hora
    from perfiles p
    join equipos eq on eq.id = v_sesion.equipo_id
    join canchas c on c.id = v_sesion.cancha_id
    left join pabellones pab on pab.id = c.pabellon_id
    where p.id = v_entrenador_habitual;
  end if;
end;
$$;

-- Down Migration
--
-- Revierte cada rename en orden inverso; recrea las 13 funciones con sus
-- cuerpos originales (referencias a "recurrente").

CREATE OR REPLACE FUNCTION "public"."borrar_entrenamiento_puntual"("p_sesion_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_pabellon_id uuid;
  v_horario_recurrente_id uuid;
  v_equipo_nombre text;
  v_cancha_nombre text;
  v_pabellon_nombre text;
  v_contexto_origen text;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar entrenamientos puntuales';
  end if;

  select s.cancha_id, s.horario_recurrente_id, eq.nombre, c.nombre, p.nombre, p.id
    into v_cancha_id, v_horario_recurrente_id, v_equipo_nombre, v_cancha_nombre, v_pabellon_nombre, v_pabellon_id
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    join canchas c on c.id = s.cancha_id
    join pabellones p on p.id = c.pabellon_id
   where s.id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_horario_recurrente_id is not null then
    raise exception 'Esta función solo borra entrenamientos puntuales, no sesiones generadas por un horario recurrente';
  end if;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático (no manual desde /admin/incidencias): lo lee el trigger
  -- registrar_resolucion_incidencia() para decidir si atribuye
  -- resuelta_por a app_current_user_id() o lo deja en null.
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Mismo formato de contexto que usan admin/incidencias y los emails
  -- (equipo · pabellón cancha (entrenamiento)), capturado ANTES de borrar
  -- la sesión — es la única forma de conservar el equipo, que solo se
  -- puede derivar hoy vía join desde sesiones.equipo_id.
  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

  -- Si esta sesión tenía su propia incidencia de conflicto abierta, hay que
  -- resolverla ANTES de borrar la sesión: el ON DELETE CASCADE de
  -- incidencias.sesion_id la borraría físicamente en cuanto se borre la
  -- sesión (sin pasar nunca por 'resuelta' ni quedar disponible para el
  -- email de "conflicto resuelto"). Se desvincula de la sesión y se
  -- reasocia a la cancha/pabellón (como una incidencia general) para que
  -- sobreviva al borrado; la descripción guarda el mismo contexto que tenía
  -- la incidencia mientras estaba abierta (equipo/pabellón/cancha), ya que
  -- una vez borrada la sesión no hay forma de recuperarlo por join.
  return query
  update incidencias
     set estado = 'resuelta',
         sesion_id = null,
         cancha_id = v_cancha_id,
         pabellon_id = v_pabellon_id,
         descripcion = 'Conflicto de horario resuelto: se ha eliminado el entrenamiento puntual que lo causaba — ' || v_contexto_origen || '.'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  -- El resto de incidencias de esta sesión (no relacionadas con conflicto),
  -- su historial de balones y su historial de reasignaciones sí se borran
  -- en cascada (FK ON DELETE CASCADE) junto con la sesión.
  delete from sesiones where id = p_sesion_id;

  -- Igual que en cancelar_entrenamiento() y borrar_horario_recurrente(): si
  -- otra sesión de la misma cancha tenía un aviso de conflicto precisamente
  -- contra esta, ahora puede resolverse.
  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_cancha_id uuid;
  v_otra record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede borrar horarios recurrentes';
  end if;

  select cancha_id into v_cancha_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario recurrente no encontrado';
  end if;

  delete from horarios_recurrentes where id = p_horario_id;

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Las sesiones ya generadas de este horario no se borran (la FK las deja
  -- con horario_recurrente_id = null, ON DELETE SET NULL), pero cualquier
  -- OTRA sesión de la misma cancha que tuviera un aviso de conflicto puede
  -- haberlo tenido precisamente contra este horario (si nunca llegó a
  -- materializarse una sesión suya ese día, el aviso vivía solo en la otra
  -- sesión). Se revisan todas y se resuelve la que ya no tenga con qué
  -- solaparse.
  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."cancelar_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS TABLE("incidencia_id" "uuid")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_recurrente_id uuid;
  v_puede_cancelar boolean;
  v_otra record;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_recurrente_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_recurrente_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  -- Puede cancelar quien lleva la sesión ahora mismo, a quien estaba
  -- asignada por horario, o el entrenador principal/secundario del equipo
  -- (aunque ahora mismo no sea quien la lleva) — ver issue #4.
  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para cancelar esta sesión';
  end if;

  if v_estado_actual = 'finalizada' then
    raise exception 'No se puede cancelar un entrenamiento ya finalizado';
  end if;

  if v_estado_actual = 'cancelada' then
    return;
  end if;

  update sesiones
     set estado = 'cancelada',
         conflicto_aviso = null,
         motivo_cancelacion = p_motivo
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático — ver registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  -- Una sesión cancelada no puede seguir "colisionando" con nada: resuelve
  -- sus propias incidencias de conflicto abiertas (si las tenía, p. ej. si
  -- era ella la que se creó solapada con otra).
  return query
  update incidencias
     set estado = 'resuelta'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

  -- Revisa el resto de sesiones activas de la misma cancha que tenían un
  -- aviso de conflicto: si la que acabamos de cancelar era la única causa,
  -- sesion_sigue_en_conflicto() ya no encontrará nada (ni otra sesión
  -- activa, ni un horario recurrente vigente sin materializar) y se
  -- resuelve.
  for v_otra in
    select s.id
    from sesiones s
    where s.cancha_id = v_cancha_id
      and s.id <> p_sesion_id
      and s.estado <> 'cancelada'
      and s.conflicto_aviso is not null
  loop
    if not sesion_sigue_en_conflicto(v_otra.id) then
      update sesiones
         set conflicto_aviso = null
       where id = v_otra.id;

      return query
      update incidencias
         set estado = 'resuelta'
       where sesion_id = v_otra.id
         and tipo = 'conflicto_horario'
         and estado = 'abierta'
      returning id;
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."cancelar_ocurrencia_horario"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_ya_existe boolean;
begin
  select equipo_id, cancha_id, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_entrenador_habitual_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  -- Además de admin y principal/secundario del equipo, puede cancelar quien
  -- lleve esta ocurrencia por asignación aunque sea un tercero
  -- ("Entrenador temporal", lib/rolEntrenador.ts) — bug #80: ya podía
  -- cancelar la misma sesión una vez materializada
  -- (cancelar_entrenamiento() ya incluye entrenador_real_id/
  -- entrenador_asignado_id), pero no una ocurrencia futura sin sesión aún.
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para cancelar este entrenamiento';
  end if;

  -- Si ya se materializó una sesión de este horario para esta fecha (p. ej.
  -- es hoy y el entrenador ya entró a /entrenador), no se cancela por aquí
  -- — esta función es solo para ocurrencias futuras sin sesión generada.
  select exists (
    select 1 from sesiones
    where horario_recurrente_id = p_horario_id
      and (fecha_hora at time zone 'Europe/Madrid')::date = p_fecha
  ) into v_ya_existe;

  if v_ya_existe then
    raise exception 'Ya existe una sesión generada para esta fecha; cancélala desde su propia pantalla';
  end if;

  insert into horarios_ocurrencias_canceladas (horario_recurrente_id, fecha, motivo, cancelado_por)
  values (p_horario_id, p_fecha, p_motivo, app_current_user_id())
  on conflict (horario_recurrente_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  -- Una sesión que nace ya cancelada (ocurrencia de hoy que tenía un
  -- override en horarios_ocurrencias_canceladas) no puede "colisionar" con
  -- nada: no tiene sentido avisar de un conflicto contra un entrenamiento
  -- que no va a darse.
  if new.estado = 'cancelada' then
    return new;
  end if;

  -- Se dispara solo al generarse una sesión recurrente (ver WHEN del
  -- trigger). Cubre el caso inverso al de crear_entrenamiento_puntual():
  -- un entrenamiento puntual creado ANTES de que este horario recurrente
  -- se materializara (se generan de forma perezosa, al entrar el
  -- entrenador habitual a su cuadrante), que en su momento no pudo
  -- detectar el conflicto porque esta sesión todavía no existía.
  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = new.cancha_id
      and s.id <> new.id
      and s.estado <> 'cancelada'
      and s.fecha_hora < new.fecha_hora + make_interval(mins => coalesce(new.duracion_minutos, 90))
      and new.fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Otro entrenamiento coincide en horario y cancha con este.')
     where id = v_conflicto.id;
  end loop;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = new.id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      new.id,
      'conflicto_horario',
      'Al generarse este entrenamiento recurrente se ha detectado que coincide con otro ya planificado en la misma cancha.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return new;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_conflicto_horario"("p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_duracion_minutos" integer DEFAULT 90) RETURNS TABLE("sesion_id" "uuid", "equipo_nombre" "text", "hora_texto" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with parametros as (
    select (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local
  ),
  -- Ocurrencias candidatas de ayer, hoy y mañana (relativas a fecha_local):
  -- un horario recurrente que cruza la medianoche puede solaparse con la
  -- franja comprobada aunque su día de la semana no coincida con el de
  -- p_fecha_hora (bug #10).
  dias_candidatos as (
    select (par.fecha_local + d.desplazamiento)::date as fecha_ocurrencia,
           extract(dow from par.fecha_local + d.desplazamiento)::int as dia_semana_ocurrencia
    from parametros par
    cross join (values (-1), (0), (1)) as d(desplazamiento)
  )
  select s.id, eq.nombre, to_char(s.fecha_hora at time zone 'Europe/Madrid', 'HH24:MI')
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  where s.cancha_id = p_cancha_id
    and s.estado <> 'cancelada'
    and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))

  union all

  -- Horarios recurrentes vigentes cuya ocurrencia (de ayer, hoy o mañana)
  -- todavía no tiene una sesión generada para esa fecha (se generan de
  -- forma perezosa) — sin esto, ese hueco es invisible para el chequeo de
  -- arriba, que solo mira "sesiones" ya materializadas.
  select
    null::uuid,
    eq.nombre,
    left(h.hora_inicio::text, 5)
  from horarios_recurrentes h
  join equipos eq on eq.id = h.equipo_id
  join dias_candidatos dc on dc.dia_semana_ocurrencia = h.dia_semana
  where h.cancha_id = p_cancha_id
    and h.vigente_desde <= dc.fecha_ocurrencia
    and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
    and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
          < p_fecha_hora + make_interval(mins => p_duracion_minutos)
    and p_fecha_hora
          < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            + make_interval(mins => coalesce(h.duracion_minutos, 90))
    and not exists (
      select 1 from sesiones s2
      where s2.horario_recurrente_id = h.id
        and s2.estado <> 'cancelada'
        and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
    )
    and not exists (
      select 1 from horarios_ocurrencias_canceladas hoc
      where hoc.horario_recurrente_id = h.id
        and hoc.fecha = dc.fecha_ocurrencia
    );
$$;

CREATE OR REPLACE FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"("p_horario_id" "uuid", "p_nuevo_entrenador_habitual_id" "uuid") RETURNS TABLE("sesion_id" "uuid", "entrenador_real_nombre" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  if not exists (select 1 from horarios_recurrentes where id = p_horario_id) then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Se llama ANTES de guardar el cambio de entrenador habitual (issue #79):
  -- por eso el candidato a nuevo entrenador se pasa como parámetro
  -- (p_nuevo_entrenador_habitual_id) en vez de leerse de
  -- horarios_recurrentes, que en este momento todavía tiene el valor
  -- antiguo — así el cliente puede ofrecer una opción real de "cancelar,
  -- no guardar nada" sin haber tocado ya la planificación.
  --
  -- Devuelve una fila solo si la sesión de HOY de este horario ('pendiente'
  -- o 'en_curso', mientras su fecha_hora no se haya alcanzado todavía —
  -- antes solo miraba 'pendiente', así que una sesión ya abierta por el
  -- entrenador antes de su hora real quedaba invisible para este chequeo)
  -- ya fue reasignada manualmente (entrenador_real_id distinto de
  -- entrenador_asignado_id) a alguien que además es distinto del candidato
  -- a nuevo entrenador habitual — si coincide con él (caso A), no hace
  -- falta preguntar nada. El cliente usa el resultado de esta función para
  -- decidir si hace falta preguntar al admin (caso B) antes de guardar el
  -- horario y llamar a sincronizar_entrenador_sesion_planificada_hoy().
  return query
  select s.id, p.nombre
  from sesiones s
  join perfiles p on p.id = s.entrenador_real_id
  where s.horario_recurrente_id = p_horario_id
    and s.estado in ('pendiente', 'en_curso')
    and now() < s.fecha_hora
    and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from p_nuevo_entrenador_habitual_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
  v_fecha_local date;
begin
  insert into sesiones (
    horario_recurrente_id, equipo_id, cancha_id,
    entrenador_asignado_id, entrenador_real_id,
    fecha_hora, duracion_minutos, tipo_balon, balones_recibidos, estado
  ) values (
    null, p_equipo_id, p_cancha_id,
    app_current_user_id(), app_current_user_id(),
    p_fecha_hora, p_duracion_minutos, p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Conflicto con sesiones ya existentes (recurrentes ya generadas, u otras puntuales)
  for v_conflicto in
    select s.id
    from sesiones s
    where s.cancha_id = p_cancha_id
      and s.id <> v_nueva_sesion_id
      and s.estado <> 'cancelada'
      and s.fecha_hora < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora < s.fecha_hora + make_interval(mins => coalesce(s.duracion_minutos, 90))
  loop
    v_hay_conflicto := true;

    update sesiones
       set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
         || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone 'Europe/Madrid', 'HH24:MI') || ').'
     where id = v_conflicto.id;
  end loop;

  -- Conflicto con horarios recurrentes vigentes cuya sesión de este día
  -- todavía no se ha generado. Se comprueban las ocurrencias de ayer, hoy y
  -- mañana (relativas a la fecha local): un horario que cruza la
  -- medianoche puede solaparse aunque su día de la semana no coincida con
  -- el de p_fecha_hora (bug #10).
  v_fecha_local := (p_fecha_hora at time zone 'Europe/Madrid')::date;

  if exists (
    select 1
    from horarios_recurrentes h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.cancha_id = p_cancha_id
      and h.vigente_desde <= dc.fecha_ocurrencia
      and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
      and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            < p_fecha_hora + make_interval(mins => p_duracion_minutos)
      and p_fecha_hora
            < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s2
        where s2.horario_recurrente_id = h.id
          and s2.estado <> 'cancelada'
          and (s2.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
      and not exists (
        select 1 from horarios_ocurrencias_canceladas hoc
        where hoc.horario_recurrente_id = h.id
          and hoc.fecha = dc.fecha_ocurrencia
      )
  ) then
    v_hay_conflicto := true;
  end if;

  if v_hay_conflicto then
    update sesiones
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nueva_sesion_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario y cancha con otro ya planificado.',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_entrenamiento"("p_sesion_id" "uuid", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_real uuid;
  v_entrenador_asignado uuid;
  v_estado_actual text;
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_horario_recurrente_id uuid;
  v_puede_cancelar boolean;
begin
  select entrenador_real_id, entrenador_asignado_id, estado, equipo_id, cancha_id, horario_recurrente_id
    into v_entrenador_real, v_entrenador_asignado, v_estado_actual, v_equipo_id, v_cancha_id, v_horario_recurrente_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = app_current_user_id(), false) or coalesce(v_entrenador_asignado = app_current_user_id(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco: se
  -- reutiliza el mismo chequeo de solapamiento que usa cancelar_entrenamiento()
  -- para resolver conflictos huérfanos — ver issue #4.
  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."deshacer_cancelacion_ocurrencia"("p_horario_id" "uuid", "p_fecha" "date", "p_motivo" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_equipo_id uuid;
  v_cancha_id uuid;
  v_hora_inicio time;
  v_duracion integer;
  v_entrenador_habitual_id uuid;
  v_puede_cancelar boolean;
  v_borradas integer;
  v_fecha_hora timestamptz;
  v_hay_conflicto boolean;
begin
  select equipo_id, cancha_id, hora_inicio, duracion_minutos, entrenador_habitual_id
    into v_equipo_id, v_cancha_id, v_hora_inicio, v_duracion, v_entrenador_habitual_id
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = app_current_user_id() or entrenador_secundario_id = app_current_user_id())
  ) into v_puede_cancelar;

  -- Mismo criterio ampliado que cancelar_ocurrencia_horario() (bug #80).
  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = app_current_user_id(), false)) then
    raise exception 'No tienes permiso para deshacer la cancelación de este entrenamiento';
  end if;

  -- "Deshacer" solo es posible mientras nadie más haya ocupado el hueco:
  -- reutiliza comprobar_conflicto_horario() con la fecha/hora que tendría
  -- esta ocurrencia si se reactivara. Como el override de esta misma
  -- ocurrencia todavía existe en este punto, comprobar_conflicto_horario()
  -- ya lo excluye de sus propios resultados — no puede aparecer como
  -- conflicto contra sí misma.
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
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, app_current_user_id());
end;
$$;

CREATE OR REPLACE FUNCTION "public"."estadisticas_entrenadores"("p_desde" "date", "p_hasta" "date", "p_tipo_liga" "text" DEFAULT NULL::"text") RETURNS TABLE("entrenador_id" "uuid", "nombre" "text", "sesiones_esperadas" bigint, "sesiones_registradas" bigint, "balones_perdidos" bigint, "reasignaciones" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar estas estadísticas';
  end if;

  return query
  with fechas as (
    select generate_series(p_desde, p_hasta, interval '1 day')::date as fecha
  ),
  esperadas as (
    select h.entrenador_habitual_id as entrenador_id, count(distinct f.fecha) as total
    from horarios_recurrentes h
    join equipos eq on eq.id = h.equipo_id
    join fechas f on extract(dow from f.fecha)::int = h.dia_semana
    where f.fecha >= h.vigente_desde
      and (h.vigente_hasta is null or f.fecha <= h.vigente_hasta)
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
    group by h.entrenador_habitual_id
  ),
  sesiones_filtradas as (
    select s.*
    from sesiones s
    join equipos eq on eq.id = s.equipo_id
    where s.fecha_hora::date between p_desde and p_hasta
      and (p_tipo_liga is null or eq.tipo_liga = p_tipo_liga)
  ),
  registradas as (
    select entrenador_asignado_id as entrenador_id, count(distinct sesiones_filtradas.fecha_hora::date) as total
    from sesiones_filtradas
    group by entrenador_asignado_id
  ),
  perdidos as (
    select entrenador_real_id as entrenador_id, sum(sesiones_filtradas.balones_perdidos) as total
    from sesiones_filtradas
    group by entrenador_real_id
  ),
  reasigna as (
    select entrenador_asignado_id as entrenador_id, count(*) as total
    from sesiones_filtradas
    where entrenador_real_id is distinct from entrenador_asignado_id
    group by entrenador_asignado_id
  )
  select
    p.id,
    p.nombre,
    coalesce(esperadas.total, 0),
    coalesce(registradas.total, 0),
    coalesce(perdidos.total, 0),
    coalesce(reasigna.total, 0)
  from perfiles p
  left join esperadas on esperadas.entrenador_id = p.id
  left join registradas on registradas.entrenador_id = p.id
  left join perdidos on perdidos.entrenador_id = p.id
  left join reasigna on reasigna.entrenador_id = p.id
  where p.rol = 'entrenador'
  order by p.nombre;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."sesion_sigue_en_conflicto"("p_sesion_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_sesion record;
  v_fecha_local date;
begin
  select cancha_id, fecha_hora, duracion_minutos, horario_recurrente_id
    into v_sesion
    from sesiones
   where id = p_sesion_id;

  if not found then
    return false;
  end if;

  v_fecha_local := (v_sesion.fecha_hora at time zone 'Europe/Madrid')::date;

  return exists (
    select 1
    from sesiones s2
    where s2.cancha_id = v_sesion.cancha_id
      and s2.id <> p_sesion_id
      and s2.estado <> 'cancelada'
      and s2.fecha_hora < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora < s2.fecha_hora + make_interval(mins => coalesce(s2.duracion_minutos, 90))
  ) or exists (
    -- Se comprueban las ocurrencias de ayer, hoy y mañana (relativas a la
    -- fecha local de la sesión): un horario que cruza la medianoche puede
    -- solaparse aunque su día de la semana no coincida con el de la sesión
    -- comprobada (bug #10).
    select 1
    from horarios_recurrentes h
    join (
      select (v_fecha_local + gs.desplazamiento)::date as fecha_ocurrencia,
             extract(dow from v_fecha_local + gs.desplazamiento)::int as dia_semana_ocurrencia
      from generate_series(-1, 1) as gs(desplazamiento)
    ) dc on dc.dia_semana_ocurrencia = h.dia_semana
    where h.cancha_id = v_sesion.cancha_id
      and (v_sesion.horario_recurrente_id is null or h.id <> v_sesion.horario_recurrente_id)
      and h.vigente_desde <= dc.fecha_ocurrencia
      and (h.vigente_hasta is null or h.vigente_hasta >= dc.fecha_ocurrencia)
      and ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
            < v_sesion.fecha_hora + make_interval(mins => coalesce(v_sesion.duracion_minutos, 90))
      and v_sesion.fecha_hora
            < ((dc.fecha_ocurrencia + h.hora_inicio) at time zone 'Europe/Madrid')
              + make_interval(mins => coalesce(h.duracion_minutos, 90))
      and not exists (
        select 1 from sesiones s3
        where s3.horario_recurrente_id = h.id
          and s3.estado <> 'cancelada'
          and (s3.fecha_hora at time zone 'Europe/Madrid')::date = dc.fecha_ocurrencia
      )
  );
end;
$$;

CREATE OR REPLACE FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"("p_horario_id" "uuid", "p_deshacer_reasignacion" boolean DEFAULT false) RETURNS TABLE("sesion_id" "uuid", "entrenador_anterior_id" "uuid", "entrenador_nuevo_nombre" "text", "equipo_nombre" "text", "pabellon_nombre" "text", "cancha_nombre" "text", "fecha_hora" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_entrenador_habitual uuid;
  v_sesion record;
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede sincronizar el entrenador de una sesión planificada';
  end if;

  select entrenador_habitual_id into v_entrenador_habitual
    from horarios_recurrentes
   where id = p_horario_id;

  if not found then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Localiza la sesión de HOY de este horario mientras no haya arrancado
  -- todavía: 'pendiente' o 'en_curso' (issue #79 amplía desde solo
  -- 'pendiente' — un entrenador puede haber abierto la pantalla de sesión
  -- antes de la hora real), y solo si su fecha_hora de inicio aún no se ha
  -- alcanzado. Una sesión ya iniciada (independientemente de su estado) o
  -- cancelada se deja tal cual — no es un descuido, es el criterio de
  -- aceptación de la issue.
  select s.id, s.entrenador_asignado_id, s.entrenador_real_id,
         s.equipo_id, s.cancha_id, s.fecha_hora
    into v_sesion
    from sesiones s
   where s.horario_recurrente_id = p_horario_id
     and s.estado in ('pendiente', 'en_curso')
     and now() < s.fecha_hora
     and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date;

  if not found then
    return;
  end if;

  -- Caso A (el nuevo entrenador habitual ya lleva la sesión de hoy) y el
  -- caso sin reasignación previa se sincronizan siempre, sin preguntar. El
  -- caso B (reasignada a un tercero distinto del nuevo habitual) solo se
  -- sincroniza si el admin ha confirmado explícitamente
  -- (p_deshacer_reasignacion = true) — ver
  -- comprobar_reasignacion_sesion_planificada_hoy(), que se llama antes
  -- desde el cliente para saber si hace falta preguntar. Ningún caso
  -- registra nada en historial_reasignaciones: es una decisión
  -- administrativa sobre la planificación, no una reasignación voluntaria
  -- del entrenador.
  if v_sesion.entrenador_real_id = v_entrenador_habitual
     or v_sesion.entrenador_real_id is not distinct from v_sesion.entrenador_asignado_id
     or p_deshacer_reasignacion
  then
    update sesiones
       set entrenador_asignado_id = v_entrenador_habitual,
           entrenador_real_id = v_entrenador_habitual
     where id = v_sesion.id;
  end if;

  -- Solo se notifica al entrenador saliente cuando de verdad se sustituye
  -- una reasignación manual previa a un tercero distinto (caso B, "cambiar
  -- también esta sesión") — nunca en el caso A ni cuando no había
  -- reasignación previa, ni cuando el admin elige "solo para las
  -- siguientes" (p_deshacer_reasignacion = false).
  if v_sesion.entrenador_real_id is distinct from v_sesion.entrenador_asignado_id
     and v_sesion.entrenador_real_id is distinct from v_entrenador_habitual
     and p_deshacer_reasignacion
  then
    return query
    select
      v_sesion.id,
      v_sesion.entrenador_real_id,
      p.nombre,
      eq.nombre,
      pab.nombre,
      c.nombre,
      v_sesion.fecha_hora
    from perfiles p
    join equipos eq on eq.id = v_sesion.equipo_id
    join canchas c on c.id = v_sesion.cancha_id
    left join pabellones pab on pab.id = c.pabellon_id
    where p.id = v_entrenador_habitual;
  end if;
end;
$$;

-- Restaura nombres de trigger, función, restricciones, columnas y tabla.

ALTER TRIGGER "al_generar_sesion_planificada_comprobar_conflicto" ON "public"."sesiones" RENAME TO "al_generar_sesion_recurrente_comprobar_conflicto";

ALTER FUNCTION "public"."borrar_horario_planificado"("p_horario_id" "uuid") RENAME TO "borrar_horario_recurrente";

ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_planificados_pkey" TO "horarios_recurrentes_pkey";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_planificados_dia_semana_check" TO "horarios_recurrentes_dia_semana_check";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_planificados_cancha_id_fkey" TO "horarios_recurrentes_cancha_id_fkey";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_planificados_entrenador_habitual_id_fkey" TO "horarios_recurrentes_entrenador_habitual_id_fkey";
ALTER TABLE "public"."horarios_planificados" RENAME CONSTRAINT "horarios_planificados_equipo_id_fkey" TO "horarios_recurrentes_equipo_id_fkey";
ALTER TABLE "public"."historial_cancelaciones" RENAME CONSTRAINT "historial_cancelaciones_horario_planificado_id_fkey" TO "historial_cancelaciones_horario_recurrente_id_fkey";
ALTER TABLE "public"."horarios_ocurrencias_canceladas" RENAME CONSTRAINT "horarios_ocurrencias_canceladas_horario_planificado_id_fkey" TO "horarios_ocurrencias_canceladas_horario_recurrente_id_fkey";
ALTER TABLE "public"."sesiones" RENAME CONSTRAINT "sesiones_horario_planificado_id_fkey" TO "sesiones_horario_recurrente_id_fkey";

ALTER TABLE "public"."sesiones" RENAME COLUMN "horario_planificado_id" TO "horario_recurrente_id";
ALTER TABLE "public"."historial_cancelaciones" RENAME COLUMN "horario_planificado_id" TO "horario_recurrente_id";
ALTER TABLE "public"."horarios_ocurrencias_canceladas" RENAME COLUMN "horario_planificado_id" TO "horario_recurrente_id";

ALTER TABLE "public"."horarios_planificados" RENAME TO "horarios_recurrentes";
