-- ============================================================
-- Feature #8: bloquear el acceso de un entrenador inactivo
-- ============================================================
-- Aplica sobre la base de datos de Supabase el cambio ya reflejado en
-- docs/schema.sql (rama feature/8-bloqueo-entrenador-inactivo).
--
-- Qué hace: crea la tabla nueva historial_intentos_acceso_bloqueado, usada
-- para auditar cada intento de acceso (login o recuperación de contraseña)
-- sobre un perfil con activo = false. Es una tabla de solo escritura desde
-- la aplicación (igual que historial_balones): no tiene ninguna policy de
-- INSERT para el cliente — solo se escribe desde rutas API del servidor
-- usando SUPABASE_SERVICE_ROLE_KEY (decisión explícita de Oiane en el
-- issue #8: evitar depender de una función SQL SECURITY DEFINER más).
--
-- Idempotente: puede ejecutarse varias veces sin duplicar nada.
-- ============================================================

begin;

create table if not exists "public"."historial_intentos_acceso_bloqueado" (
    "id" "uuid" default "gen_random_uuid"() not null,
    "email" "text" not null,
    "perfil_id" "uuid",
    "tipo" "text" not null,
    "fecha_hora" timestamp with time zone default "now"() not null,
    constraint "historial_intentos_acceso_bloqueado_tipo_check" check (("tipo" = any (array['login'::"text", 'recuperacion_contrasena'::"text"])))
);

alter table "public"."historial_intentos_acceso_bloqueado" owner to "postgres";

alter table only "public"."historial_intentos_acceso_bloqueado"
    drop constraint if exists "historial_intentos_acceso_bloqueado_pkey";
alter table only "public"."historial_intentos_acceso_bloqueado"
    add constraint "historial_intentos_acceso_bloqueado_pkey" primary key ("id");

alter table only "public"."historial_intentos_acceso_bloqueado"
    drop constraint if exists "historial_intentos_acceso_bloqueado_perfil_id_fkey";
alter table only "public"."historial_intentos_acceso_bloqueado"
    add constraint "historial_intentos_acceso_bloqueado_perfil_id_fkey" foreign key ("perfil_id") references "public"."perfiles"("id") on delete set null;

alter table "public"."historial_intentos_acceso_bloqueado" enable row level security;

drop policy if exists "Solo admin ve el historial de intentos de acceso bloqueado" on "public"."historial_intentos_acceso_bloqueado";
create policy "Solo admin ve el historial de intentos de acceso bloqueado" on "public"."historial_intentos_acceso_bloqueado" for select using ("public"."es_admin"());

grant all on table "public"."historial_intentos_acceso_bloqueado" to "anon";
grant all on table "public"."historial_intentos_acceso_bloqueado" to "authenticated";
grant all on table "public"."historial_intentos_acceso_bloqueado" to "service_role";

commit;
