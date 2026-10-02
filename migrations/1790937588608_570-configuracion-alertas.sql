-- Up Migration

-- Feature #570: el admin puede activar/desactivar cada alerta automática de
-- "operaciones" desde la pestaña Alerta de /admin/operaciones. Hoy hay dos:
-- 'entrenamiento_insuficiente' (lib/operaciones/detectarAlertasEntrenamientoInsuficiente.ts,
-- issue #336) y 'pagina_no_encontrada' (lib/operaciones/registrarPaginaHuerfana.ts,
-- issue #310). Solo se guarda si cada una está activa — nombre y descripción
-- viven en código (lib/operaciones/configuracionAlertas.ts). Desactivar no
-- toca las filas ya generadas en "operaciones", solo impide generar nuevas.
-- `club_id` con el mismo patrón DEFAULT club_unico_id() que
-- proveedores_competicion (issue #240/#357). Sin consumidor por PostgREST:
-- RLS activo y deny-all, la barrera real es comprobarEsAdmin() en código.

CREATE TABLE "public"."configuracion_alertas" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "codigo" "text" NOT NULL,
    "activa" boolean DEFAULT true NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "actualizado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "actualizado_por" "uuid",
    CONSTRAINT "configuracion_alertas_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "configuracion_alertas_club_codigo_key" UNIQUE ("club_id", "codigo"),
    CONSTRAINT "configuracion_alertas_codigo_check" CHECK (("codigo" = ANY (ARRAY['entrenamiento_insuficiente'::"text", 'pagina_no_encontrada'::"text"])))
);

ALTER TABLE "public"."configuracion_alertas" OWNER TO "postgres";

ALTER TABLE ONLY "public"."configuracion_alertas"
    ADD CONSTRAINT "configuracion_alertas_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT;

ALTER TABLE ONLY "public"."configuracion_alertas"
    ADD CONSTRAINT "configuracion_alertas_actualizado_por_fkey" FOREIGN KEY ("actualizado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL;

INSERT INTO "public"."configuracion_alertas" ("codigo", "activa")
VALUES ('entrenamiento_insuficiente', true), ('pagina_no_encontrada', true);

ALTER TABLE "public"."configuracion_alertas" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."configuracion_alertas"
  FOR ALL TO "anon", "authenticated" USING (false);

-- Down Migration

DROP POLICY "Sin acceso vía PostgREST" ON "public"."configuracion_alertas";
DROP TABLE "public"."configuracion_alertas";
