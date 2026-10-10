-- Up Migration

-- Feature #674 (épica #669 · Ajustes › General): duración por defecto de un
-- entrenamiento, editable desde la app. Solo precarga la hora de fin al crear
-- un horario planificado o un entrenamiento puntual; nunca se aplica a los
-- eventos ya existentes. Límites = los de lib/duracionEntrenamiento.ts.
ALTER TABLE "public"."clubes"
  ADD COLUMN "duracion_entrenamiento_minutos" integer DEFAULT 90 NOT NULL,
  ADD CONSTRAINT "clubes_duracion_entrenamiento_rango"
    CHECK ("duracion_entrenamiento_minutos" BETWEEN 15 AND 180);

-- Down Migration

ALTER TABLE "public"."clubes"
  DROP CONSTRAINT "clubes_duracion_entrenamiento_rango",
  DROP COLUMN "duracion_entrenamiento_minutos";
