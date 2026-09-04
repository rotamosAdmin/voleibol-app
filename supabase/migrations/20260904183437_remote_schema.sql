SET local check_function_bodies = off;

CREATE TABLE "public"."canchas" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "pabellon_id"   uuid                     NOT NULL,
  "nombre"        text                     NOT NULL DEFAULT 'Pista única'::text,
  "created_at"    timestamp with time zone NOT NULL DEFAULT now(),
  "balones_v4000" integer                  NOT NULL DEFAULT 0,
  "balones_v5000" integer                  NOT NULL DEFAULT 0,
  CONSTRAINT "canchas_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."canchas"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."equipos" (
  "id"                       uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "nombre"                   text                     NOT NULL,
  "created_at"               timestamp with time zone NOT NULL DEFAULT now(),
  "tipo_liga"                text,
  "categoria"                text,
  "genero"                   text,
  "entrenador_principal_id"  uuid,
  "entrenador_secundario_id" uuid,
  CONSTRAINT "equipos_categoria_check"
    CHECK ((categoria = ANY (ARRAY['alevin'::text, 'infantil'::text, 'cadete'::text, 'juvenil'::text, 'junior'::text, 'senior'::text, 'superliga2'::text]))),
  CONSTRAINT "equipos_genero_check" CHECK ((genero = ANY (ARRAY['masculino'::text, 'femenino'::text, 'mixto'::text]))),
  CONSTRAINT "equipos_nombre_unico" UNIQUE (nombre),
  CONSTRAINT "equipos_pkey" PRIMARY KEY (id),
  CONSTRAINT "equipos_tipo_liga_check" CHECK ((tipo_liga = ANY (ARRAY['federado'::text, 'ads'::text, 'nacional'::text, 'adultos'::text])))
);

ALTER TABLE "public"."equipos"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."historial_balones" (
  "id"             uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "sesion_id"      uuid                     NOT NULL,
  "campo"          text                     NOT NULL,
  "valor_anterior" integer,
  "valor_nuevo"    integer,
  "cambiado_por"   uuid,
  "fecha_hora"     timestamp with time zone NOT NULL DEFAULT now(),
  "origen"         text                     NOT NULL DEFAULT 'manual'::text,
  CONSTRAINT "historial_balones_campo_check" CHECK ((campo = ANY (ARRAY['balones_recibidos'::text, 'balones_perdidos'::text]))),
  CONSTRAINT "historial_balones_origen_check" CHECK ((origen = ANY (ARRAY['manual'::text, 'automatico'::text]))),
  CONSTRAINT "historial_balones_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."historial_balones"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."historial_cancelaciones" (
  "id"                    uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "sesion_id"             uuid,
  "horario_recurrente_id" uuid,
  "fecha_ocurrencia"      date,
  "equipo_id"             uuid,
  "cancha_id"             uuid,
  "accion"                text                     NOT NULL,
  "motivo"                text,
  "actor_id"              uuid,
  "fecha_hora"            timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "historial_cancelaciones_accion_check" CHECK ((accion = ANY (ARRAY['cancelada'::text, 'deshecha'::text]))),
  CONSTRAINT "historial_cancelaciones_motivo_check"
    CHECK
    ((((accion = 'cancelada'::text) AND (motivo = ANY (ARRAY['ausencia_entrenador'::text, 'faltan_jugadores'::text, 'problema_pabellon'::text, 'climatologia_adversa'::text,
    'material_insuficiente'::text, 'otros'::text]))) OR ((accion = 'deshecha'::text) AND (motivo = ANY (ARRAY['ya_no_aplica_motivo'::text, 'cancelado_por_error'::text]))))),
  CONSTRAINT "historial_cancelaciones_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."historial_cancelaciones"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."historial_intentos_acceso_bloqueado" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "email"      text                     NOT NULL,
  "perfil_id"  uuid,
  "tipo"       text                     NOT NULL,
  "fecha_hora" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "historial_intentos_acceso_bloqueado_pkey" PRIMARY KEY (id),
  CONSTRAINT "historial_intentos_acceso_bloqueado_tipo_check" CHECK ((tipo = ANY (ARRAY['login'::text, 'recuperacion_contrasena'::text])))
);

ALTER TABLE "public"."historial_intentos_acceso_bloqueado"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."historial_reasignaciones" (
  "id"                     uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "sesion_id"              uuid,
  "equipo_id"              uuid,
  "entrenador_anterior_id" uuid,
  "entrenador_nuevo_id"    uuid,
  "reasignado_por"         uuid,
  "fecha_hora"             timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "historial_reasignaciones_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."historial_reasignaciones"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."horarios_ocurrencias_canceladas" (
  "horario_recurrente_id" uuid                     NOT NULL,
  "fecha"                 date                     NOT NULL,
  "motivo"                text                     NOT NULL,
  "cancelado_por"         uuid,
  "fecha_hora"            timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "horarios_ocurrencias_canceladas_motivo_check"
    CHECK
    ((motivo = ANY (ARRAY['ausencia_entrenador'::text, 'faltan_jugadores'::text, 'problema_pabellon'::text, 'climatologia_adversa'::text, 'material_insuficiente'::text,
    'otros'::text]))),
  CONSTRAINT "horarios_ocurrencias_canceladas_pkey" PRIMARY KEY (horario_recurrente_id, fecha)
);

