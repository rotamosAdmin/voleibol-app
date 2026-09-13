-- Up Migration

-- Techdebt #247 (Fase 1 del análisis funcional #239): separa `perfiles`
-- (que mezclaba persona + usuario + un único rol) en tres conceptos:
-- `personas` (datos propios: nombre, fecha de nacimiento...), `usuarios`
-- (credenciales de acceso — no toda persona tiene por qué tenerlas) y
-- `persona_roles` (la relación de una persona con el club, catalogada,
-- permitiendo que una misma persona acumule varios roles simultáneos sin
-- duplicarse). admin y entrenador siguen funcionando exactamente igual tras
-- esta migración (mismo login, mismos permisos) — no cambia comportamiento
-- visible para ellos. director_tecnico/tesorero/responsable_material quedan
-- catalogados como roles asignables, sin usuario/login propio todavía.

-- El rename de tabla conserva automáticamente el id, las 16 FKs existentes
-- hacia perfiles.id (incluidas las dos ON DELETE CASCADE de
-- sesiones_autenticacion/tokens_credencial, críticas para no invalidar
-- sesiones activas), los índices, constraints y policies RLS — todo sigue
-- apuntando al mismo OID de tabla, solo cambia el nombre visible.
ALTER TABLE "public"."perfiles" RENAME TO "usuarios";
ALTER TABLE "public"."usuarios" RENAME CONSTRAINT "perfiles_pkey" TO "usuarios_pkey";
ALTER INDEX "public"."perfiles_email_unico" RENAME TO "usuarios_email_unico";
ALTER POLICY "Solo el admin gestiona perfiles" ON "public"."usuarios" RENAME TO "Solo el admin gestiona usuarios";
ALTER POLICY "Ver el propio perfil o todos si admin" ON "public"."usuarios" RENAME TO "Ver el propio usuario o todos si admin";

CREATE TABLE "public"."personas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "nombre" "text" NOT NULL,
    "fecha_nacimiento" "date",
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "personas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "personas_nombre_unico" UNIQUE ("nombre"),
    CONSTRAINT "personas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT
);
ALTER TABLE "public"."personas" OWNER TO "postgres";
CREATE INDEX "idx_personas_club_id" ON "public"."personas" USING "btree" ("club_id");

-- Backfill: una persona por cada usuario existente hoy, conservando nombre y
-- club_id. nombre ya era único en perfiles (perfiles_nombre_unico), así que
-- sirve para enlazar cada usuario con "su" persona recién creada sin
-- necesitar una columna puente.
INSERT INTO "public"."personas" ("nombre", "club_id")
SELECT "nombre", "club_id" FROM "public"."usuarios";

ALTER TABLE "public"."usuarios" ADD COLUMN "persona_id" "uuid";

UPDATE "public"."usuarios" AS "u"
   SET "persona_id" = "p"."id"
  FROM "public"."personas" AS "p"
 WHERE "p"."nombre" = "u"."nombre";

ALTER TABLE "public"."usuarios" ALTER COLUMN "persona_id" SET NOT NULL;
ALTER TABLE "public"."usuarios"
    ADD CONSTRAINT "usuarios_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE;
CREATE INDEX "idx_usuarios_persona_id" ON "public"."usuarios" USING "btree" ("persona_id");

CREATE TABLE "public"."persona_roles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "persona_id" "uuid" NOT NULL,
    "rol" "text" NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "persona_roles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "persona_roles_rol_check" CHECK (("rol" = ANY (ARRAY['admin'::"text", 'director_tecnico'::"text", 'tesorero'::"text", 'responsable_material'::"text", 'entrenador'::"text", 'familia'::"text", 'jugador'::"text"]))),
    CONSTRAINT "persona_roles_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE CASCADE,
    CONSTRAINT "persona_roles_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "persona_roles_persona_rol_club_unico" UNIQUE ("persona_id", "rol", "club_id")
);
ALTER TABLE "public"."persona_roles" OWNER TO "postgres";
CREATE INDEX "idx_persona_roles_persona_id" ON "public"."persona_roles" USING "btree" ("persona_id");

