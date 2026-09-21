-- Up Migration

-- Issue #335 (Fase 4 del análisis #239, desglosada en el análisis #290):
-- tercer tipo de "operaciones" con código propio de escritura, tras
-- incidencia (#332) y tarea (#334). Policy de INSERT propia por tipo
-- (docs/DATABASE.md, nunca ampliar las de incidencia/tarea). A diferencia
-- de tarea (admin-only) y de incidencia (cualquier autenticado), solicitud
-- solo la puede crear entrenador o tutor (confirmado con el usuario: el
-- análisis #239 no lo definía). La comprobación de rol se resuelve inline
-- con EXISTS en vez de una función nueva reutilizable — el código de
-- aplicación (app/entrenador/solicitud/nueva, app/familia/solicitud/nueva)
-- ya hace su propio chequeo explícito de rol vía
-- obtenerIdentidad()/tieneRol() (docs/DATABASE.md: esa comprobación es la
-- red de seguridad real para lib/db), así que no hace falta otra función
-- SQL solo para esta policy decorativa.
CREATE POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones" FOR INSERT WITH CHECK (
  ("creador_id" = "public"."app_current_user_id"())
  AND ("tipo" = 'solicitud'::"text")
  AND (EXISTS (
    SELECT 1
    FROM "public"."usuarios" u
    JOIN "public"."persona_roles" pr ON pr.persona_id = u.persona_id
    WHERE u.id = "public"."app_current_user_id"() AND pr.rol = ANY (ARRAY['entrenador'::"text", 'tutor'::"text"])
  ))
);

-- Down Migration

DROP POLICY "Entrenador o tutor crea solicitudes" ON "public"."operaciones";
