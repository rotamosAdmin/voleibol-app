-- Techdebt #157 (cierre de la épica #119): retira el fallback a auth.uid()
-- del shim introducido por la #150. Todos los llamadores de servidor están
-- migrados a lib/db/ (que fija app.current_user_id explícitamente vía
-- set_config()) desde la #171/#173 — ninguna lectura ni escritura de la app
-- depende ya de que PostgREST resuelva la identidad. A partir de aquí,
-- app_current_user_id() solo resuelve dentro de una transacción que la haya
-- fijado explícitamente; para cualquier conexión que no lo haga (incluida
-- cualquier petición vía PostgREST), devuelve NULL.
CREATE OR REPLACE FUNCTION public.app_current_user_id()
  RETURNS uuid
  LANGUAGE sql
  STABLE
  AS $function$
  select nullif(current_setting('app.current_user_id', true), '')::uuid
$function$;