ALTER TABLE "public"."horarios_ocurrencias_canceladas"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."horarios_recurrentes" (
  "id"                     uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "equipo_id"              uuid                     NOT NULL,
  "cancha_id"              uuid                     NOT NULL,
  "entrenador_habitual_id" uuid,
  "dia_semana"             integer                  NOT NULL,
  "hora_inicio"            time without time zone   NOT NULL,
  "vigente_desde"          date                     NOT NULL DEFAULT CURRENT_DATE,
  "vigente_hasta"          date,
  "created_at"             timestamp with time zone NOT NULL DEFAULT now(),
  "duracion_minutos"       integer                  NOT NULL DEFAULT 90,
  CONSTRAINT "horarios_recurrentes_dia_semana_check" CHECK (((dia_semana >= 0) AND (dia_semana <= 6))),
  CONSTRAINT "horarios_recurrentes_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."horarios_recurrentes"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."incidencias" (
  "id"            uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "sesion_id"     uuid,
  "partido_id"    uuid,
  "tipo"          text                     NOT NULL,
  "descripcion"   text,
  "foto_url"      text,
  "estado"        text                     NOT NULL DEFAULT 'abierta'::text,
  "reportado_por" uuid,
  "fecha_hora"    timestamp with time zone NOT NULL DEFAULT now(),
  "pabellon_id"   uuid,
  "cancha_id"     uuid,
  "foto_error"    text,
  "resuelta_en"   timestamp with time zone,
  "resuelta_por"  uuid,
  CONSTRAINT "incidencia_max_un_origen" CHECK ((NOT ((sesion_id IS NOT NULL) AND (partido_id IS NOT NULL)))),
  CONSTRAINT "incidencia_tiene_ubicacion" CHECK (((sesion_id IS NOT NULL) OR (partido_id IS NOT NULL) OR (pabellon_id IS NOT NULL))),
  CONSTRAINT "incidencias_estado_check" CHECK ((estado = ANY (ARRAY['abierta'::text, 'resuelta'::text]))),
  CONSTRAINT "incidencias_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."incidencias"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."pabellones" (
  "id"         uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "nombre"     text                     NOT NULL,
  "direccion"  text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "pabellones_pkey" PRIMARY KEY (id)
);

ALTER TABLE "public"."pabellones"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."partidos" (
  "id"                   uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "equipo_id"            uuid                     NOT NULL,
  "cancha_id"            uuid                     NOT NULL,
  "rival"                text                     NOT NULL,
  "fecha_hora"           timestamp with time zone NOT NULL,
  "entrenador_id"        uuid,
  "balones_entregados"   integer,
  "todos_devueltos"      boolean,
  "balones_no_devueltos" integer                  NOT NULL DEFAULT 0,
  "estado"               text                     NOT NULL DEFAULT 'pendiente'::text,
  "created_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"           timestamp with time zone NOT NULL DEFAULT now(),
  "tipo_balon"           text                     NOT NULL DEFAULT 'v4000'::text,
  CONSTRAINT "partidos_estado_check" CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_curso'::text, 'finalizado'::text]))),
  CONSTRAINT "partidos_pkey" PRIMARY KEY (id),
  CONSTRAINT "partidos_tipo_balon_check" CHECK ((tipo_balon = ANY (ARRAY['v4000'::text, 'v5000'::text])))
);

ALTER TABLE "public"."partidos"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."perfiles" (
  "id"         uuid                     NOT NULL,
  "nombre"     text                     NOT NULL,
  "email"      text                     NOT NULL,
  "rol"        text                     NOT NULL DEFAULT 'entrenador'::text,
  "activo"     boolean                  NOT NULL DEFAULT true,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "perfiles_nombre_unico" UNIQUE (nombre),
  CONSTRAINT "perfiles_pkey" PRIMARY KEY (id),
  CONSTRAINT "perfiles_rol_check" CHECK ((rol = ANY (ARRAY['admin'::text, 'entrenador'::text])))
);

ALTER TABLE "public"."perfiles"
  ENABLE ROW LEVEL SECURITY;

CREATE TABLE "public"."sesiones" (
  "id"                           uuid                     NOT NULL DEFAULT gen_random_uuid(),
  "horario_recurrente_id"        uuid,
  "equipo_id"                    uuid                     NOT NULL,
  "cancha_id"                    uuid                     NOT NULL,
  "entrenador_asignado_id"       uuid,
  "entrenador_real_id"           uuid,
  "fecha_hora"                   timestamp with time zone NOT NULL,
  "modificada"                   boolean                  NOT NULL DEFAULT false,
  "balones_recibidos"            integer,
  "balones_perdidos"             integer                  NOT NULL DEFAULT 0,
  "observaciones"                text,
  "estado"                       text                     NOT NULL DEFAULT 'pendiente'::text,
  "created_at"                   timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at"                   timestamp with time zone NOT NULL DEFAULT now(),
  "balones_recibidos_confirmado" boolean                  NOT NULL DEFAULT false,
  "nota_horario_real"            text,
  "conflicto_aviso"              text,
  "duracion_minutos"             integer,
  "tipo_balon"                   text                     NOT NULL DEFAULT 'v4000'::text,
  "motivo_cancelacion"           text,
  CONSTRAINT "sesiones_estado_check" CHECK ((estado = ANY (ARRAY['pendiente'::text, 'en_curso'::text, 'finalizada'::text, 'cancelada'::text]))),
  CONSTRAINT "sesiones_horario_fecha_unica" UNIQUE (horario_recurrente_id, fecha_hora),
  CONSTRAINT "sesiones_motivo_cancelacion_check"
    CHECK
    (((motivo_cancelacion IS NULL) OR (motivo_cancelacion = ANY (ARRAY['ausencia_entrenador'::text, 'faltan_jugadores'::text, 'problema_pabellon'::text,
    'climatologia_adversa'::text, 'material_insuficiente'::text, 'otros'::text])))),
  CONSTRAINT "sesiones_pkey" PRIMARY KEY (id),
  CONSTRAINT "sesiones_tipo_balon_check" CHECK ((tipo_balon = ANY (ARRAY['v4000'::text, 'v5000'::text])))
);

