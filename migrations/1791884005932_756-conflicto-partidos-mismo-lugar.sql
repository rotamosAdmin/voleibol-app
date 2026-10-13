-- Up Migration

-- Feature #756: el solape de partidos de un mismo entrenador (feature #587)
-- solo es conflicto si se juegan en lugares distintos — en el mismo sitio el
-- entrenador ya está allí y atiende el segundo al terminar el primero.

-- Lugar de un partido, normalizado para compararlo: el nombre del pabellón
-- propio (el de su cancha, o eventos.pabellon_id) o, sin pabellón propio
-- (visitante, o local sincronizado — feature #634), el `lugar` del partido.
-- Comparar por nombre hace que un local manual en un pabellón propio y uno
-- sincronizado cuyo `lugar` es ese mismo pabellón cuenten como el mismo
-- sitio. Sin tildes, mayúsculas, espacios ni signos (como
-- username_nominal_normalizar, pero conservando los dígitos: "Pabellón 1" y
-- "Pabellón 2" son sitios distintos). NULL = lugar desconocido.
CREATE FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") RETURNS "text"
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

ALTER FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") OWNER TO "postgres";
REVOKE ALL ON FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") FROM PUBLIC, "anon", "authenticated";
GRANT EXECUTE ON FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid") TO "app_voleibol", "service_role";

-- Mismo solape que antes (feature #587/#689), descartando los partidos del
-- mismo lugar. Si alguno de los dos no tiene lugar conocido sigue siendo
-- conflicto: mejor un aviso de más que uno de menos. CREATE OR REPLACE
-- conserva owner y GRANTs.
CREATE OR REPLACE FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select otro.id
  from partidos p
  join eventos e on e.id = p.evento_id
  join partidos otro
    on otro.id <> p.id
   and coalesce(otro.entrenador_real_id, otro.entrenador_id) = coalesce(p.entrenador_real_id, p.entrenador_id)
   and otro.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
   and not otro.fecha_por_confirmar
  join eventos eo on eo.id = otro.evento_id
  where p.id = p_partido_id
    and p.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
    and not p.fecha_por_confirmar
    and eo.fecha_hora < e.fecha_hora + interval '120 minutes'
    and e.fecha_hora < eo.fecha_hora + interval '120 minutes'
    and not coalesce(lugar_partido_normalizado(otro.id) = lugar_partido_normalizado(p.id), false)
  order by eo.fecha_hora
  limit 1;
$$;

-- Cambiar el lugar de un partido también abre o resuelve sus conflictos.
DROP TRIGGER IF EXISTS "al_cambiar_partido_recalcular_conflictos" ON "public"."partidos";
CREATE TRIGGER "al_cambiar_partido_recalcular_conflictos" AFTER INSERT OR DELETE OR UPDATE OF "entrenador_id", "entrenador_real_id", "estado", "fecha_por_confirmar", "lugar" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"();

DROP TRIGGER IF EXISTS "al_mover_evento_partido_recalcular_conflictos" ON "public"."eventos";
CREATE TRIGGER "al_mover_evento_partido_recalcular_conflictos" AFTER UPDATE OF "fecha_hora", "cancha_id", "pabellon_id" ON "public"."eventos" FOR EACH ROW WHEN ((("new"."tipo" = 'partido'::"text") AND (("new"."fecha_hora" IS DISTINCT FROM "old"."fecha_hora") OR ("new"."cancha_id" IS DISTINCT FROM "old"."cancha_id") OR ("new"."pabellon_id" IS DISTINCT FROM "old"."pabellon_id")))) EXECUTE FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"();

-- Las incidencias ya abiertas entre partidos del mismo lugar se resuelven
-- ahora (cierre automático), sin esperar a que cambie algún partido.
SELECT recalcular_conflictos_partidos_entrenador(r.responsable)
  FROM (
    SELECT DISTINCT coalesce(p.entrenador_real_id, p.entrenador_id) AS responsable
      FROM incidencias i
      JOIN partidos p ON p.id = i.partido_id
     WHERE i.tipo = 'conflicto_horario' AND i.estado = 'abierta'
  ) r;

-- Down Migration

DROP TRIGGER IF EXISTS "al_mover_evento_partido_recalcular_conflictos" ON "public"."eventos";
CREATE TRIGGER "al_mover_evento_partido_recalcular_conflictos" AFTER UPDATE OF "fecha_hora" ON "public"."eventos" FOR EACH ROW WHEN ((("new"."tipo" = 'partido'::"text") AND ("new"."fecha_hora" IS DISTINCT FROM "old"."fecha_hora"))) EXECUTE FUNCTION "public"."al_mover_evento_partido_recalcular_conflictos"();

DROP TRIGGER IF EXISTS "al_cambiar_partido_recalcular_conflictos" ON "public"."partidos";
CREATE TRIGGER "al_cambiar_partido_recalcular_conflictos" AFTER INSERT OR DELETE OR UPDATE OF "entrenador_id", "entrenador_real_id", "estado", "fecha_por_confirmar" ON "public"."partidos" FOR EACH ROW EXECUTE FUNCTION "public"."al_cambiar_partido_recalcular_conflictos"();

CREATE OR REPLACE FUNCTION "public"."partido_en_conflicto_entrenador"("p_partido_id" "uuid") RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select otro.id
  from partidos p
  join eventos e on e.id = p.evento_id
  join partidos otro
    on otro.id <> p.id
   and coalesce(otro.entrenador_real_id, otro.entrenador_id) = coalesce(p.entrenador_real_id, p.entrenador_id)
   and otro.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
   and not otro.fecha_por_confirmar
  join eventos eo on eo.id = otro.evento_id
  where p.id = p_partido_id
    and p.estado in ('pendiente_programacion', 'confirmado', 'solicitud_aplazamiento')
    and not p.fecha_por_confirmar
    and eo.fecha_hora < e.fecha_hora + interval '120 minutes'
    and e.fecha_hora < eo.fecha_hora + interval '120 minutes'
  order by eo.fecha_hora
  limit 1;
$$;

DROP FUNCTION "public"."lugar_partido_normalizado"("p_partido_id" "uuid");