-- Backfill: cada usuario existente (rol admin/entrenador) genera una fila de
-- persona_roles con su club_id de hoy.
INSERT INTO "public"."persona_roles" ("persona_id", "rol", "club_id")
SELECT "persona_id", "rol", "club_id" FROM "public"."usuarios";

-- usuarios se queda solo con credenciales de acceso: id, persona_id, email,
-- password_hash, activo, created_at. DROP COLUMN se lleva por delante en
-- cascada perfiles_nombre_unico, perfiles_rol_check, perfiles_club_id_fkey e
-- idx_perfiles_club_id (constraints/índice de una sola columna, ligados a la
-- columna que desaparece).
ALTER TABLE "public"."usuarios" DROP COLUMN "nombre";
ALTER TABLE "public"."usuarios" DROP COLUMN "rol";
ALTER TABLE "public"."usuarios" DROP COLUMN "club_id";

-- perfil_id -> usuario_id: las 3 tablas auxiliares de identidad que
-- referenciaban perfiles.id con esa columna ahora referencian usuarios.id.
ALTER TABLE "public"."sesiones_autenticacion" RENAME COLUMN "perfil_id" TO "usuario_id";
ALTER TABLE "public"."tokens_credencial" RENAME COLUMN "perfil_id" TO "usuario_id";
ALTER TABLE "public"."historial_intentos_acceso_bloqueado" RENAME COLUMN "perfil_id" TO "usuario_id";

-- RLS decorativa para las dos tablas nuevas (igual que el resto del schema,
-- lib/db/ es quien manda de verdad hoy — ver docs/DATABASE.md).
CREATE POLICY "Solo el admin gestiona personas" ON "public"."personas" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Ver la propia persona o todas si admin" ON "public"."personas" FOR SELECT USING (("public"."es_admin"()) OR (EXISTS ( SELECT 1 FROM "public"."usuarios" WHERE (("usuarios"."persona_id" = "personas"."id") AND ("usuarios"."id" = "public"."app_current_user_id"())))));

CREATE POLICY "Solo el admin gestiona persona_roles" ON "public"."persona_roles" USING ("public"."es_admin"()) WITH CHECK ("public"."es_admin"());
CREATE POLICY "Ver los propios roles o todos si admin" ON "public"."persona_roles" FOR SELECT USING (("public"."es_admin"()) OR (EXISTS ( SELECT 1 FROM "public"."usuarios" WHERE (("usuarios"."persona_id" = "persona_roles"."persona_id") AND ("usuarios"."id" = "public"."app_current_user_id"())))));

ALTER TABLE "public"."personas" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."persona_roles" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE "public"."personas" TO "anon";
GRANT ALL ON TABLE "public"."personas" TO "authenticated";
GRANT ALL ON TABLE "public"."personas" TO "service_role";
GRANT ALL ON TABLE "public"."persona_roles" TO "anon";
GRANT ALL ON TABLE "public"."persona_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."persona_roles" TO "service_role";

