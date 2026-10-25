-- Up Migration

-- Feature #774: contador de visitas de la web pública, sin cookies ni datos
-- personales. Un recuento agregado por página y día (en la zona del club):
-- ni IP, ni user agent, ni identificador de quien visita. Cada club tiene su
-- propia base de datos, así que no lleva `club_id`. Solo lo toca el camino
-- de sistema (la ruta pública que suma y la pestaña KPI de Ajustes, que lee
-- tras comprobar el permiso). Conservación: 12 meses (compliance/09), la
-- borra la purga diaria.
CREATE TABLE "public"."visitas_web_publica" (
    "pagina" "text" NOT NULL,
    "dia" "date" NOT NULL,
    "total" integer DEFAULT 1 NOT NULL,
    CONSTRAINT "visitas_web_publica_pkey" PRIMARY KEY ("pagina", "dia"),
    CONSTRAINT "visitas_web_publica_pagina_check" CHECK (("pagina" = ANY (ARRAY['partidos'::"text", 'clasificacion'::"text"]))),
    CONSTRAINT "visitas_web_publica_total_check" CHECK (("total" >= 1))
);

CREATE INDEX "visitas_web_publica_dia_idx" ON "public"."visitas_web_publica" USING "btree" ("dia");

ALTER TABLE "public"."visitas_web_publica" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Solo el camino de sistema" ON "public"."visitas_web_publica" TO "app_voleibol" USING ((SELECT "public"."app_es_sistema"())) WITH CHECK ((SELECT "public"."app_es_sistema"()));
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."visitas_web_publica" TO "authenticated", "anon" USING (false);

-- Down Migration

DROP TABLE "public"."visitas_web_publica";
