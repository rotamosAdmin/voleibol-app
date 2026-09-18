-- Up Migration

-- Fase 4 del análisis #239 (índice #242), issue #331 (desglosada en el
-- análisis #290): introduce "operaciones" como cabecera física común a los
-- cuatro tipos de la bandeja central (incidencia/tarea/alerta/solicitud),
-- mismo patrón que "eventos" para el calendario (issue #325). Esta issue es
-- solo la parte de base de datos: crea la tabla, cuelga "incidencias" de
-- ella vía "operacion_id" y hace el backfill histórico. Ninguna función,
-- trigger, política RLS de "incidencias", ni código de app se toca todavía
-- — sigue leyendo/escribiendo "incidencias" exactamente igual que hoy. La
-- issue #332 migrará esos flujos a leer/escribir "operaciones" y solo
-- entonces "incidencias" perderá las columnas ya trasladadas aquí.
--
-- "incidencias.operacion_id" se dejar deliberadamente NULLABLE (no NOT
-- NULL): a diferencia de sesiones.evento_id en la #325 (donde el trigger
-- que rellena la columna en cada insert nuevo llegó en la misma tanda de
-- migraciones), aquí el código que creará una fila de "operaciones" por
-- cada incidencia nueva es responsabilidad de la #332, en una rama y un
-- despliegue separados. Si esta columna fuera NOT NULL ya, cualquier
-- insert en "incidencias" entre el despliegue de la #331 y el de la #332
-- (los dos únicos sitios hoy: comprobar_conflicto_al_generar_sesion() y
-- app/entrenador/incidencia/nueva/actions.ts) rompería en producción. La
-- #332 deberá además rellenar el hueco de las incidencias creadas en esa
-- ventana antes de poder exigir NOT NULL.
CREATE TABLE "public"."operaciones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "tipo" "text" NOT NULL,
    "estado" "text" DEFAULT 'abierta'::"text" NOT NULL,
    -- Sin catálogo cerrado todavía (issue #331: ninguna issue de la Fase 4
    -- ha fijado los valores admitidos) — lo decidirá la issue que la
    -- consuma por primera vez (bandeja central).
    "prioridad" "text",
    "area_responsable" "text" NOT NULL,
    "responsable_id" "uuid",
    "creador_id" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resuelta_en" timestamp with time zone,
    "resuelta_por" "uuid",
    "descripcion" "text",
    "persona_id" "uuid",
    "equipo_id" "uuid",
    "sesion_id" "uuid",
    "partido_id" "uuid",
    "pabellon_id" "uuid",
    "cancha_id" "uuid",
    CONSTRAINT "operaciones_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "operaciones_tipo_check" CHECK (("tipo" = ANY (ARRAY['incidencia'::"text", 'tarea'::"text", 'alerta'::"text", 'solicitud'::"text"]))),
    CONSTRAINT "operaciones_estado_check" CHECK (("estado" = ANY (ARRAY['abierta'::"text", 'resuelta'::"text"]))),
    CONSTRAINT "operaciones_area_responsable_check" CHECK (("area_responsable" = ANY (ARRAY['Dirección'::"text", 'Dirección Técnica'::"text", 'Administración'::"text", 'Tesorería'::"text", 'Material'::"text", 'Comunicación'::"text", 'Mantenimiento'::"text"]))),
    -- Mismas dos constraints que "incidencia_max_un_origen" /
    -- "incidencia_tiene_ubicacion" en "incidencias" hoy, pero condicionadas
    -- a tipo = 'incidencia': tarea/alerta/solicitud (issues #333-#336,
    -- todavía sin implementar) no tienen por qué necesitar un origen.
    CONSTRAINT "operacion_incidencia_max_un_origen" CHECK (("tipo" <> 'incidencia'::"text" OR NOT (("sesion_id" IS NOT NULL) AND ("partido_id" IS NOT NULL)))),
    CONSTRAINT "operacion_incidencia_tiene_ubicacion" CHECK (("tipo" <> 'incidencia'::"text" OR (("sesion_id" IS NOT NULL) OR ("partido_id" IS NOT NULL) OR ("pabellon_id" IS NOT NULL) OR ("cancha_id" IS NOT NULL)))),
    CONSTRAINT "operaciones_creador_id_fkey" FOREIGN KEY ("creador_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL,
    CONSTRAINT "operaciones_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL,
    CONSTRAINT "operaciones_resuelta_por_fkey" FOREIGN KEY ("resuelta_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL,
    CONSTRAINT "operaciones_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "public"."personas"("id") ON DELETE SET NULL,
    CONSTRAINT "operaciones_equipo_id_fkey" FOREIGN KEY ("equipo_id") REFERENCES "public"."equipos"("id") ON DELETE SET NULL,
    CONSTRAINT "operaciones_sesion_id_fkey" FOREIGN KEY ("sesion_id") REFERENCES "public"."sesiones"("id") ON DELETE CASCADE,
    CONSTRAINT "operaciones_partido_id_fkey" FOREIGN KEY ("partido_id") REFERENCES "public"."partidos"("id") ON DELETE CASCADE,
    CONSTRAINT "operaciones_pabellon_id_fkey" FOREIGN KEY ("pabellon_id") REFERENCES "public"."pabellones"("id") ON DELETE SET NULL,
    CONSTRAINT "operaciones_cancha_id_fkey" FOREIGN KEY ("cancha_id") REFERENCES "public"."canchas"("id") ON DELETE SET NULL
);

ALTER TABLE "public"."operaciones" OWNER TO "postgres";

-- RLS activo real (no decorativa como "eventos"): "operaciones" sí se lee/
-- escribe hoy mismo vía PostgREST para incidencias (docs/DATABASE.md,
-- sección Seguridad), así que se replican aquí las mismas tres políticas
-- de "incidencias", con la comprobación de inserción restringida a
-- tipo = 'incidencia' — es la única vía de escritura real que existe hoy;
-- tarea/alerta/solicitud (issues #333-#336) añadirán la suya propia cuando
-- exista código que inserte esos tipos.
ALTER TABLE "public"."operaciones" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."operaciones" FOR INSERT WITH CHECK ((("public"."app_current_user_id"() IS NOT NULL) AND ("creador_id" = "public"."app_current_user_id"()) AND ("tipo" = 'incidencia'::"text") AND "public"."puede_reportar_incidencia"("sesion_id", "partido_id")));

CREATE POLICY "Solo admin actualiza o resuelve operaciones" ON "public"."operaciones" FOR UPDATE USING ("public"."es_admin"());

CREATE POLICY "Ver operaciones propias o todas si admin" ON "public"."operaciones" FOR SELECT USING ((("creador_id" = "public"."app_current_user_id"()) OR "public"."es_admin"()));

GRANT ALL ON TABLE "public"."operaciones" TO "anon";
GRANT ALL ON TABLE "public"."operaciones" TO "authenticated";
GRANT ALL ON TABLE "public"."operaciones" TO "service_role";

-- "historial_operaciones_responsable": mismo patrón que
-- "historial_reasignaciones" (issue #4) — conserva el histórico de cambios
-- de responsable/área que exige el análisis #239. Solo estructura por
-- ahora: no existe todavía ninguna pantalla ni función que reasigne
-- responsable/área de una operación (eso es de una fase posterior), así
-- que no se conecta ningún trigger — igual que "historial_reasignaciones"
-- antes de que existiera la función de reasignar entrenador. Queda vacía
-- hasta que una issue futura añada esa función (previsiblemente
-- SECURITY DEFINER, escribiendo aquí sin pasar por RLS, igual que
-- "registrar_resolucion_incidencia" hoy).
CREATE TABLE "public"."historial_operaciones_responsable" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "operacion_id" "uuid",
    "area_anterior" "text",
    "area_nueva" "text",
    "responsable_anterior_id" "uuid",
    "responsable_nuevo_id" "uuid",
    "cambiado_por" "uuid",
    "fecha_hora" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "historial_operaciones_responsable_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "historial_operaciones_responsable_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "public"."operaciones"("id") ON DELETE CASCADE,
    CONSTRAINT "historial_operaciones_responsable_responsable_anterior_id_fkey" FOREIGN KEY ("responsable_anterior_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL,
    CONSTRAINT "historial_operaciones_responsable_responsable_nuevo_id_fkey" FOREIGN KEY ("responsable_nuevo_id") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL,
    CONSTRAINT "historial_operaciones_responsable_cambiado_por_fkey" FOREIGN KEY ("cambiado_por") REFERENCES "public"."usuarios"("id") ON DELETE SET NULL
);

ALTER TABLE "public"."historial_operaciones_responsable" OWNER TO "postgres";

ALTER TABLE "public"."historial_operaciones_responsable" ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Solo admin ve el historial de responsables de operaciones" ON "public"."historial_operaciones_responsable" FOR SELECT USING ("public"."es_admin"());

GRANT ALL ON TABLE "public"."historial_operaciones_responsable" TO "anon";
GRANT ALL ON TABLE "public"."historial_operaciones_responsable" TO "authenticated";
GRANT ALL ON TABLE "public"."historial_operaciones_responsable" TO "service_role";

-- "incidencias" cuelga de "operaciones" vía "operacion_id" (columna nueva,
-- nullable — ver nota de cabecera). FK a ON DELETE SET NULL, no CASCADE:
-- deliberado para no acoplar el ciclo de vida de "incidencias" al de
-- "operaciones" todavía. Ejemplo real que esto evita romper:
-- borrar_entrenamiento_puntual() pone incidencias.sesion_id = NULL para
-- que la incidencia de "conflicto resuelto" sobreviva al borrado de la
-- sesión, ANTES de "delete from sesiones". Si "operaciones.sesion_id"
-- (que ese trigger/función no toca, issue #332 lo hará) siguiera apuntando
-- a la sesión y su FK fuera CASCADE hacia "incidencias", borrar la sesión
-- borraría en cascada "operaciones" y, por CASCADE, la propia
-- "incidencias" que el código intentaba preservar. Con ON DELETE SET NULL
-- aquí, "incidencias" sigue rigiéndose únicamente por sus propias FKs
-- (sin cambios en esta issue) y el comportamiento actual quedó intacto.
ALTER TABLE "public"."incidencias" ADD COLUMN "operacion_id" "uuid";

-- Backfill histórico: una fila de "operaciones" por cada incidencia ya
-- existente, reutilizando el mismo id (igual que eventos con sesiones en
-- la #325) para que operacion_id = id sin necesitar mapeo aparte.
-- area_responsable no existe hoy en "incidencias" (columna nueva) — se
-- usa 'Administración' para todo el histórico porque es quien gestiona
-- realmente la bandeja de incidencias hoy (issue #331); no hay forma de
-- derivarla de incidencias.tipo, que es texto libre sin catálogo.
INSERT INTO "public"."operaciones" (
    "id", "tipo", "estado", "area_responsable", "creador_id", "fecha_hora",
    "resuelta_en", "resuelta_por", "descripcion", "sesion_id", "partido_id",
    "pabellon_id", "cancha_id"
)
SELECT
    "id", 'incidencia', "estado", 'Administración', "reportado_por", "fecha_hora",
    "resuelta_en", "resuelta_por", "descripcion", "sesion_id", "partido_id",
    "pabellon_id", "cancha_id"
FROM "public"."incidencias";

UPDATE "public"."incidencias" SET "operacion_id" = "id";

ALTER TABLE "public"."incidencias" ADD CONSTRAINT "incidencias_operacion_id_key" UNIQUE ("operacion_id");

ALTER TABLE "public"."incidencias"
    ADD CONSTRAINT "incidencias_operacion_id_fkey" FOREIGN KEY ("operacion_id") REFERENCES "public"."operaciones"("id") ON DELETE SET NULL;

-- Down Migration

ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencias_operacion_id_fkey";
ALTER TABLE "public"."incidencias" DROP CONSTRAINT "incidencias_operacion_id_key";
ALTER TABLE "public"."incidencias" DROP COLUMN "operacion_id";

DROP POLICY "Solo admin ve el historial de responsables de operaciones" ON "public"."historial_operaciones_responsable";
DROP TABLE "public"."historial_operaciones_responsable";

DROP POLICY "Ver operaciones propias o todas si admin" ON "public"."operaciones";
DROP POLICY "Solo admin actualiza o resuelve operaciones" ON "public"."operaciones";
DROP POLICY "Cualquier autenticado puede reportar una incidencia" ON "public"."operaciones";
DROP TABLE "public"."operaciones";
