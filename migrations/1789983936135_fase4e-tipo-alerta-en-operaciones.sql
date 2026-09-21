-- Up Migration

-- Issue #336 (Fase 4 del análisis #239, desglosada en el análisis #290):
-- cuarto y último tipo previsto para el MVP de "operaciones", tras
-- incidencia (#332), tarea (#334) y solicitud (#335). Policy de INSERT
-- propia por tipo (docs/DATABASE.md, nunca ampliar las ya existentes). A
-- diferencia de los otros tres, alerta no la crea ninguna persona: la genera
-- el propio sistema al detectar una situación (issue #336,
-- lib/operaciones/detectarAlertasEntrenamientoInsuficiente.ts), corriendo
-- por lib/db/ (dueño de las tablas, sin sujeción a RLS) — esta policy es tan
-- decorativa como el resto de "operaciones" hoy, pero deja la intención por
-- escrito: solo una fila sin creador humano puede ser de tipo 'alerta'.
CREATE POLICY "El sistema genera alertas" ON "public"."operaciones" FOR INSERT WITH CHECK (
  ("tipo" = 'alerta'::"text")
  AND ("creador_id" IS NULL)
);

-- Down Migration

DROP POLICY "El sistema genera alertas" ON "public"."operaciones";
