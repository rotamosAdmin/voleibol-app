-- Up Migration

-- Feature #868: todos los partidos de una competición sincronizada, no solo
-- los de nuestro equipo (`partidos`). Con ellos se ve cómo han quedado el
-- resto de encuentros de la jornada y cómo le ha ido al rival contra los
-- demás. Se rellena en cada sincronización (CompetitionService) con lo que
-- ya descargaban los adaptadores y descartaban; local y visitante tal cual
-- los da el organizador (sin perspectiva de nuestro equipo).
CREATE TABLE "public"."partidos_competicion" (
    "id" "uuid" DEFAULT "gen_random_uuid"() PRIMARY KEY,
    "competicion_id" "uuid" NOT NULL REFERENCES "public"."competiciones"("id") ON DELETE CASCADE,
    "external_id" "text" NOT NULL,
    "jornada" "text",
    "fecha_hora" timestamp with time zone NOT NULL,
    "fecha_por_confirmar" boolean DEFAULT false NOT NULL,
    "local_nombre" "text" NOT NULL,
    "local_club_id_externo" "text",
    "visitante_nombre" "text" NOT NULL,
    "visitante_club_id_externo" "text",
    "estado" "text" NOT NULL,
    "sets_local" integer,
    "sets_visitante" integer,
    -- [{"local": 25, "visitante": 15}, ...], un elemento por set jugado.
    "detalle_sets" "jsonb",
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "partidos_competicion_competicion_external_key" UNIQUE ("competicion_id", "external_id")
);
CREATE INDEX "partidos_competicion_competicion_jornada_idx" ON "public"."partidos_competicion" ("competicion_id", "jornada");

ALTER TABLE "public"."partidos_competicion" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."partidos_competicion" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."partidos_competicion" TO "authenticated", "anon" USING (false);
REVOKE ALL ON TABLE "public"."partidos_competicion" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."partidos_competicion" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."partidos_competicion" TO "app_voleibol";

-- Web pública: mismo patrón que las vistas de la #728 (de `postgres`, sin
-- pasar por RLS, solo la temporada activa y solo columnas públicas).
-- `partido_id` es el partido de nuestro equipo que corresponde a cada fila
-- (el que no se repite en «resultados de la jornada»); `null` en el resto.
CREATE VIEW public.web_publica_partidos_competicion AS
SELECT
  eq.club_id,
  c.id AS competicion_id,
  pc.code AS proveedor_code,
  pp.external_id,
  pp.jornada,
  pp.fecha_hora,
  pp.fecha_por_confirmar,
  pp.local_nombre,
  pp.local_club_id_externo,
  pp.visitante_nombre,
  pp.visitante_club_id_externo,
  pp.estado,
  pp.sets_local,
  pp.sets_visitante,
  pp.detalle_sets,
  (SELECT p.id FROM public.partidos p WHERE p.competicion_id = pp.competicion_id AND p.external_id = pp.external_id) AS partido_id
FROM public.partidos_competicion pp
JOIN public.competiciones c ON c.id = pp.competicion_id
JOIN public.proveedores_competicion pc ON pc.id = c.proveedor_id
JOIN public.equipos eq ON eq.id = c.equipo_id
JOIN public.temporadas t ON t.id = eq.temporada_id AND t.activa;

REVOKE ALL ON public.web_publica_partidos_competicion FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.web_publica_partidos_competicion TO web_publica;

-- Down Migration

DROP VIEW public.web_publica_partidos_competicion;
DROP TABLE public."partidos_competicion";
