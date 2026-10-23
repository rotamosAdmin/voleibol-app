-- Up Migration

-- Techdebt #897: rangos de las tablas núcleo comprobados también en la base,
-- no solo en el código (criterio en docs/DATABASE.md §«Restricciones de
-- integridad»). Se añaden NOT VALID y se validan después: antes de aplicar,
-- la consulta de diagnóstico de la PR tiene que devolver 0 filas en cada
-- regla, o el VALIDATE falla y la migración entera se deshace.
--
-- En `partidos` solo se exige que no haya negativos: el marcador lo escribe
-- también la sincronización con la federación, que puede traer un solo lado
-- o un acta irregular (se guarda a propósito, la detecta actaIrregular.ts),
-- y un CHECK de coherencia haría fallar la sincronización entera.

ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_balones_no_negativos_check"
  CHECK ((("balones_recibidos" IS NULL) OR ("balones_recibidos" >= 0)) AND ("balones_perdidos" >= 0)) NOT VALID;

ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_balones_no_negativos_check"
  CHECK ((("balones_entregados" IS NULL) OR ("balones_entregados" >= 0)) AND ("balones_no_devueltos" >= 0)) NOT VALID;

ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_sets_no_negativos_check"
  CHECK (
    (("sets_favor" IS NULL) OR ("sets_favor" >= 0)) AND (("sets_contra" IS NULL) OR ("sets_contra" >= 0)) AND
    (("set1_favor" IS NULL) OR ("set1_favor" >= 0)) AND (("set1_contra" IS NULL) OR ("set1_contra" >= 0)) AND
    (("set2_favor" IS NULL) OR ("set2_favor" >= 0)) AND (("set2_contra" IS NULL) OR ("set2_contra" >= 0)) AND
    (("set3_favor" IS NULL) OR ("set3_favor" >= 0)) AND (("set3_contra" IS NULL) OR ("set3_contra" >= 0)) AND
    (("set4_favor" IS NULL) OR ("set4_favor" >= 0)) AND (("set4_contra" IS NULL) OR ("set4_contra" >= 0)) AND
    (("set5_favor" IS NULL) OR ("set5_favor" >= 0)) AND (("set5_contra" IS NULL) OR ("set5_contra" >= 0))
  ) NOT VALID;

-- Mismo tope que lib/duracionEntrenamiento.ts (errorDuracionEntrenamiento).
-- En `eventos` puede ser NULL (partidos).
ALTER TABLE "public"."eventos"
  ADD CONSTRAINT "eventos_duracion_minutos_check"
  CHECK (("duracion_minutos" IS NULL) OR (("duracion_minutos" > 0) AND ("duracion_minutos" <= 180))) NOT VALID;

ALTER TABLE "public"."horarios_planificados"
  ADD CONSTRAINT "horarios_planificados_duracion_minutos_check"
  CHECK ((("duracion_minutos" > 0) AND ("duracion_minutos" <= 180))) NOT VALID;

ALTER TABLE "public"."horarios_planificados"
  ADD CONSTRAINT "horarios_planificados_vigencia_check"
  CHECK ((("vigente_hasta" IS NULL) OR ("vigente_hasta" >= "vigente_desde"))) NOT VALID;

-- Mismo rango que lib/dorsalCamiseta.ts.
ALTER TABLE "public"."equipo_deportistas"
  ADD CONSTRAINT "equipo_deportistas_dorsal_camiseta_check"
  CHECK ((("dorsal_camiseta" IS NULL) OR (("dorsal_camiseta" >= 0) AND ("dorsal_camiseta" <= 99)))) NOT VALID;

-- Las demás columnas numéricas que escribe la propia app (criterio y
-- exenciones en tests/lib/columnasNumericasConCheck.test.ts).
ALTER TABLE "public"."historial_balones"
  ADD CONSTRAINT "historial_balones_valores_no_negativos_check"
  CHECK ((("valor_anterior" IS NULL) OR ("valor_anterior" >= 0)) AND (("valor_nuevo" IS NULL) OR ("valor_nuevo" >= 0))) NOT VALID;

ALTER TABLE "public"."liga_jornadas"
  ADD CONSTRAINT "liga_jornadas_numero_check"
  CHECK (("numero" >= 1)) NOT VALID;

ALTER TABLE "public"."liga_partidos"
  ADD CONSTRAINT "liga_partidos_parciales_no_negativos_check"
  CHECK (
    (("set1_local" IS NULL) OR ("set1_local" >= 0)) AND (("set1_visitante" IS NULL) OR ("set1_visitante" >= 0)) AND
    (("set2_local" IS NULL) OR ("set2_local" >= 0)) AND (("set2_visitante" IS NULL) OR ("set2_visitante" >= 0)) AND
    (("set3_local" IS NULL) OR ("set3_local" >= 0)) AND (("set3_visitante" IS NULL) OR ("set3_visitante" >= 0)) AND
    (("set4_local" IS NULL) OR ("set4_local" >= 0)) AND (("set4_visitante" IS NULL) OR ("set4_visitante" >= 0)) AND
    (("set5_local" IS NULL) OR ("set5_local" >= 0)) AND (("set5_visitante" IS NULL) OR ("set5_visitante" >= 0))
  ) NOT VALID;