-- Funciones: las 7 que leían perfiles/rol se reescriben contra el nuevo
-- modelo, preservando exactamente el mismo comportamiento observable para
-- admin/entrenador.
CREATE OR REPLACE FUNCTION "public"."es_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1
    from usuarios u
    join persona_roles pr on pr.persona_id = u.persona_id
    where u.id = app_current_user_id() and pr.rol = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION "public"."entrenadores_activos"() RETURNS TABLE("id" "uuid", "nombre" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select u.id, p.nombre
  from usuarios u
  join personas p on p.id = u.persona_id
  join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
  where u.activo = true
  order by p.nombre;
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
    u.id,
    p.nombre,
    coalesce(esperadas.total, 0),
    coalesce(registradas.total, 0),
    coalesce(perdidos.total, 0),
    coalesce(reasigna.total, 0)
  from usuarios u
  join personas p on p.id = u.persona_id
  join persona_roles pr on pr.persona_id = p.id and pr.rol = 'entrenador'
  left join esperadas on esperadas.entrenador_id = u.id
  left join registradas on registradas.entrenador_id = u.id
  left join perdidos on perdidos.entrenador_id = u.id
  left join reasigna on reasigna.entrenador_id = u.id
  order by p.nombre;
end;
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
  join usuarios u on u.id = s.entrenador_real_id
  join personas p on p.id = u.persona_id
  where s.horario_planificado_id = p_horario_id
    and s.estado in ('pendiente', 'en_curso')
    and now() < s.fecha_hora
    and (s.fecha_hora at time zone 'Europe/Madrid')::date = (now() at time zone 'Europe/Madrid')::date
    and s.entrenador_real_id is distinct from s.entrenador_asignado_id
    and s.entrenador_real_id is distinct from p_nuevo_entrenador_habitual_id;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
  left join usuarios epu on epu.id = eq.entrenador_principal_id
  left join personas ep on ep.id = epu.persona_id
  where s.horario_planificado_id is null
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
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
    from usuarios u
    join personas p on p.id = u.persona_id
    join equipos eq on eq.id = v_sesion.equipo_id
    join canchas c on c.id = v_sesion.cancha_id
    left join pabellones pab on pab.id = c.pabellon_id
    where u.id = v_entrenador_habitual;
  end if;
end;
$$;

DROP FUNCTION "public"."nombres_perfiles"("p_ids" "uuid"[]);

CREATE FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) RETURNS TABLE("id" "uuid", "nombre" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select u.id, p.nombre
  from usuarios u
  join personas p on p.id = u.persona_id
  where u.id = any(p_ids);
$$;

ALTER FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]) TO "service_role";

-- Down Migration

DROP FUNCTION "public"."nombres_usuarios"("p_ids" "uuid"[]);

ALTER TABLE "public"."usuarios" RENAME TO "perfiles";
ALTER TABLE "public"."perfiles" RENAME CONSTRAINT "usuarios_pkey" TO "perfiles_pkey";
ALTER INDEX "public"."usuarios_email_unico" RENAME TO "perfiles_email_unico";
ALTER POLICY "Solo el admin gestiona usuarios" ON "public"."perfiles" RENAME TO "Solo el admin gestiona perfiles";
ALTER POLICY "Ver el propio usuario o todos si admin" ON "public"."perfiles" RENAME TO "Ver el propio perfil o todos si admin";

ALTER TABLE "public"."sesiones_autenticacion" RENAME COLUMN "usuario_id" TO "perfil_id";
ALTER TABLE "public"."tokens_credencial" RENAME COLUMN "usuario_id" TO "perfil_id";
ALTER TABLE "public"."historial_intentos_acceso_bloqueado" RENAME COLUMN "usuario_id" TO "perfil_id";

ALTER TABLE "public"."perfiles" ADD COLUMN "nombre" "text";
ALTER TABLE "public"."perfiles" ADD COLUMN "rol" "text" DEFAULT 'entrenador'::"text" NOT NULL;
ALTER TABLE "public"."perfiles" ADD COLUMN "club_id" "uuid" DEFAULT "public"."club_unico_id"();

UPDATE "public"."perfiles" AS "u"
   SET "nombre" = "p"."nombre",
       "club_id" = "p"."club_id"
  FROM "public"."personas" AS "p"
 WHERE "p"."id" = "u"."persona_id";

