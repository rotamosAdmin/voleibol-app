-- Up Migration

-- Feature #812: patrocinadores del club, mantenidos en Ajustes ›
-- Patrocinadores (solo `gestionarClub`). Los mostrarán el login (#813), la
-- cabecera (#814) y el footer (#815), solo los activos y en `orden`.
--
-- `logo_url`: URL pública del logotipo en el bucket `club` (#672), mismo
-- mecanismo que el escudo (lib/imagenesClub.ts). `destino_logo`: adónde
-- lleva pulsar el logotipo; `accion_contacto`: qué abre el enlace de
-- contacto (`mailto:`, `tel:` o la web). Una acción de email o teléfono
-- exige ese dato. La validación de formato vive en lib/patrocinadores.ts.
--
-- `orden`: único por club y diferible, para que «Subir»/«Bajar» intercambien
-- dos posiciones en una sola transacción.
CREATE TABLE "public"."patrocinadores" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "club_id" "uuid" DEFAULT "public"."club_unico_id"() NOT NULL,
    "nombre" "text" NOT NULL,
    "logo_url" "text" NOT NULL,
    "web" "text" NOT NULL,
    "descripcion" "text",
    "direccion" "text",
    "persona_contacto" "text",
    "email" "text",
    "telefono" "text",
    "destino_logo" "text" DEFAULT 'web'::"text" NOT NULL,
    "accion_contacto" "text" DEFAULT 'web'::"text" NOT NULL,
    "activo" boolean DEFAULT true NOT NULL,
    "orden" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "patrocinadores_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "patrocinadores_club_id_fkey" FOREIGN KEY ("club_id") REFERENCES "public"."clubes"("id") ON DELETE RESTRICT,
    CONSTRAINT "patrocinadores_orden_unico" UNIQUE ("club_id", "orden") DEFERRABLE INITIALLY DEFERRED,
    CONSTRAINT "patrocinadores_nombre_no_vacio" CHECK (("btrim"("nombre") <> ''::"text")),
    CONSTRAINT "patrocinadores_destino_logo_check" CHECK (("destino_logo" = ANY (ARRAY['web'::"text", 'ninguno'::"text"]))),
    CONSTRAINT "patrocinadores_accion_contacto_check" CHECK (("accion_contacto" = ANY (ARRAY['web'::"text", 'email'::"text", 'telefono'::"text", 'ninguna'::"text"]))),
    CONSTRAINT "patrocinadores_accion_con_dato" CHECK (
        ("accion_contacto" <> 'email'::"text" OR "email" IS NOT NULL)
        AND ("accion_contacto" <> 'telefono'::"text" OR "telefono" IS NOT NULL)
    )
);

-- Mismo patrón que temporada_organizadores: solo la app (servidor), nunca
-- PostgREST. Quién puede escribir lo decide `gestionarClub` en las Server
-- Actions (app/admin/ajustes/patrocinadores/actions.ts).
ALTER TABLE "public"."patrocinadores" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acceso de la aplicación (RLS real pendiente)" ON "public"."patrocinadores" TO "app_voleibol" USING (true) WITH CHECK (true);
CREATE POLICY "Sin acceso vía PostgREST" ON "public"."patrocinadores" TO "authenticated", "anon" USING (false);

REVOKE ALL ON TABLE "public"."patrocinadores" FROM PUBLIC, "anon", "authenticated";
GRANT ALL ON TABLE "public"."patrocinadores" TO "service_role";
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE "public"."patrocinadores" TO "app_voleibol";

-- Down Migration

-- Los logotipos subidos quedan en el bucket `club`; se borran a mano si hace falta.
DROP TABLE "public"."patrocinadores";