ALTER TABLE "public"."liga_partidos_puntos"
  ADD CONSTRAINT "liga_partidos_puntos_no_negativos_check"
  CHECK ((("puntos_local" >= 0) AND ("puntos_visitante" >= 0))) NOT VALID;

ALTER TABLE "public"."sesiones" VALIDATE CONSTRAINT "sesiones_balones_no_negativos_check";
ALTER TABLE "public"."historial_balones" VALIDATE CONSTRAINT "historial_balones_valores_no_negativos_check";
ALTER TABLE "public"."liga_jornadas" VALIDATE CONSTRAINT "liga_jornadas_numero_check";
ALTER TABLE "public"."liga_partidos" VALIDATE CONSTRAINT "liga_partidos_parciales_no_negativos_check";
ALTER TABLE "public"."liga_partidos_puntos" VALIDATE CONSTRAINT "liga_partidos_puntos_no_negativos_check";
ALTER TABLE "public"."partidos" VALIDATE CONSTRAINT "partidos_balones_no_negativos_check";
ALTER TABLE "public"."partidos" VALIDATE CONSTRAINT "partidos_sets_no_negativos_check";
ALTER TABLE "public"."eventos" VALIDATE CONSTRAINT "eventos_duracion_minutos_check";
ALTER TABLE "public"."horarios_planificados" VALIDATE CONSTRAINT "horarios_planificados_duracion_minutos_check";
ALTER TABLE "public"."horarios_planificados" VALIDATE CONSTRAINT "horarios_planificados_vigencia_check";
ALTER TABLE "public"."equipo_deportistas" VALIDATE CONSTRAINT "equipo_deportistas_dorsal_camiseta_check";

-- Dos altas puntuales simultáneas en la misma cancha (o del mismo equipo)
-- no se veían entre sí: cada una buscaba solapes antes de que la otra
-- confirmara, y las dos quedaban sin aviso ni incidencia. El solape sigue
-- permitido (el entrenador lo confirma tras el aviso); el bloqueo solo
-- garantiza que la segunda vea a la primera. Siempre cancha y después
-- equipo, en ese orden, para que dos altas no se esperen en círculo.
CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nuevo_evento_id uuid;
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  -- Bugfix #652: SECURITY DEFINER, así que sin esta comprobación cualquier
  -- usuario con sesión (deportista, tutor) creaba sesiones en cualquier
  -- equipo y cancha. Entrenadores (en cualquier equipo, decisión del
  -- análisis #650) y el admin — igual que la Server Action
  -- crearEntrenamientoPuntual().
  if not (
    es_admin() or exists (
      select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
      where u.id = app_current_user_id() and pr.rol = 'entrenador'
    )
  ) then
    raise exception 'No tienes permiso para crear entrenamientos puntuales.' using errcode = '42501';
  end if;

  -- Techdebt #897: una alta puntual a la vez por cancha y por equipo, para
  -- que existe_solape() vea la que se acaba de confirmar (ver la migración).
  perform pg_advisory_xact_lock(hashtext('entrenamiento_puntual_cancha:' || p_cancha_id));
  perform pg_advisory_xact_lock(hashtext('entrenamiento_puntual_equipo:' || p_equipo_id));

  insert into eventos (
    tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado
  ) values (
    'entrenamiento', p_equipo_id, p_cancha_id, p_fecha_hora, p_duracion_minutos, 'pendiente'
  )
  returning id into v_nuevo_evento_id;

  insert into sesiones (
    evento_id, entrenador_asignado_id, entrenador_real_id,
    tipo_balon, balones_recibidos, estado
  ) values (
    v_nuevo_evento_id, app_current_user_id(), app_current_user_id(),
    p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- comprobar_conflicto_horario(). Sin p_excluir_fusionados: a diferencia
  -- del trigger, este es un alta interactiva — el entrenador puede no saber
  -- que ya tiene horario ahí, o puede querer fusionar canchas también para
  -- el puntual, así que el aviso se mantiene aunque el conflicto sea contra
  -- la otra mitad de un par fusionado.
  for v_conflicto in
    select evento_id, motivo, materializada
    from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos, p_excluir_sesion_id => v_nueva_sesion_id)
  loop
    v_hay_conflicto := true;

    if v_conflicto.materializada then
      if v_conflicto.motivo = 'cancha' then
        update eventos
           set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone zona_horaria_club(), 'HH24:MI') || ').'
         where id = v_conflicto.evento_id;
      else
        update eventos
           set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone zona_horaria_club(), 'HH24:MI') || ').')
         where id = v_conflicto.evento_id;
      end if;
    end if;
  end loop;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nuevo_evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

-- Down Migration

