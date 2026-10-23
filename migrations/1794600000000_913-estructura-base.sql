-- Up Migration

-- Techdebt #913: estructura de la base (criterios en docs/DATABASE.md
-- §«Convenciones para tablas nuevas» y §«Pabellón efectivo»).

-- 1. `updated_at` / `actualizado_en` mantenidos por la base, no por cada
--    UPDATE del código. Un UPDATE que escribe la columna a propósito (p. ej.
--    restaurar una copia) conserva ese valor; si no la toca, pasa a now().
--    El argumento del trigger es el nombre de la columna.
CREATE OR REPLACE FUNCTION "public"."fijar_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_argv[0] = 'actualizado_en' then
    if new.actualizado_en is not distinct from old.actualizado_en then
      new.actualizado_en := now();
    end if;
  else
    if new.updated_at is not distinct from old.updated_at then
      new.updated_at := now();
    end if;
  end if;
  return new;
end;
$$;

ALTER FUNCTION "public"."fijar_updated_at"() OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."fijar_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fijar_updated_at"() TO "service_role";
GRANT ALL ON FUNCTION "public"."fijar_updated_at"() TO "app_voleibol";

CREATE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."catalogo_competiciones_proveedor" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');
CREATE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."clasificaciones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');
CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."competiciones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');
CREATE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."configuracion_alertas" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');
CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."eventos" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');
CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."liga_ediciones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');
CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');
CREATE TRIGGER "fijar_actualizado_en" BEFORE UPDATE ON "public"."partidos_competicion" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('actualizado_en');
CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."patrocinadores" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');
CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."sesiones" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');
CREATE TRIGGER "fijar_updated_at" BEFORE UPDATE ON "public"."temporada_organizadores" FOR EACH ROW EXECUTE FUNCTION "public"."fijar_updated_at"('updated_at');

-- 2. Regla del pabellón efectivo de un evento en un solo sitio: el de su
--    cancha y, si no tiene cancha, el del propio evento. Sin SECURITY
--    DEFINER ni SET search_path para que el planificador la pueda expandir
--    en línea dentro de cada consulta (por eso `public.` explícito); lee
--    `canchas` con el RLS de quien consulta, igual que un join.
CREATE OR REPLACE FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE
    AS $$
  select coalesce((select c.pabellon_id from public.canchas c where c.id = p_cancha_id), p_pabellon_id)
$$;

ALTER FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid") TO "app_voleibol";

CREATE OR REPLACE FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select nullif(regexp_replace(
    lower(translate(
      coalesce(pa.nombre, p.lugar, ''),
      'ÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇÝáàäâãåéèëêíìïîóòöôõúùüûñçý',
      'AAAAAAEEEEIIIIOOOOOUUUUNCYaaaaaaeeeeiiiiooooouuuuncy'
    )),
    '[^a-z0-9]', '', 'g'
  ), '')
  from partidos p
  join eventos e on e.id = p.evento_id
  left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id, e.pabellon_id)
  where p.id = p_partido_id;
$$;

-- 3. Vistas de lectura de una sesión o un partido con su contexto. Con
--    `security_invoker` se aplica el RLS de quien consulta: sin esa opción
--    la vista correría con los permisos de su dueño y se saltaría el RLS.
CREATE OR REPLACE VIEW "public"."sesiones_detalle" WITH ("security_invoker"='true') AS
 SELECT "s"."id",
    "s"."evento_id",
    "s"."estado",
    "s"."entrenador_asignado_id",
    "s"."entrenador_real_id",
    "s"."balones_recibidos",
    "s"."balones_perdidos",
    "s"."tipo_balon",
    "e"."equipo_id",
    "e"."fecha_hora",
    "e"."duracion_minutos",
    "e"."estado" AS "evento_estado",
    "e"."motivo_cancelacion",
    "e"."horario_planificado_id",
    "e"."cancha_id",
    "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id") AS "pabellon_id",
    "eq"."nombre" AS "equipo_nombre",
    "eq"."categoria" AS "equipo_categoria",
    "eq"."temporada_id",
    "ca"."nombre" AS "cancha_nombre",
    "pa"."nombre" AS "pabellon_nombre",
    "per"."nombre" AS "entrenador_nombre"
   FROM (((((("public"."sesiones" "s"
     JOIN "public"."eventos" "e" ON (("e"."id" = "s"."evento_id")))
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "e"."equipo_id")))
     LEFT JOIN "public"."canchas" "ca" ON (("ca"."id" = "e"."cancha_id")))
     LEFT JOIN "public"."pabellones" "pa" ON (("pa"."id" = "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id"))))
     LEFT JOIN "public"."usuarios" "u" ON (("u"."id" = COALESCE("s"."entrenador_real_id", "s"."entrenador_asignado_id"))))
     LEFT JOIN "public"."personas" "per" ON (("per"."id" = "u"."persona_id")));

ALTER VIEW "public"."sesiones_detalle" OWNER TO "postgres";

