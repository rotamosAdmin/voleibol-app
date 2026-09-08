# Base de datos y CI

## Sincronización con Producción

Cambios de esquema (tablas, funciones, RLS, triggers) se versionan con
`node-pg-migrate`, no con el CLI de Supabase (`supabase/migrations/` no
recibe ficheros nuevos desde la techdebt #157 — solo queda como historial).

Cuando una tarea modifica SQL:

1. Crear la migración: `npx node-pg-migrate create <nombre> -j sql`
2. Escribir el cambio en `migrations/<timestamp>_<nombre>.sql` (secciones
   `-- Up Migration` / `-- Down Migration`)
3. Aplicar en local: `npm run migrate`
4. Ejecutar tests
5. Aplicar en Producción: `npm run migrate` con `DATABASE_URL` apuntando a
   Producción (o el mecanismo de despliegue configurado)
6. Actualizar docs/schema.sql

Para deshacer la última migración en local: `npm run migrate:down`.

Supabase local (`supabase start`) se sigue usando para Auth, Storage y el
resto de servicios de la plataforma — solo el versionado del esquema de
`public` cambia de herramienta.

### La migración baseline en una base nueva

`migrations/1788816471901_baseline-esquema-actual.sql` captura el esquema
completo tal y como quedó tras `supabase/migrations/*` (frozen en la
techdebt #157). Cualquier base que arranque desde ese historial —local
recién resetada (`supabase db reset`/`npm run db:sync`) o la de GitHub
Actions, siempre efímera— ya tiene ese esquema aplicado, así que la
baseline hay que marcarla como ejecutada sin volver a correrla de verdad
(si se ejecutara, fallaría: usa `ADD CONSTRAINT` sin `IF NOT EXISTS` sobre
objetos que ya existen):

```
npx node-pg-migrate up 1788816471901_baseline-esquema-actual --fake
```

Después, `npm run migrate` (o `npx node-pg-migrate up` sin más) aplica de
verdad cualquier migración posterior a la baseline. GitHub Actions hace
estos dos pasos en cada corrida (`.github/workflows/tests.yml`), porque su
base es siempre nueva — nunca acumula estado entre ejecuciones como sí lo
hace la base local persistida en Docker.

`npm run db:sync` (`supabase db pull && supabase db reset`) reinicia la base
de datos local reproduciendo solo `supabase/migrations/*` (congelado en la
techdebt #157) — después de usarlo hay que ejecutar `npm run migrate` para
volver a aplicar cualquier migración de `migrations/` posterior a esa fecha.

---

## CLI de Supabase

La versión utilizada por GitHub Actions debe coincidir con la dependencia del proyecto.

Al actualizar:

package.json

actualizar también:

.github/workflows/tests.yml

campo:

version:

---

## Motivo

Evitar divergencias entre:

- Producción
- Supabase local
- GitHub Actions