-- Si una persona acumuló varios roles tras el up (fuera del alcance de esta
-- migración, pero posible si #248-#251 ya corrieron antes de un rollback),
-- prioriza 'admin' sobre cualquier otro para no perder acceso de
-- administración al deshacer.
UPDATE "public"."perfiles" AS "u"
   SET "rol" = coalesce((
     select pr.rol from "public"."persona_roles" pr
      where pr.persona_id = u.persona_id and pr.rol in ('admin', 'entrenador')
      order by case pr.rol when 'admin' then 0 else 1 end
      limit 1
   ), 'entrenador');

ALTER TABLE "public"."perfiles" ALTER COLUMN "nombre" SET NOT NULL;
ALTER TABLE "public"."perfiles" ALTER COLUMN "club_id" SET NOT NULL;
ALTER TABLE "public"."perfiles"
    ADD CONSTRAINT "perfiles_nombre_unico" UNIQUE ("nombre"),
    ADD CONSTRAINT "perfiles_rol_check" CHECK (("rol" = ANY (ARRAY['admin'::"text", 'entrenador'::"text"]))),
    ADD CONSTRAINT "perfiles_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;
CREATE INDEX "idx_perfiles_club_id" ON "public"."perfiles" USING "btree" ("club_id");

DROP INDEX "public"."idx_usuarios_persona_id";
ALTER TABLE "public"."perfiles" DROP CONSTRAINT "usuarios_persona_id_fkey";
ALTER TABLE "public"."perfiles" DROP COLUMN "persona_id";

DROP POLICY "Solo el admin gestiona personas" ON "public"."personas";
DROP POLICY "Ver la propia persona o todas si admin" ON "public"."personas";
DROP POLICY "Solo el admin gestiona persona_roles" ON "public"."persona_roles";
DROP POLICY "Ver los propios roles o todos si admin" ON "public"."persona_roles";

DROP TABLE "public"."persona_roles";
DROP TABLE "public"."personas";

CREATE FUNCTION "public"."nombres_perfiles"("p_ids" "uuid"[]) RETURNS TABLE("id" "uuid", "nombre" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id, nombre
  from perfiles
  where id = any(p_ids);
$$;

ALTER FUNCTION "public"."nombres_perfiles"("p_ids" "uuid"[]) OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."nombres_perfiles"("p_ids" "uuid"[]) TO "anon";
GRANT ALL ON FUNCTION "public"."nombres_perfiles"("p_ids" "uuid"[]) TO "authenticated";
GRANT ALL ON FUNCTION "public"."nombres_perfiles"("p_ids" "uuid"[]) TO "service_role";

CREATE OR REPLACE FUNCTION "public"."es_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select exists (
    select 1 from perfiles
    where id = app_current_user_id() and rol = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION "public"."entrenadores_activos"() RETURNS TABLE("id" "uuid", "nombre" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id, nombre
  from perfiles
  where rol = 'entrenador' and activo = true
  order by nombre;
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

CREATE OR REPLACE FUNCTION "public"."cuadrante_entrenamientos_puntuales"("p_desde" "date", "p_hasta" "date") RETURNS TABLE("id" "uuid", "fecha_hora" timestamp with time zone, "estado" "text", "motivo_cancelacion" "text", "equipo_nombre" "text", "equipo_tipo_liga" "text", "equipo_categoria" "text", "equipo_entrenador_principal_id" "uuid", "equipo_entrenador_secundario_id" "uuid", "entrenador_principal_nombre" "text", "entrenador_real_id" "uuid", "pabellon_id" "uuid", "pabellon_nombre" "text", "cancha_id" "uuid", "cancha_nombre" "text", "duracion_minutos" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
  where s.horario_planificado_id is null
    and s.fecha_hora >= p_desde::timestamptz
    and s.fecha_hora < (p_hasta + 1)::timestamptz;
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

  if v_sesion.entrenador_real_id = v_entrenador_habitual
     or v_sesion.entrenador_real_id is not distinct from v_sesion.entrenador_asignado_id
     or p_deshacer_reasignacion
  then
    update sesiones
       set entrenador_asignado_id = v_entrenador_habitual,
           entrenador_real_id = v_entrenador_habitual
     where id = v_sesion.id;
  end if;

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
