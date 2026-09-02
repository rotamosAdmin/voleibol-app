-- ============================================================
-- Deuda técnica #49: exposición de email de entrenadores más
-- amplia de lo necesario (PASO 2 de 2 — cierra la exposición)
-- ============================================================
-- Aplica sobre la base de datos de Supabase el segundo y último paso del
-- cambio ya reflejado en docs/schema.sql (rama
-- techdebt/49-exposicion-emails-innecesaria).
--
-- Requisito previo: entrenadores_activos_funcion.sql (PASO 1) ya aplicado,
-- y el código que la usa (app/entrenador/sesion/[id]/page.tsx, vía
-- .rpc('entrenadores_activos')) ya desplegado y verificado en
-- funcionamiento — probado manualmente en local antes de este script.
-- Aplicar este PASO 2 antes de tiempo dejaría el selector de reasignación
-- del entrenador sin datos, si el código desplegado todavía dependiera de
-- la política que se retira aquí.
--
-- Problema:
--   La política "Ver entrenadores activos para poder reasignar" (SELECT
--   sobre perfiles) da a cualquier autenticado acceso a nombre y email de
--   todos los entrenadores activos, sin restricción de columnas (RLS no
--   las tiene). Ver issue #49.
--
-- Qué hace:
--   Retira esa política. A partir de aquí, un entrenador no-admin solo
--   puede leer su propia fila de perfiles (política "Ver el propio
--   perfil o todos si admin"); la lista de entrenadores para los
--   selectores de reasignación/horario se sirve exclusivamente a través
--   de entrenadores_activos(), que solo expone id y nombre.
--
-- Por qué no afecta a las pantallas de admin:
--   Todas las consultas de admin sobre perfiles (admin/reasignaciones,
--   admin/horarios, admin/equipos/[id], admin/entrenadores, etc.) ya
--   están cubiertas por "Ver el propio perfil o todos si admin" —
--   ninguna dependía de la política que se retira aquí (confirmado por
--   auditoría de código, ver conversación de la issue #49).
--
-- Rollback: recrear la política original, comentada justo debajo.
--
-- Seguro de re-ejecutar: DROP POLICY IF EXISTS es idempotente. Envuelto
-- en una transacción — si la sentencia falla, no se aplica nada.
-- ============================================================

begin;

-- Rollback: descomentar para restaurar la política retirada.
-- create policy "Ver entrenadores activos para poder reasignar" on "public"."perfiles"
--   for select using (("rol" = 'entrenador'::"text") and ("activo" = true));

drop policy if exists "Ver entrenadores activos para poder reasignar" on "public"."perfiles";

commit;

-- Forzar la recarga de la caché de esquema de PostgREST tras el cambio.
NOTIFY pgrst, 'reload schema';