CREATE OR REPLACE FUNCTION "public"."crear_entrenamiento_puntual"("p_equipo_id" "uuid", "p_cancha_id" "uuid", "p_fecha_hora" timestamp with time zone, "p_balones_recibidos" integer, "p_duracion_minutos" integer DEFAULT 90, "p_tipo_balon" "text" DEFAULT 'v4000'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_nuevo_evento_id uuid;
  v_nueva_sesion_id uuid;
  v_conflicto record;
  v_hay_conflicto boolean := false;
begin
  -- Bugfix #652: SECURITY DEFINER, así que sin esta comprobación cualquier
  -- usuario con sesión (deportista, tutor) creaba sesiones en cualquier
  -- equipo y cancha. Entrenadores (en cualquier equipo, decisión del
  -- análisis #650) y el admin — igual que la Server Action
  -- crearEntrenamientoPuntual().
  if not (
    es_admin() or exists (
      select 1
      from usuarios u
      join persona_roles pr on pr.persona_id = u.persona_id
      where u.id = app_current_user_id() and pr.rol = 'entrenador'
    )
  ) then
    raise exception 'No tienes permiso para crear entrenamientos puntuales.' using errcode = '42501';
  end if;

  insert into eventos (
    tipo, equipo_id, cancha_id, fecha_hora, duracion_minutos, estado
  ) values (
    'entrenamiento', p_equipo_id, p_cancha_id, p_fecha_hora, p_duracion_minutos, 'pendiente'
  )
  returning id into v_nuevo_evento_id;

  insert into sesiones (
    evento_id, entrenador_asignado_id, entrenador_real_id,
    tipo_balon, balones_recibidos, estado
  ) values (
    v_nuevo_evento_id, app_current_user_id(), app_current_user_id(),
    p_tipo_balon, p_balones_recibidos, 'pendiente'
  )
  returning id into v_nueva_sesion_id;

  -- Issue #416: cancha y equipo (materializada + planificada sin generar)
  -- vienen de existe_solape(), unificadas con el trigger y con
  -- comprobar_conflicto_horario(). Sin p_excluir_fusionados: a diferencia
  -- del trigger, este es un alta interactiva — el entrenador puede no saber
  -- que ya tiene horario ahí, o puede querer fusionar canchas también para
  -- el puntual, así que el aviso se mantiene aunque el conflicto sea contra
  -- la otra mitad de un par fusionado.
  for v_conflicto in
    select evento_id, motivo, materializada
    from existe_solape(p_cancha_id, p_equipo_id, p_fecha_hora, p_duracion_minutos, p_excluir_sesion_id => v_nueva_sesion_id)
  loop
    v_hay_conflicto := true;

    if v_conflicto.materializada then
      if v_conflicto.motivo = 'cancha' then
        update eventos
           set conflicto_aviso = 'Otro equipo también va a entrenar en esta cancha a la vez '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone zona_horaria_club(), 'HH24:MI') || ').'
         where id = v_conflicto.evento_id;
      else
        update eventos
           set conflicto_aviso = coalesce(conflicto_aviso, 'Este mismo equipo también va a entrenar a la vez en otra cancha '
             || '(entrenamiento puntual creado a las ' || to_char(p_fecha_hora at time zone zona_horaria_club(), 'HH24:MI') || ').')
         where id = v_conflicto.evento_id;
      end if;
    end if;
  end loop;

  if v_hay_conflicto then
    update eventos
       set conflicto_aviso = coalesce(conflicto_aviso, 'Este entrenamiento se solapa con otro ya planificado en esta cancha.')
     where id = v_nuevo_evento_id;

    insert into incidencias (sesion_id, tipo, descripcion, reportado_por, estado)
    values (
      v_nueva_sesion_id,
      'conflicto_horario',
      'Se ha creado un entrenamiento puntual que coincide en horario con otro ya planificado (misma cancha, o mismo equipo en otra cancha).',
      app_current_user_id(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$$;

ALTER TABLE "public"."equipo_deportistas" DROP CONSTRAINT IF EXISTS "equipo_deportistas_dorsal_camiseta_check";
ALTER TABLE "public"."horarios_planificados" DROP CONSTRAINT IF EXISTS "horarios_planificados_vigencia_check";
ALTER TABLE "public"."horarios_planificados" DROP CONSTRAINT IF EXISTS "horarios_planificados_duracion_minutos_check";
ALTER TABLE "public"."eventos" DROP CONSTRAINT IF EXISTS "eventos_duracion_minutos_check";
ALTER TABLE "public"."partidos" DROP CONSTRAINT IF EXISTS "partidos_sets_no_negativos_check";
ALTER TABLE "public"."partidos" DROP CONSTRAINT IF EXISTS "partidos_balones_no_negativos_check";
ALTER TABLE "public"."sesiones" DROP CONSTRAINT IF EXISTS "sesiones_balones_no_negativos_check";
ALTER TABLE "public"."liga_partidos_puntos" DROP CONSTRAINT IF EXISTS "liga_partidos_puntos_no_negativos_check";
ALTER TABLE "public"."liga_partidos" DROP CONSTRAINT IF EXISTS "liga_partidos_parciales_no_negativos_check";
ALTER TABLE "public"."liga_jornadas" DROP CONSTRAINT IF EXISTS "liga_jornadas_numero_check";
ALTER TABLE "public"."historial_balones" DROP CONSTRAINT IF EXISTS "historial_balones_valores_no_negativos_check";
