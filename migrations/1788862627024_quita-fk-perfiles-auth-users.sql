-- Up Migration

-- Sub-issue 120.2 (issue #178): mueve login, cierre de sesión y proxy al
-- mecanismo de identidad propia (issue #177). tests/setup/seedUsuarios.ts
-- necesita insertar perfiles directamente (password_hash = hashContrasena(...))
-- en vez de crear el usuario vía Supabase Auth (admin.auth.admin.createUser()),
-- y perfiles.id todavía exigía existir en auth.users (perfiles_id_fkey), lo que
-- lo impedía. Se adelanta aquí solo la retirada de esa FK — no la del trigger
-- al_crear_usuario/gestionar_nuevo_usuario(), que la invitación de entrenadores
-- (app/api/entrenadores/route.ts, todavía en Supabase Auth hasta la 120.4)
-- sigue necesitando para autocrear el perfil al invitar. El cierre completo de
-- auth.users (retirar también el trigger) queda para la 120.5, según lo previsto.

ALTER TABLE "public"."perfiles"
  DROP CONSTRAINT "perfiles_id_fkey";

-- Down Migration

ALTER TABLE "public"."perfiles"
  ADD CONSTRAINT "perfiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;
