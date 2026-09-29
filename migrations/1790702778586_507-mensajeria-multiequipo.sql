-- Up Migration
--
-- Feature #507 (épica #506): evoluciona la mensajería del entrenador
-- (issue #440, tabla `mensajes_equipo`) de "un mensaje pertenece a un único
-- equipo" a una relación muchos-a-muchos entre comunicado y equipos, para
-- poder difundir el mismo comunicado a varios equipos a la vez.
--
-- Diseño: `mensajes_equipo_destinatarios` usa `equipo_id` como PRIMARY KEY
-- (no una PK compuesta ni una columna `activo`) — la propia existencia de
-- la fila ES el estado "activo para ese equipo", así que un equipo no
-- puede tener más de un comunicado activo simultáneamente por construcción
-- (la PK lo garantiza a nivel de base de datos, no solo por lógica de
-- aplicación como hacía `guardarMensajeEquipo` hasta ahora). `activo` deja
-- de tener sentido en `mensajes_equipo` y se elimina de ahí.
--
-- Decisión de producto (confirmada por el usuario): publicar un comunicado
-- nuevo para un conjunto de equipos sustituye el comunicado vigente SOLO de
-- esos equipos. Un equipo que comparta comunicado con alguno de los
-- republicados pero no esté él mismo en la publicación nueva conserva su
-- comunicado sin cambios. Sin histórico (igual que en #440): al perder su
-- última fila de destinatario, el mensaje huérfano se borra.

CREATE TABLE "public"."mensajes_equipo_destinatarios" (
    "equipo_id" "uuid" NOT NULL,
    "mensaje_id" "uuid" NOT NULL,
    CONSTRAINT "mensajes_equipo_destinatarios_pkey" PRIMARY KEY ("equipo_id")
);

ALTER TABLE "public"."mensajes_equipo_destinatarios" OWNER TO "postgres";

ALTER TABLE ONLY "public"."mensajes_equipo_destinatarios"
    ADD CONSTRAINT "mensajes_equipo_destinatarios_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE CASCADE;

ALTER TABLE ONLY "public"."mensajes_equipo_destinatarios"
    ADD CONSTRAINT "mensajes_equipo_destinatarios_mensaje_id_fkey" FOREIGN KEY ("mensaje_id") REFERENCES "public"."mensajes_equipo"("id") ON DELETE CASCADE;

CREATE INDEX "idx_mensajes_equipo_destinatarios_mensaje_id" ON "public"."mensajes_equipo_destinatarios" USING "btree" ("mensaje_id");

ALTER TABLE "public"."mensajes_equipo_destinatarios" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo_destinatarios"
  FOR ALL TO "anon", "authenticated" USING (false);

-- Backfill: por equipo, solo el mensaje vigente hoy (mismo criterio de
-- vigencia que ya usaban `obtenerMensajeVigenteEquipo`/
-- `obtenerMensajeEntrenadorDeportista`: activo, ya publicado y no expirado).
-- Si un equipo tuviera más de uno vigente a la vez (no debería, pero la
-- tabla nunca lo impidió hasta ahora), se queda con el más reciente por
-- `publicado_en`, igual que hace la consulta de lectura con su `LIMIT 1`.
INSERT INTO "public"."mensajes_equipo_destinatarios" ("equipo_id", "mensaje_id")
SELECT DISTINCT ON ("equipo_id") "equipo_id", "id"
  FROM "public"."mensajes_equipo"
 WHERE "activo" = true
   AND "publicado_en" <= now()
   AND ("expira_en" IS NULL OR "expira_en" > now())
 ORDER BY "equipo_id", "publicado_en" DESC;

-- Limpieza de huérfanos: mensajes que no eran el vigente de su equipo
-- (expirados, inactivos, o desplazados por otro más reciente) se
-- descartan — no hay histórico en este modelo, igual que antes.
DELETE FROM "public"."mensajes_equipo"
 WHERE "id" NOT IN (SELECT "mensaje_id" FROM "public"."mensajes_equipo_destinatarios");

ALTER TABLE "public"."mensajes_equipo" DROP COLUMN "equipo_id";
ALTER TABLE "public"."mensajes_equipo" DROP COLUMN "activo";

CREATE INDEX "idx_mensajes_equipo_entrenador_id_publicado_en" ON "public"."mensajes_equipo" USING "btree" ("entrenador_id", "publicado_en" DESC);

-- Down Migration
--
-- Aviso: asume "como mucho un equipo por mensaje" al restaurar `equipo_id`
-- (cierto en el momento de este rollback si no se ha publicado ningún
-- comunicado multiequipo todavía; si ya se usó la difusión a varios
-- equipos, un mensaje con N destinatarios se convierte en N filas
-- duplicadas de `mensajes_equipo`, una por equipo). También asume que
-- todo mensaje que quede sin ningún destinatario en el momento del
-- rollback puede descartarse (mismo criterio "sin histórico" de la propia
-- migración Up).

DROP INDEX "public"."idx_mensajes_equipo_entrenador_id_publicado_en";

ALTER TABLE "public"."mensajes_equipo" ADD COLUMN "equipo_id" "uuid";
ALTER TABLE "public"."mensajes_equipo" ADD COLUMN "activo" boolean DEFAULT true NOT NULL;

-- Un mensaje con varios destinatarios se despliega en varias filas
-- (duplicando titulo/contenido/etc.), una por equipo, para no perder
-- ningún destinatario.
INSERT INTO "public"."mensajes_equipo" ("id", "equipo_id", "entrenador_id", "titulo", "contenido", "publicado_en", "expira_en", "activo", "created_at")
SELECT "gen_random_uuid"(), d."equipo_id", m."entrenador_id", m."titulo", m."contenido", m."publicado_en", m."expira_en", true, m."created_at"
  FROM "public"."mensajes_equipo_destinatarios" d
  JOIN "public"."mensajes_equipo" m ON m."id" = d."mensaje_id"
 WHERE d."equipo_id" != (
   -- ya existe una fila de mensajes_equipo con este id para el "primer"
   -- equipo del mensaje (el que ya estaba antes de duplicar); el resto de
   -- equipos del mismo mensaje reciben una fila nueva con id propio.
   SELECT "equipo_id" FROM "public"."mensajes_equipo_destinatarios" WHERE "mensaje_id" = d."mensaje_id" ORDER BY "equipo_id" LIMIT 1
 );

UPDATE "public"."mensajes_equipo" m
   SET "equipo_id" = d."equipo_id"
  FROM "public"."mensajes_equipo_destinatarios" d
 WHERE d."mensaje_id" = m."id"
   AND d."equipo_id" = (
     SELECT "equipo_id" FROM "public"."mensajes_equipo_destinatarios" WHERE "mensaje_id" = m."id" ORDER BY "equipo_id" LIMIT 1
   );

DELETE FROM "public"."mensajes_equipo" WHERE "equipo_id" IS NULL;

ALTER TABLE "public"."mensajes_equipo" ALTER COLUMN "equipo_id" SET NOT NULL;

ALTER TABLE ONLY "public"."mensajes_equipo"
    ADD CONSTRAINT "mensajes_equipo_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE CASCADE;

CREATE INDEX "idx_mensajes_equipo_equipo_id" ON "public"."mensajes_equipo" USING "btree" ("equipo_id");
CREATE INDEX "idx_mensajes_equipo_equipo_id_publicado_en" ON "public"."mensajes_equipo" USING "btree" ("equipo_id", "publicado_en");

DROP POLICY "Sin acceso vía PostgREST" ON "public"."mensajes_equipo_destinatarios";

DROP TABLE "public"."mensajes_equipo_destinatarios";