ALTER TABLE "public"."sesiones"
  ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.actualizar_balones_automatico (
  p_sesion_id uuid,
  p_valor     integer
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_asignado uuid;
  v_real uuid;
begin
  select entrenador_asignado_id, entrenador_real_id
    into v_asignado, v_real
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if not (es_admin() or coalesce(v_asignado = auth.uid(), false) or coalesce(v_real = auth.uid(), false)) then
    raise exception 'No tienes permiso sobre esta sesión';
  end if;

  perform set_config('app.origen_cambio', 'automatico', true);

  update sesiones
     set balones_recibidos = p_valor
   where id = p_sesion_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.balones_disponibles_cancha (
  p_cancha_id  uuid,
  p_tipo_balon text DEFAULT 'v4000'::text
)
  RETURNS integer
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select
    case when p_tipo_balon = 'v5000' then c.balones_v5000 else c.balones_v4000 end
    - coalesce((
        select sum(balones_perdidos) from sesiones
        where cancha_id = p_cancha_id and tipo_balon = p_tipo_balon
      ), 0)
    - coalesce((
        select sum(balones_no_devueltos) from partidos
        where cancha_id = p_cancha_id and tipo_balon = p_tipo_balon
      ), 0)
  from canchas c
  where c.id = p_cancha_id;
$function$;

CREATE OR REPLACE FUNCTION public.borrar_entrenamiento_puntual (
  p_sesion_id uuid
)
  RETURNS TABLE (
    incidencia_id uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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

  perform set_config('app.origen_incidencia', 'automatico', true);

  v_contexto_origen := coalesce(v_equipo_nombre, '—') || ' · ' || coalesce(v_pabellon_nombre, '') || ' ' || coalesce(v_cancha_nombre, '') || ' (entrenamiento)';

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

  delete from sesiones where id = p_sesion_id;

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
$function$;

CREATE OR REPLACE FUNCTION public.borrar_horario_recurrente (
  p_horario_id uuid
)
  RETURNS TABLE (
    incidencia_id uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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

  perform set_config('app.origen_incidencia', 'automatico', true);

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
$function$;

CREATE OR REPLACE FUNCTION public.cancelar_entrenamiento (
  p_sesion_id uuid,
  p_motivo    text
)
  RETURNS TABLE (
    incidencia_id uuid
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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

  select exists (
    select 1 from equipos
    where id = v_equipo_id
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = auth.uid(), false) or coalesce(v_entrenador_asignado = auth.uid(), false) or v_puede_cancelar) then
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
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, auth.uid());

  -- Marca las incidencias que se resuelvan a continuación como cierre
  -- automático (no manual desde /admin/incidencias) — ver
  -- registrar_resolucion_incidencia().
  perform set_config('app.origen_incidencia', 'automatico', true);

  return query
  update incidencias
     set estado = 'resuelta'
   where sesion_id = p_sesion_id
     and tipo = 'conflicto_horario'
     and estado = 'abierta'
  returning id;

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
$function$;

CREATE OR REPLACE FUNCTION public.cancelar_ocurrencia_horario (
  p_horario_id uuid,
  p_fecha      date,
  p_motivo     text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = auth.uid(), false)) then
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
  values (p_horario_id, p_fecha, p_motivo, auth.uid())
  on conflict (horario_recurrente_id, fecha)
  do update set motivo = excluded.motivo, cancelado_por = excluded.cancelado_por, fecha_hora = now();

  insert into historial_cancelaciones (horario_recurrente_id, fecha_ocurrencia, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'cancelada', p_motivo, auth.uid());
end;
$function$;

CREATE OR REPLACE FUNCTION public.comprobar_conflicto_al_generar_sesion()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
      auth.uid(),
      'abierta'
    );
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.comprobar_conflicto_horario (
  p_cancha_id        uuid,
  p_fecha_hora       timestamp with time zone,
  p_duracion_minutos integer                  DEFAULT 90
)
  RETURNS TABLE (
    sesion_id     uuid,
    equipo_nombre text,
    hora_texto    text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  with parametros as (
    select (p_fecha_hora at time zone 'Europe/Madrid')::date as fecha_local
  ),
  -- Ocurrencias candidatas de ayer, hoy y mañana (relativas a fecha_local):
  -- un horario recurrente que cruza la medianoche puede solaparse con la
  -- franja comprobada aunque su día de la semana no coincida con el de
  -- p_fecha_hora.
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
  -- todavía no tiene una sesión generada para esa fecha.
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
$function$;

CREATE OR REPLACE FUNCTION public.comprobar_reasignacion_sesion_planificada_hoy (
  p_horario_id                   uuid,
  p_nuevo_entrenador_habitual_id uuid
)
  RETURNS TABLE (
    sesion_id              uuid,
    entrenador_real_nombre text
  )
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  if not es_admin() then
    raise exception 'Solo un administrador puede consultar esto';
  end if;

  if not exists (select 1 from horarios_recurrentes where id = p_horario_id) then
    raise exception 'Horario planificado no encontrado';
  end if;

  -- Se llama ANTES de guardar el cambio de entrenador habitual: por eso el
  -- candidato a nuevo entrenador se pasa como parámetro
  -- (p_nuevo_entrenador_habitual_id) en vez de leerse de
  -- horarios_recurrentes, que en este momento todavía tiene el valor
  -- antiguo — así el cliente puede ofrecer una opción real de "cancelar, no
  -- guardar nada" sin haber tocado ya la planificación.
  --
  -- Devuelve una fila solo si la sesión de HOY de este horario ('pendiente'
  -- o 'en_curso', mientras su fecha_hora no se haya alcanzado todavía) ya
  -- fue reasignada manualmente (entrenador_real_id distinto de
  -- entrenador_asignado_id) a alguien que además es distinto del candidato
  -- a nuevo entrenador habitual — si coincide con él (caso A), no hace
  -- falta preguntar nada.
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
$function$;

CREATE OR REPLACE FUNCTION public.crear_entrenamiento_puntual (
  p_equipo_id         uuid,
  p_cancha_id         uuid,
  p_fecha_hora        timestamp with time zone,
  p_balones_recibidos integer,
  p_duracion_minutos  integer                  DEFAULT 90,
  p_tipo_balon        text                     DEFAULT 'v4000'::text
)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
    auth.uid(), auth.uid(),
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
  -- mañana (relativas a la fecha local): un horario que cruza la medianoche
  -- puede solaparse aunque su día de la semana no coincida con el de
  -- p_fecha_hora — ver bug #10.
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
      auth.uid(),
      'abierta'
    );
  end if;

  return v_nueva_sesion_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cuadrante_entrenamientos_puntuales (
  p_desde date,
  p_hasta date
)
  RETURNS TABLE (
    id                              uuid,
    fecha_hora                      timestamp with time zone,
    estado                          text,
    motivo_cancelacion              text,
    equipo_nombre                   text,
    equipo_tipo_liga                text,
    equipo_categoria                text,
    equipo_entrenador_principal_id  uuid,
    equipo_entrenador_secundario_id uuid,
    entrenador_principal_nombre     text,
    entrenador_real_id              uuid,
    pabellon_id                     uuid,
    pabellon_nombre                 text,
    cancha_id                       uuid,
    cancha_nombre                   text,
    duracion_minutos                integer
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
    c.nombre,
    s.duracion_minutos
  from sesiones s
  join equipos eq on eq.id = s.equipo_id
  join canchas c on c.id = s.cancha_id
  join pabellones p on p.id = c.pabellon_id
  left join perfiles ep on ep.id = eq.entrenador_principal_id
  where s.horario_recurrente_id is null
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
$function$;

CREATE OR REPLACE FUNCTION public.deshacer_cancelacion_entrenamiento (
  p_sesion_id uuid,
  p_motivo    text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or coalesce(v_entrenador_real = auth.uid(), false) or coalesce(v_entrenador_asignado = auth.uid(), false) or v_puede_cancelar) then
    raise exception 'No tienes permiso para deshacer la cancelación de esta sesión';
  end if;

  if v_estado_actual <> 'cancelada' then
    raise exception 'Esta sesión no está cancelada';
  end if;

  if sesion_sigue_en_conflicto(p_sesion_id) then
    raise exception 'Ya no se puede deshacer: otro entrenamiento ocupa ya ese hueco';
  end if;

  update sesiones
     set estado = 'pendiente',
         motivo_cancelacion = null
   where id = p_sesion_id;

  insert into historial_cancelaciones (sesion_id, horario_recurrente_id, equipo_id, cancha_id, accion, motivo, actor_id)
  values (p_sesion_id, v_horario_recurrente_id, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, auth.uid());
end;
$function$;

CREATE OR REPLACE FUNCTION public.deshacer_cancelacion_ocurrencia (
  p_horario_id uuid,
  p_fecha      date,
  p_motivo     text
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
      and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
  ) into v_puede_cancelar;

  if not (es_admin() or v_puede_cancelar or coalesce(v_entrenador_habitual_id = auth.uid(), false)) then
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
  values (p_horario_id, p_fecha, v_equipo_id, v_cancha_id, 'deshecha', p_motivo, auth.uid());
end;
$function$;

CREATE OR REPLACE FUNCTION public.entrenadores_activos()
  RETURNS TABLE (
    id     uuid,
    nombre text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select id, nombre
  from perfiles
  where rol = 'entrenador' and activo = true
  order by nombre;
$function$;

CREATE OR REPLACE FUNCTION public.es_admin()
  RETURNS boolean
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select exists (
    select 1 from perfiles
    where id = auth.uid() and rol = 'admin'
  );
$function$;

CREATE OR REPLACE FUNCTION public.estadisticas_entrenadores (
  p_desde     date,
  p_hasta     date,
  p_tipo_liga text DEFAULT NULL::text
)
  RETURNS TABLE (
    entrenador_id        uuid,
    nombre               text,
    sesiones_esperadas   bigint,
    sesiones_registradas bigint,
    balones_perdidos     bigint,
    reasignaciones       bigint
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.gestionar_nuevo_usuario()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
begin
  insert into public.perfiles (id, nombre, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', new.email), new.email);
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.nombres_perfiles (
  p_ids uuid[]
)
  RETURNS TABLE (
    id     uuid,
    nombre text
  )
  LANGUAGE sql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
  select id, nombre
  from perfiles
  where id = any(p_ids);
$function$;

CREATE OR REPLACE FUNCTION public.puede_reportar_incidencia (
  p_sesion_id  uuid,
  p_partido_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_equipo_id uuid;
  v_asignado uuid;
  v_real uuid;
  v_entrenador_partido uuid;
  v_pertenece_equipo boolean;
begin
  if es_admin() then
    return true;
  end if;

  if p_sesion_id is not null then
    select equipo_id, entrenador_asignado_id, entrenador_real_id
      into v_equipo_id, v_asignado, v_real
      from sesiones
     where id = p_sesion_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
    ) into v_pertenece_equipo;

    return coalesce(v_asignado = auth.uid(), false) or coalesce(v_real = auth.uid(), false) or v_pertenece_equipo;
  end if;

  if p_partido_id is not null then
    select equipo_id, entrenador_id
      into v_equipo_id, v_entrenador_partido
      from partidos
     where id = p_partido_id;

    if not found then
      return false;
    end if;

    select exists (
      select 1 from equipos
      where id = v_equipo_id
        and (entrenador_principal_id = auth.uid() or entrenador_secundario_id = auth.uid())
    ) into v_pertenece_equipo;

    return coalesce(v_entrenador_partido = auth.uid(), false) or v_pertenece_equipo;
  end if;

  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.reasignar_sesion (
  p_sesion_id           uuid,
  p_nuevo_entrenador_id uuid
)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_asignado uuid;
  v_real uuid;
  v_estado text;
  v_equipo_id uuid;
  v_es_segundo boolean;
begin
  select entrenador_asignado_id, entrenador_real_id, estado, equipo_id
    into v_asignado, v_real, v_estado, v_equipo_id
    from sesiones
   where id = p_sesion_id;

  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  if v_estado = 'cancelada' then
    raise exception 'No se puede reasignar un entrenamiento cancelado';
  end if;

  select exists (
    select 1 from equipos where id = v_equipo_id and entrenador_secundario_id = auth.uid()
  ) into v_es_segundo;

  if not (es_admin() or coalesce(v_asignado = auth.uid(), false) or coalesce(v_real = auth.uid(), false) or v_es_segundo) then
    raise exception 'No tienes permiso para reasignar esta sesión';
  end if;

  update sesiones
     set entrenador_real_id = p_nuevo_entrenador_id,
         estado = case when v_estado = 'finalizada' then v_estado else 'pendiente' end,
         balones_recibidos_confirmado = case when v_estado = 'finalizada' then balones_recibidos_confirmado else false end
   where id = p_sesion_id;

  if v_real is distinct from p_nuevo_entrenador_id then
    insert into historial_reasignaciones (sesion_id, equipo_id, entrenador_anterior_id, entrenador_nuevo_id, reasignado_por)
    values (p_sesion_id, v_equipo_id, v_real, p_nuevo_entrenador_id, auth.uid());
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.registrar_cambio_balones()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_origen text := coalesce(current_setting('app.origen_cambio', true), 'manual');
  v_usuario uuid := case when v_origen = 'automatico' then null else auth.uid() end;
begin
  if new.balones_recibidos is distinct from old.balones_recibidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_recibidos', old.balones_recibidos, new.balones_recibidos, v_usuario, v_origen);
  end if;

  if new.balones_perdidos is distinct from old.balones_perdidos then
    insert into historial_balones (sesion_id, campo, valor_anterior, valor_nuevo, cambiado_por, origen)
    values (new.id, 'balones_perdidos', old.balones_perdidos, new.balones_perdidos, v_usuario, v_origen);
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.registrar_resolucion_incidencia()
  RETURNS TRIGGER
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
declare
  v_origen text := coalesce(current_setting('app.origen_incidencia', true), 'manual');
begin
  if new.estado = 'resuelta' and old.estado is distinct from 'resuelta' then
    new.resuelta_en := now();
    new.resuelta_por := case when v_origen = 'automatico' then null else auth.uid() end;
  elsif new.estado is distinct from 'resuelta' and old.estado = 'resuelta' then
    new.resuelta_en := null;
    new.resuelta_por := null;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.sesion_sigue_en_conflicto (
  p_sesion_id uuid
)
  RETURNS boolean
  LANGUAGE plpgsql
  STABLE
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.sincronizar_entrenador_sesion_planificada_hoy (
  p_horario_id            uuid,
  p_deshacer_reasignacion boolean DEFAULT false
)
  RETURNS TABLE (
    sesion_id               uuid,
    entrenador_anterior_id  uuid,
    entrenador_nuevo_nombre text,
    equipo_nombre           text,
    pabellon_nombre         text,
    cancha_nombre           text,
    fecha_hora              timestamp with time zone
  )
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'public'
  AS $function$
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
$function$;

ALTER TABLE "public"."historial_cancelaciones"
  ADD CONSTRAINT "historial_cancelaciones_cancha_id_fkey" FOREIGN KEY (cancha_id) REFERENCES public.canchas(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_cancelaciones"
  ADD CONSTRAINT "historial_cancelaciones_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_reasignaciones"
  ADD CONSTRAINT "historial_reasignaciones_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE SET NULL;

ALTER TABLE "public"."horarios_recurrentes"
  ADD CONSTRAINT "horarios_recurrentes_cancha_id_fkey" FOREIGN KEY (cancha_id) REFERENCES public.canchas(id) ON DELETE RESTRICT;

ALTER TABLE "public"."horarios_recurrentes"
  ADD CONSTRAINT "horarios_recurrentes_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE RESTRICT;

ALTER TABLE "public"."historial_cancelaciones"
  ADD CONSTRAINT "historial_cancelaciones_horario_recurrente_id_fkey" FOREIGN KEY (horario_recurrente_id) REFERENCES public.horarios_recurrentes(id) ON DELETE SET NULL;

ALTER TABLE "public"."horarios_ocurrencias_canceladas"
  ADD CONSTRAINT "horarios_ocurrencias_canceladas_horario_recurrente_id_fkey" FOREIGN KEY (horario_recurrente_id) REFERENCES public.horarios_recurrentes(id) ON DELETE CASCADE;

ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_cancha_id_fkey" FOREIGN KEY (cancha_id) REFERENCES public.canchas(id) ON DELETE SET NULL;

ALTER TABLE "public"."canchas"
  ADD CONSTRAINT "canchas_pabellon_id_fkey" FOREIGN KEY (pabellon_id) REFERENCES public.pabellones(id) ON DELETE CASCADE;

ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_pabellon_id_fkey" FOREIGN KEY (pabellon_id) REFERENCES public.pabellones(id) ON DELETE SET NULL;

ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_cancha_id_fkey" FOREIGN KEY (cancha_id) REFERENCES public.canchas(id) ON DELETE RESTRICT;

ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE RESTRICT;

ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_partido_id_fkey" FOREIGN KEY (partido_id) REFERENCES public.partidos(id) ON DELETE CASCADE;

ALTER TABLE "public"."perfiles"
  ADD CONSTRAINT "perfiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."equipos"
  ADD CONSTRAINT "equipos_entrenador_principal_id_fkey" FOREIGN KEY (entrenador_principal_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."equipos"
  ADD CONSTRAINT "equipos_entrenador_secundario_id_fkey" FOREIGN KEY (entrenador_secundario_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_balones"
  ADD CONSTRAINT "historial_balones_cambiado_por_fkey" FOREIGN KEY (cambiado_por) REFERENCES public.perfiles(id);

ALTER TABLE "public"."historial_cancelaciones"
  ADD CONSTRAINT "historial_cancelaciones_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_intentos_acceso_bloqueado"
  ADD CONSTRAINT "historial_intentos_acceso_bloqueado_perfil_id_fkey" FOREIGN KEY (perfil_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_reasignaciones"
  ADD CONSTRAINT "historial_reasignaciones_entrenador_anterior_id_fkey" FOREIGN KEY (entrenador_anterior_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_reasignaciones"
  ADD CONSTRAINT "historial_reasignaciones_entrenador_nuevo_id_fkey" FOREIGN KEY (entrenador_nuevo_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_reasignaciones"
  ADD CONSTRAINT "historial_reasignaciones_reasignado_por_fkey" FOREIGN KEY (reasignado_por) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."horarios_ocurrencias_canceladas"
  ADD CONSTRAINT "horarios_ocurrencias_canceladas_cancelado_por_fkey" FOREIGN KEY (cancelado_por) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."horarios_recurrentes"
  ADD CONSTRAINT "horarios_recurrentes_entrenador_habitual_id_fkey" FOREIGN KEY (entrenador_habitual_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_reportado_por_fkey" FOREIGN KEY (reportado_por) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_resuelta_por_fkey" FOREIGN KEY (resuelta_por) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."partidos"
  ADD CONSTRAINT "partidos_entrenador_id_fkey" FOREIGN KEY (entrenador_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_cancha_id_fkey" FOREIGN KEY (cancha_id) REFERENCES public.canchas(id) ON DELETE RESTRICT;

ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_entrenador_asignado_id_fkey" FOREIGN KEY (entrenador_asignado_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_entrenador_real_id_fkey" FOREIGN KEY (entrenador_real_id) REFERENCES public.perfiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_equipo_id_fkey" FOREIGN KEY (equipo_id) REFERENCES public.equipos(id) ON DELETE RESTRICT;

ALTER TABLE "public"."sesiones"
  ADD CONSTRAINT "sesiones_horario_recurrente_id_fkey" FOREIGN KEY (horario_recurrente_id) REFERENCES public.horarios_recurrentes(id) ON DELETE SET NULL;

ALTER TABLE "public"."historial_balones"
  ADD CONSTRAINT "historial_balones_sesion_id_fkey" FOREIGN KEY (sesion_id) REFERENCES public.sesiones(id) ON DELETE CASCADE;

ALTER TABLE "public"."historial_cancelaciones"
  ADD CONSTRAINT "historial_cancelaciones_sesion_id_fkey" FOREIGN KEY (sesion_id) REFERENCES public.sesiones(id) ON DELETE CASCADE;

ALTER TABLE "public"."historial_reasignaciones"
  ADD CONSTRAINT "historial_reasignaciones_sesion_id_fkey" FOREIGN KEY (sesion_id) REFERENCES public.sesiones(id) ON DELETE CASCADE;

ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_sesion_id_fkey" FOREIGN KEY (sesion_id) REFERENCES public.sesiones(id) ON DELETE CASCADE;

CREATE TRIGGER al_crear_usuario
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.gestionar_nuevo_usuario();

CREATE TRIGGER al_cambiar_estado_incidencia
  BEFORE UPDATE ON public.incidencias
  FOR EACH ROW
  WHEN ((new.estado IS DISTINCT FROM old.estado))
  EXECUTE FUNCTION public.registrar_resolucion_incidencia();

CREATE TRIGGER al_cambiar_balones
  AFTER UPDATE ON public.sesiones
  FOR EACH ROW
  EXECUTE FUNCTION public.registrar_cambio_balones();

CREATE TRIGGER al_generar_sesion_recurrente_comprobar_conflicto
  AFTER INSERT ON public.sesiones
  FOR EACH ROW
  WHEN ((new.horario_recurrente_id IS NOT NULL))
  EXECUTE FUNCTION public.comprobar_conflicto_al_generar_sesion();

CREATE POLICY "Lectura para autenticados" ON "public"."canchas"
  FOR SELECT
  TO PUBLIC
  USING ((auth.role() = 'authenticated'::text));

CREATE POLICY "Solo admin gestiona canchas" ON "public"."canchas"
  FOR ALL
  TO PUBLIC
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

CREATE POLICY "Lectura para autenticados" ON "public"."equipos"
  FOR SELECT
  TO PUBLIC
  USING ((auth.role() = 'authenticated'::text));

CREATE POLICY "Solo admin gestiona equipos" ON "public"."equipos"
  FOR ALL
  TO PUBLIC
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

CREATE POLICY "Solo admin ve el historial de balones" ON "public"."historial_balones"
  FOR SELECT
  TO PUBLIC
  USING (public.es_admin());

CREATE POLICY "Solo admin ve el historial de cancelaciones" ON "public"."historial_cancelaciones"
  FOR SELECT
  TO PUBLIC
  USING (public.es_admin());

CREATE POLICY "Solo admin ve el historial de intentos de acceso bloqueado" ON "public"."historial_intentos_acceso_bloqueado"
  FOR SELECT
  TO PUBLIC
  USING (public.es_admin());

CREATE POLICY "Solo admin ve el historial de reasignaciones" ON "public"."historial_reasignaciones"
  FOR SELECT
  TO PUBLIC
  USING (public.es_admin());

CREATE POLICY "Lectura para autenticados" ON "public"."horarios_ocurrencias_canceladas"
  FOR SELECT
  TO PUBLIC
  USING ((auth.role() = 'authenticated'::text));

CREATE POLICY "Lectura para autenticados" ON "public"."horarios_recurrentes"
  FOR SELECT
  TO PUBLIC
  USING ((auth.role() = 'authenticated'::text));

CREATE POLICY "Solo admin gestiona horarios" ON "public"."horarios_recurrentes"
  FOR ALL
  TO PUBLIC
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

CREATE POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."incidencias"
  FOR INSERT
  TO PUBLIC
  WITH CHECK (((auth.role() = 'authenticated'::text) AND (reportado_por = auth.uid()) AND public.puede_reportar_incidencia(sesion_id, partido_id)));

CREATE POLICY "Solo admin actualiza o resuelve incidencias" ON "public"."incidencias"
  FOR UPDATE
  TO PUBLIC
  USING (public.es_admin());

CREATE POLICY "Ver incidencias propias o todas si admin" ON "public"."incidencias"
  FOR SELECT
  TO PUBLIC
  USING (((reportado_por = auth.uid()) OR public.es_admin()));

CREATE POLICY "Lectura para autenticados" ON "public"."pabellones"
  FOR SELECT
  TO PUBLIC
  USING ((auth.role() = 'authenticated'::text));

CREATE POLICY "Solo admin gestiona pabellones" ON "public"."pabellones"
  FOR ALL
  TO PUBLIC
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

CREATE POLICY "Entrenador actualiza su partido o admin todos" ON "public"."partidos"
  FOR UPDATE
  TO PUBLIC
  USING (((entrenador_id = auth.uid()) OR public.es_admin()));

CREATE POLICY "Entrenador ve sus partidos o admin ve todos" ON "public"."partidos"
  FOR SELECT
  TO PUBLIC
  USING (((entrenador_id = auth.uid()) OR public.es_admin()));

CREATE POLICY "Solo admin borra partidos" ON "public"."partidos"
  FOR DELETE
  TO PUBLIC
  USING (public.es_admin());

CREATE POLICY "Solo admin crea o borra partidos" ON "public"."partidos"
  FOR INSERT
  TO PUBLIC
  WITH CHECK (public.es_admin());

CREATE POLICY "Solo el admin gestiona perfiles" ON "public"."perfiles"
  FOR ALL
  TO PUBLIC
  USING (public.es_admin())
  WITH CHECK (public.es_admin());

CREATE POLICY "Ver el propio perfil o todos si admin" ON "public"."perfiles"
  FOR SELECT
  TO PUBLIC
  USING (((id = auth.uid()) OR public.es_admin()));

CREATE POLICY "Admin inserta cualquier sesión, entrenador solo las suyas" ON "public"."sesiones"
  FOR INSERT
  TO PUBLIC
  WITH CHECK ((public.es_admin() OR (entrenador_asignado_id = auth.uid())));

CREATE POLICY "Entrenador ve sus sesiones o admin ve todas" ON "public"."sesiones"
  FOR SELECT
  TO PUBLIC
  USING (((entrenador_asignado_id = auth.uid()) OR (entrenador_real_id = auth.uid()) OR public.es_admin()));

CREATE POLICY "Segundo entrenador ve las sesiones de su equipo" ON "public"."sesiones"
  FOR SELECT
  TO PUBLIC
  USING ((EXISTS ( SELECT 1
   FROM public.equipos eq
  WHERE ((eq.id = sesiones.equipo_id) AND (eq.entrenador_secundario_id = auth.uid())))));

CREATE POLICY "Solo admin borra sesiones" ON "public"."sesiones"
  FOR DELETE
  TO PUBLIC
  USING (public.es_admin());

CREATE POLICY "Solo quien lleva la sesión ahora mismo puede editarla" ON "public"."sesiones"
  FOR UPDATE
  TO PUBLIC
  USING (((entrenador_real_id = auth.uid()) OR public.es_admin()))
  WITH CHECK (((entrenador_real_id = auth.uid()) OR public.es_admin()));

CREATE POLICY "Autenticados pueden subir fotos de incidencias" ON "storage"."objects"
  FOR INSERT
  TO PUBLIC
  WITH CHECK (((bucket_id = 'incidencias'::text) AND (auth.role() = 'authenticated'::text)));

CREATE POLICY "Cualquiera puede ver fotos de incidencias" ON "storage"."objects"
  FOR SELECT
  TO PUBLIC
  USING ((bucket_id = 'incidencias'::text));

GRANT EXECUTE ON FUNCTION "public"."actualizar_balones_automatico"(uuid, integer) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."balones_disponibles_cancha"(uuid, text) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."borrar_entrenamiento_puntual"(uuid) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."borrar_horario_recurrente"(uuid) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."cancelar_entrenamiento"(uuid, text) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."cancelar_ocurrencia_horario"(uuid, date, text) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."comprobar_conflicto_al_generar_sesion"() TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."comprobar_conflicto_horario"(uuid, timestamp WITH time zone, integer) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."comprobar_reasignacion_sesion_planificada_hoy"(uuid, uuid) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE
  ON FUNCTION "public"."crear_entrenamiento_puntual"(uuid, uuid, timestamp WITH time zone, integer, integer, text)
  TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."cuadrante_entrenamientos_puntuales"(date, date) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."deshacer_cancelacion_entrenamiento"(uuid, text) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."deshacer_cancelacion_ocurrencia"(uuid, date, text) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."entrenadores_activos"() TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."es_admin"() TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."estadisticas_entrenadores"(date, date, text) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."gestionar_nuevo_usuario"() TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."nombres_perfiles"(uuid[]) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."puede_reportar_incidencia"(uuid, uuid) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."reasignar_sesion"(uuid, uuid) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."registrar_cambio_balones"() TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."registrar_resolucion_incidencia"() TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."sesion_sigue_en_conflicto"(uuid) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT EXECUTE ON FUNCTION "public"."sincronizar_entrenador_sesion_planificada_hoy"(uuid, boolean) TO PUBLIC, "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."canchas" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."equipos" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."historial_balones" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."historial_cancelaciones" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
  ON TABLE "public"."historial_intentos_acceso_bloqueado"
  TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."historial_reasignaciones" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
  ON TABLE "public"."horarios_ocurrencias_canceladas"
  TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."horarios_recurrentes" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."incidencias" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."pabellones" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."partidos" TO "anon", "authenticated", "postgres", "service_role";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."perfiles" TO "anon", "authenticated", "postgres", "service_role";

REVOKE ALL ("balones_perdidos") ON TABLE "public"."sesiones" FROM "anon";

GRANT UPDATE ("balones_perdidos") ON TABLE "public"."sesiones" TO "anon";

REVOKE ALL ("balones_recibidos_confirmado") ON TABLE "public"."sesiones" FROM "anon";

GRANT UPDATE ("balones_recibidos_confirmado") ON TABLE "public"."sesiones" TO "anon";

REVOKE ALL ("balones_recibidos") ON TABLE "public"."sesiones" FROM "anon";

GRANT UPDATE ("balones_recibidos") ON TABLE "public"."sesiones" TO "anon";

REVOKE ALL ("estado") ON TABLE "public"."sesiones" FROM "anon";

GRANT UPDATE ("estado") ON TABLE "public"."sesiones" TO "anon";

REVOKE ALL ("nota_horario_real") ON TABLE "public"."sesiones" FROM "anon";

GRANT UPDATE ("nota_horario_real") ON TABLE "public"."sesiones" TO "anon";

REVOKE ALL ON TABLE "public"."sesiones" FROM "anon";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."sesiones" TO "anon";

REVOKE ALL ("balones_perdidos") ON TABLE "public"."sesiones" FROM "authenticated";

GRANT UPDATE ("balones_perdidos") ON TABLE "public"."sesiones" TO "authenticated";

REVOKE ALL ("balones_recibidos_confirmado") ON TABLE "public"."sesiones" FROM "authenticated";

GRANT UPDATE ("balones_recibidos_confirmado") ON TABLE "public"."sesiones" TO "authenticated";

REVOKE ALL ("balones_recibidos") ON TABLE "public"."sesiones" FROM "authenticated";

GRANT UPDATE ("balones_recibidos") ON TABLE "public"."sesiones" TO "authenticated";

REVOKE ALL ("estado") ON TABLE "public"."sesiones" FROM "authenticated";

GRANT UPDATE ("estado") ON TABLE "public"."sesiones" TO "authenticated";

REVOKE ALL ("nota_horario_real") ON TABLE "public"."sesiones" FROM "authenticated";

GRANT UPDATE ("nota_horario_real") ON TABLE "public"."sesiones" TO "authenticated";

REVOKE ALL ON TABLE "public"."sesiones" FROM "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE ON TABLE "public"."sesiones" TO "authenticated";

GRANT DELETE, INSERT, MAINTAIN, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE ON TABLE "public"."sesiones" TO "postgres", "service_role";

