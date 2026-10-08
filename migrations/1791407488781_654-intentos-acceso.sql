-- Up Migration

-- Techdebt #654 (auditoría de seguridad #650): límite de intentos en el
-- login y en la recuperación de contraseña. Una fila por fallo de login,
-- por bloqueo de una cuenta (bloqueo progresivo y alerta) o por solicitud
-- de recuperación; la lógica vive en lib/auth/limiteIntentos.ts.
--
-- Sin datos en claro: `identificador_hash` es el sha256 de la cuenta
-- (`usuario:<id>` si existe, el email/usuario escrito si no) o del email
-- de la recuperación, e `ip_hash` el de la IP. Para contar intentos no hace
-- falta más. `bloqueado_hasta` solo en los bloqueos: la duración se fija al
-- crearlo (progresiva), no al consultarlo. Se conserva 24 horas
-- (compliance/09): la propia app borra las filas más antiguas al insertar,
-- sin cron.
CREATE TABLE "public"."intentos_acceso" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" NOT NULL,
    "identificador_hash" "text" NOT NULL,
    "ip_hash" "text",
    "creado_en" timestamp with time zone DEFAULT "now"() NOT NULL,
    "bloqueado_hasta" timestamp with time zone,
    CONSTRAINT "intentos_acceso_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "intentos_acceso_tipo_check" CHECK (("tipo" = ANY (ARRAY['fallo_login'::"text", 'bloqueo_login'::"text", 'recuperacion'::"text"]))),
    CONSTRAINT "intentos_acceso_bloqueado_hasta_check" CHECK ((("tipo" = 'bloqueo_login'::"text") = ("bloqueado_hasta" IS NOT NULL)))
);

CREATE INDEX "intentos_acceso_identificador_idx" ON "public"."intentos_acceso" USING "btree" ("tipo", "identificador_hash", "creado_en");
CREATE INDEX "intentos_acceso_ip_idx" ON "public"."intentos_acceso" USING "btree" ("tipo", "ip_hash", "creado_en") WHERE ("ip_hash" IS NOT NULL);
CREATE INDEX "intentos_acceso_creado_en_idx" ON "public"."intentos_acceso" USING "btree" ("creado_en");

-- Mismo patrón que tokens_credencial: solo la app (camino de sistema, sin
-- usuario), nunca PostgREST.
ALTER TABLE "public"."intentos_acceso" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."intentos_acceso" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."intentos_acceso" TO "anon", "authenticated" USING (false);

-- Alerta nueva de operaciones: una cuenta existente bloqueada 3 veces en
-- 24 horas.
ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada', 'invitacion_no_aceptada', 'intentos_acceso_repetidos']));

INSERT INTO "public"."configuracion_alertas" ("codigo", "activa") VALUES ('intentos_acceso_repetidos', true);

-- Down Migration

DELETE FROM "public"."configuracion_alertas" WHERE "codigo" = 'intentos_acceso_repetidos';
ALTER TABLE "public"."configuracion_alertas"
    DROP CONSTRAINT "configuracion_alertas_codigo_check",
    ADD CONSTRAINT "configuracion_alertas_codigo_check" CHECK ("codigo" = ANY (ARRAY['entrenamiento_insuficiente', 'pagina_no_encontrada', 'invitacion_no_aceptada']));

DROP TABLE "public"."intentos_acceso";