CREATE OR REPLACE VIEW "public"."partidos_detalle" WITH ("security_invoker"='true') AS
 SELECT "p"."id",
    "p"."evento_id",
    "p"."estado",
    "p"."rival",
    "p"."es_local",
    "p"."lugar",
    "p"."direccion",
    "p"."jornada",
    "p"."competicion_id",
    "p"."origen",
    "p"."fecha_por_confirmar",
    "p"."entrenador_id",
    "p"."entrenador_real_id",
    "e"."equipo_id",
    "e"."fecha_hora",
    "e"."duracion_minutos",
    "e"."cancha_id",
    "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id") AS "pabellon_id",
    "eq"."nombre" AS "equipo_nombre",
    "eq"."categoria" AS "equipo_categoria",
    "eq"."temporada_id",
    "ca"."nombre" AS "cancha_nombre",
    "pa"."nombre" AS "pabellon_nombre",
    "pa"."direccion" AS "pabellon_direccion",
    "per"."nombre" AS "entrenador_nombre"
   FROM (((((("public"."partidos" "p"
     JOIN "public"."eventos" "e" ON (("e"."id" = "p"."evento_id")))
     JOIN "public"."equipos" "eq" ON (("eq"."id" = "e"."equipo_id")))
     LEFT JOIN "public"."canchas" "ca" ON (("ca"."id" = "e"."cancha_id")))
     LEFT JOIN "public"."pabellones" "pa" ON (("pa"."id" = "public"."pabellon_efectivo"("e"."cancha_id", "e"."pabellon_id"))))
     LEFT JOIN "public"."usuarios" "u" ON (("u"."id" = COALESCE("p"."entrenador_real_id", "p"."entrenador_id"))))
     LEFT JOIN "public"."personas" "per" ON (("per"."id" = "u"."persona_id")));

ALTER VIEW "public"."partidos_detalle" OWNER TO "postgres";

-- 4. `incidencias.operacion_id` es NOT NULL: con ON DELETE SET NULL, borrar
--    la operación antes que la incidencia daba error. Con CASCADE, borrar
--    cualquiera de las dos borra la otra (la incidencia → la operación lo
--    hace el trigger `al_borrar_incidencia_borrar_operacion`).
ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencias_operacion_id_fkey";
ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "public"."operaciones"("id") ON DELETE CASCADE;

-- 5. `eventos.tipo`: 'reunion' y 'otro' no los usa ningún código. 'torneo'
--    se mantiene mientras siga abierto el análisis #238 (Torneos). Antes de
--    aplicar, la consulta de diagnóstico de la PR tiene que devolver 0 filas
--    o el VALIDATE falla y la migración entera se deshace.
ALTER TABLE "public"."eventos" DROP CONSTRAINT "eventos_tipo_check";
ALTER TABLE "public"."eventos"
  ADD CONSTRAINT "eventos_tipo_check"
  CHECK (("tipo" = ANY (ARRAY['entrenamiento'::"text", 'partido'::"text", 'torneo'::"text"]))) NOT VALID;
ALTER TABLE "public"."eventos" VALIDATE CONSTRAINT "eventos_tipo_check";

-- Down Migration

ALTER TABLE "public"."eventos" DROP CONSTRAINT "eventos_tipo_check";
ALTER TABLE "public"."eventos"
  ADD CONSTRAINT "eventos_tipo_check"
  CHECK (("tipo" = ANY (ARRAY['entrenamiento'::"text", 'partido'::"text", 'torneo'::"text", 'reunion'::"text", 'otro'::"text"])));

ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencias_operacion_id_fkey";
ALTER TABLE "public"."incidencias"
  ADD CONSTRAINT "incidencias_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "public"."operaciones"("id") ON DELETE SET NULL;

DROP VIEW IF EXISTS "public"."partidos_detalle";
DROP VIEW IF EXISTS "public"."sesiones_detalle";

CREATE OR REPLACE FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select nullif(regexp_replace(
    lower(translate(
      coalesce(pa.nombre, p.lugar, ''),
      'ÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇÝáàäâãåéèëêíìïîóòöôõúùüûñçý',
      'AAAAAAEEEEIIIIOOOOOUUUUNCYaaaaaaeeeeiiiiooooouuuuncy'
    )),
    '[^a-z0-9]', '', 'g'
  ), '')
  from partidos p
  join eventos e on e.id = p.evento_id
  left join canchas c on c.id = e.cancha_id
  left join pabellones pa on pa.id = coalesce(c.pabellon_id, e.pabellon_id)
  where p.id = p_partido_id;
$$;

DROP FUNCTION IF EXISTS "public"."pabellon_efectivo"("p_cancha_id" "uuid", "p_pabellon_id" "uuid");

DROP TRIGGER IF EXISTS "fijar_actualizado_en" ON "public"."catalogo_competiciones_proveedor";
DROP TRIGGER IF EXISTS "fijar_actualizado_en" ON "public"."clasificaciones";
DROP TRIGGER IF EXISTS "fijar_updated_at" ON "public"."competiciones";
DROP TRIGGER IF EXISTS "fijar_actualizado_en" ON "public"."configuracion_alertas";
DROP TRIGGER IF EXISTS "fijar_updated_at" ON "public"."eventos";
DROP TRIGGER IF EXISTS "fijar_updated_at" ON "public"."liga_ediciones";
DROP TRIGGER IF EXISTS "fijar_updated_at" ON "public"."partidos";
DROP TRIGGER IF EXISTS "fijar_actualizado_en" ON "public"."partidos_competicion";
DROP TRIGGER IF EXISTS "fijar_updated_at" ON "public"."patrocinadores";
DROP TRIGGER IF EXISTS "fijar_updated_at" ON "public"."sesiones";
DROP TRIGGER IF EXISTS "fijar_updated_at" ON "public"."temporada_organizadores";
DROP FUNCTION IF EXISTS "public"."fijar_updated_at"();
