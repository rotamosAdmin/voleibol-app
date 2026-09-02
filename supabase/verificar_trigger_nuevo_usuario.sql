-- ============================================================
-- Deuda técnica #46: verificar si existe el trigger que dispara
-- gestionar_nuevo_usuario() sobre auth.users
-- ============================================================
-- Solo lectura (SELECT) — no modifica nada. Pégalo en el SQL Editor
-- de Supabase Studio y ejecútalo tal cual.
--
-- Qué comprueba:
--   docs/schema.sql (volcado del esquema "public") contiene la función
--   gestionar_nuevo_usuario(), pero no el CREATE TRIGGER que la
--   conectaría a auth.users. Un trigger sobre auth.users vive en el
--   esquema "auth", así que un volcado limitado a "public" no lo
--   incluiría aunque exista — esta consulta mira directamente en el
--   catálogo del sistema, sin depender del volcado.
--
-- Cómo leer el resultado:
--   - Si devuelve una fila: el trigger existe. Copia el resultado
--     completo (todas las columnas) en markdown y pégamelo — con eso
--     reconstruyo el CREATE TRIGGER para añadirlo a docs/schema.sql.
--   - Si no devuelve ninguna fila: el trigger no existe. En ese caso
--     el alta de perfil depende de otro mecanismo (o de ninguno), y
--     hay que decidir cómo se corrige.
-- ============================================================

select
    n.nspname            as esquema_tabla,
    c.relname            as tabla,
    t.tgname             as nombre_trigger,
    t.tgenabled           as habilitado,          -- 'O' = habilitado (origin), 'D' = deshabilitado
    p.proname             as funcion_disparada,
    np.nspname             as esquema_funcion,
    case t.tgtype::int & 1  when 1 then 'ROW' else 'STATEMENT' end as nivel,
    case t.tgtype::int & 2  when 2 then 'BEFORE'
         when 0 then case t.tgtype::int & 64 when 64 then 'INSTEAD OF' else 'AFTER' end
    end as momento,
    case when t.tgtype::int & 4  = 4  then 'INSERT ' else '' end ||
    case when t.tgtype::int & 8  = 8  then 'DELETE ' else '' end ||
    case when t.tgtype::int & 16 = 16 then 'UPDATE ' else '' end as eventos
from pg_trigger t
join pg_class c        on c.oid = t.tgrelid
join pg_namespace n    on n.oid = c.relnamespace
join pg_proc p         on p.oid = t.tgfoid
join pg_namespace np   on np.oid = p.pronamespace
where not t.tgisinternal
  and n.nspname = 'auth'
  and c.relname = 'users';
