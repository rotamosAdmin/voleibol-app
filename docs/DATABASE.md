# Base de datos (Supabase / PostgreSQL)

> Fuente exclusiva: `docs/schema.sql`. No se documenta ninguna tabla, columna,
> política, trigger o función que no aparezca literalmente en ese archivo.
> Los buckets de Storage (p. ej. `incidencias`, usado desde
> `FormularioIncidencia.tsx`) **no están incluidos en el volcado** — no se
> pueden documentar sus políticas desde aquí. No encontrado en `schema.sql`.
>
> Este documento describe el comportamiento **vigente** de cada tabla y
> función; la crónica completa de cómo se llegó a cada corrección (bugs ya
> cerrados, versiones descartadas, verificación paso a paso) se ha
> condensado a una referencia corta de issue — la versión íntegra anterior
> a esta reestructuración (techdebt #129) queda conservada en
> `docs/historico/DATABASE.md` (ignorado por git, solo local).

RLS está activo en las 13 tablas de `public`, sin excepción.

---

## Antes de desplegar un cambio de esquema

Ningún cambio de esquema (tabla, política RLS, trigger, función
`SECURITY DEFINER`) se aplica nunca directamente desde el SQL Editor de
Supabase sin pasar antes por el entorno local. El procedimiento es siempre:

1. Sincronizar primero el Supabase local con el estado real de Producción:
   `npm run db:sync` (equivale a `supabase db pull && supabase db reset`) —
   evita el desfase que causó el bug #105, un fix aplicado a mano en
   Producción que no se reflejó en la migración local.
2. Escribir el SQL del cambio en un script suelto dentro de `supabase/`
   (p. ej. `supabase/coalesce_permisos_null_auth_uid.sql`) — el proyecto no
   usa `supabase migration new` por cambio; las migraciones versionadas de
   `supabase/migrations/` se generan solas en el siguiente `db pull`.
3. Aplicar ese script sobre el Supabase local ya sincronizado y ejecutar
   `npx vitest run` (o `npm run test`). Si el cambio toca alguna de las
   funciones críticas (`cancelar_entrenamiento`, `crear_entrenamiento_puntual`,
   `comprobar_conflicto_horario`, `reasignar_sesion`, u otra `SECURITY
   DEFINER` con el mismo patrón de comprobación de permisos), añadir o
   actualizar sus tests en `tests/rpc/` antes de continuar — no basta con la
   verificación manual.
4. Con la suite en verde, abrir un Pull Request: `.github/workflows/tests.yml`
   corre automáticamente toda la suite contra un Supabase efímero.
5. Solo cuando el PR está en verde y fusionado, aplicar el mismo SQL a mano
   en el SQL Editor del proyecto real de Supabase.
6. Actualizar `docs/schema.sql` a mano para reflejar el cambio — a
   diferencia de la migración, no se actualiza solo con `db pull`.

Procedimiento completo, con más contexto, en la sección "Sincronización de
la base de datos local con Producción" de `CLAUDE.md`.

---

## Driver Postgres directo (techdebt #149, infraestructura — en curso)

Primera sub-issue de la épica #119 ("sustituir el SDK de Supabase por un
driver Postgres estándar y desacoplar `auth.uid()` de RLS"). Deja preparado
el andamiaje; `lib/supabaseServer.ts`/`lib/supabaseAdmin.ts` (PostgREST)
sigue siendo el camino real para el resto de módulos hasta que las
sub-issues 119.4 en adelante los migren uno a uno — la 119.3 (techdebt
#151) migró el primero (`perfiles`/`historial_intentos_acceso_bloqueado`
desde auth y gestión de entrenadores, ver sección "Auth y gestión de
entrenadores" más abajo), la 119.4 (techdebt #152) el segundo (`equipos`/
`horarios_recurrentes` desde la ficha de equipo, ver sección "Equipos y
horarios" más abajo), la 119.5 (techdebt #153) el tercero (`pabellones`/
`canchas`, ver sección "Pabellones y canchas" más abajo), la 119.6
(techdebt #154) el cuarto (`horarios_recurrentes` desde la vista plana +
CSV, ver sección "Horarios planificados e importación/exportación CSV" más
abajo) — con esta última, `horarios_recurrentes` ya no tiene ningún
escritor en Supabase — y la 119.7 (techdebt #155) el quinto (`cancelarCuadrante`/
`deshacerCancelacionCuadrante` del módulo Cuadrante, ver sección "Cuadrante"
más abajo). La sub-issue 119.2 (techdebt #150) ya desacopló
RLS/funciones de `auth.uid()` mediante el shim `app_current_user_id()` (ver
sección "Funciones" más abajo).

**RLS-bypass al conectar como `postgres` (hallazgo de la techdebt #151):**
`docs/schema.sql` aplica `ENABLE ROW LEVEL SECURITY` a las 13 tablas, nunca
`FORCE ROW LEVEL SECURITY`, y todas ellas (y todas las funciones) tienen
`OWNER TO postgres`. `DATABASE_URL` conecta precisamente como ese rol
(`postgres` en local, `postgres.<project_ref>` en Producción vía el Session
pooler — ver más abajo). Postgres exime por defecto al dueño de una tabla
de sus propias políticas RLS, así que **cualquier consulta que pase por
`lib/db/` (`conTransaccion()` o el `pool` directamente) se ejecuta sin RLS
en absoluto** — a diferencia de PostgREST, que ejecuta como `anon`/
`authenticated` (sí sujetos a RLS). Fijar `app.current_user_id` con
`conTransaccion(fn, usuarioId)` sigue siendo necesario para poder invocar
`app_current_user_id()`/`es_admin()` explícitamente dentro de la propia
transacción (y para cualquier función `SECURITY DEFINER` que dependa de esa
variable en su lógica interna, no en RLS), pero **no reactiva por sí solo
ninguna política RLS**. Consecuencia práctica: cada `.from()` directo que
hoy depende solo de una policy para bloquear una operación (lectura o
escritura) necesita, al migrarse a `lib/db/`, un chequeo explícito
equivalente en código — replicar la policy no es opcional, es la única
protección que queda. Ver el ejemplo aplicado en `actualizarNombreEntrenador`/
`alternarActivoEntrenador` (sección "Auth y gestión de entrenadores" más
abajo). Este riesgo se ha dejado anotado en las sub-issues 119.4-119.9 y en
la #120 (fase 3 de la épica) para que cada una lo audite en su propio
alcance al migrar.

**Columnas `date`/`timestamptz` devueltas como objetos `Date`, no texto
(hallazgo de la techdebt #154):** a diferencia de PostgREST (que serializa
`date` como `"YYYY-MM-DD"` y `timestamptz` como ISO string), el driver `pg`
parsea por defecto ambos tipos a objetos `Date` de JavaScript — no hay
ningún `types.setTypeParser` propio en `lib/db/`. Cualquier código migrado
que compare una columna `date` con un string (`col <= '2026-09-06'`, patrón
habitual para "vigente hoy") deja de funcionar en silencio: la comparación
`Date <=> string` da siempre `false`, sin lanzar ningún error. Encontrado en
`app/api/exportar-horarios/route.ts` (el CSV salía vacío: el filtro
`vigente_desde <= hoy` descartaba todas las filas) y
`app/api/importar-horarios/route.ts` (el chequeo de solapamiento contra
horarios ya existentes dejaba de detectar conflictos, sin ningún síntoma
visible). Solución: castear la columna a texto en el propio `SELECT`
(`hr.vigente_desde::text as vigente_desde`) cuando el código consumidor la
vaya a comparar como string — a revisar en cualquier sub-issue futura de la
#119 que migre una tabla con columnas `date`/`timestamp(tz)` comparadas como
texto en JS.

- `lib/db/pool.ts`: `Pool` de `pg` contra `DATABASE_URL`.
- `lib/db/conTransaccion.ts`: `conTransaccion(fn, usuarioId?)` — abre una
  conexión del pool, `BEGIN`, fija `app.current_user_id` para esa
  transacción con `select set_config('app.current_user_id', usuarioId, true)`
  cuando se pasa `usuarioId` (equivalente a `SET LOCAL`, pero parametrizable —
  `SET` no admite `$1`), ejecuta `fn(client)`, `COMMIT`/`ROLLBACK` y libera la
  conexión siempre (`finally`). `app_current_user_id()` (sub-issue 119.2,
  techdebt #150) ya lee esa variable de sesión, pero ningún llamador real
  pasa todavía por `conTransaccion()` — sigue siendo un no-op en la
  práctica hasta que las sub-issues 119.3 en adelante migren algún módulo.
- `migrations/` (formato `node-pg-migrate`, vacío por ahora): convive con
  `supabase/migrations/`, que sigue siendo la fuente real de migraciones
  hasta que una sub-issue posterior lo retire. Scripts `npm run migrate` /
  `npm run migrate:down` (`node-pg-migrate --envPath .env.local up/down`).
- `DATABASE_URL`: cadena de conexión Postgres (no PostgREST). Definida en
  `.env.local` (Producción — contraseña de la base de datos, distinta de
  la service role key; se obtiene desde el botón "Connect" del dashboard
  de Supabase, no siempre bajo Project Settings > Database), `.env.test`
  (Supabase local, puerto fijo `127.0.0.1:54322`, credenciales
  `postgres`/`postgres` por defecto de la CLI) y
  `.github/workflows/tests.yml` (mismo valor fijo que `.env.test`, no un
  secret — el Postgres del runner es el mismo Docker local que levanta
  `supabase start`).

  **En Producción usa el "Session pooler" (`aws-0-<región>.pooler.supabase.com:5432`,
  usuario `postgres.<project_ref>`), no la "Direct connection"**
  (`db.<project_ref>.supabase.co:5432`, usuario `postgres`): esta última
  solo tiene registro DNS `AAAA` (IPv6) — falla con `ENOTFOUND` en
  cualquier red sin salida IPv6, que es como se detectó al verificar la
  contraseña por primera vez. El "Transaction pooler" (puerto `6543`,
  pgbouncer en modo transacción) no vale para `node-pg-migrate`, que
  necesita locks de sesión — de ahí "Session pooler" y no "Transaction
  pooler".

Test de regresión (`tests/lib/conTransaccion.test.ts`): dos transacciones
concurrentes con `usuarioId` distinto no se filtran entre sí (aislamiento
del pool), una tercera sin `usuarioId` no fija la variable, y un callback que
lanza hace `ROLLBACK` y libera la conexión.

---

## Auth y gestión de entrenadores (techdebt #151)

Sub-issue 119.3 de la épica #119, primer módulo con llamadores reales del
driver Postgres directo. `lib/auth/accesoBloqueado.ts`,
`app/api/entrenadores/route.ts` y `app/admin/entrenadores/actions.ts`
(`actualizarNombreEntrenador`, `alternarActivoEntrenador`) leen/escriben
`perfiles`/`historial_intentos_acceso_bloqueado` vía `lib/db/conTransaccion()`
en vez de PostgREST — las llamadas a Supabase Auth (`signInWithPassword`,
`signOut`, `resetPasswordForEmail`, `updateUser`, `inviteUserByEmail`,
incluida `enviarEnlaceRestablecerContrasena()`) no se tocan (fase 3 de la
épica, #120).

Por el hallazgo de RLS-bypass ("Driver Postgres directo" más arriba),
`actualizarNombreEntrenador`/`alternarActivoEntrenador` y la invitación de
`app/api/entrenadores/route.ts` ya no pueden confiar en la policy `Solo el
admin gestiona perfiles` para bloquear a quien no sea admin: cada una abre
su propia transacción con `conTransaccion(fn, usuarioId)` y comprueba
`select es_admin()` explícitamente antes de ejecutar el `UPDATE`/la
invitación, devolviendo error si no lo es. Test de regresión
`tests/lib/entrenadoresActions.test.ts` (primero en invocar una Server
Action directamente contra Supabase local, vía el helper `accionComo()` de
`tests/setup/peticionComo.ts`).

`lib/auth/accesoBloqueado.ts` no necesitó ese chequeo explícito: sus tres
funciones ya acotaban la consulta al `userId`/email que les pasa el propio
llamador (nunca a un conjunto arbitrario de filas), así que la ausencia de
RLS no cambia a quién pueden afectar.

---

## Equipos y horarios (techdebt #152)

Sub-issue 119.4 de la épica #119. `app/admin/equipos/actions.ts`
(`crearEquipo`, `actualizarEquipo`, `borrarEquipo`) y
`app/admin/equipos/[id]/actions.ts` (`actualizarEntrenadoresEquipo`,
`comprobarSolapamientoHorarios`, `crearHorarioEquipo`, `guardarHorarioEquipo`,
`borrarHorarioEquipo`, `borrarEntrenamientoPuntual`) leen/escriben
`equipos`/`horarios_recurrentes` vía `lib/db/conTransaccion()` en vez de
PostgREST. `admin/horarios/actions.ts` (vista plana de horarios, fuera de
alcance) sigue en Supabase, así que las policies `Solo admin gestiona
horarios`/`Lectura para autenticados` siguen siendo la única protección real
para esos llamadores.

Por el hallazgo de RLS-bypass ("Driver Postgres directo" más arriba), las 6
funciones de escritura comprueban `select es_admin()` explícitamente antes
de escribir, igual que `actualizarNombreEntrenador`/`alternarActivoEntrenador`
(techdebt #151) — sustituyendo la protección que antes daban `Solo admin
gestiona equipos`/`Solo admin gestiona horarios`. `comprobarSolapamientoHorarios`
(solo lectura) no necesita ese chequeo: replica `Lectura para autenticados`
exigiendo solo que haya sesión, igual que antes.

`borrarEntrenamientoPuntual`/`borrarHorarioEquipo` no comprueban `es_admin()`
en JS: siguen invocando las RPC `SECURITY DEFINER` `borrar_entrenamiento_puntual()`/
`borrar_horario_recurrente()` (que ya lanzan excepción si quien llama no es
admin) con `select * from ...($1)` dentro de la misma `conTransaccion(fn,
usuarioId)`, sin duplicar esa comprobación en dos sitios. A diferencia de
`.rpc()` de supabase-js (nunca lanzaba, solo devolvía `{error}`), invocar la
función por SQL directo sí lanza — cada Server Action captura la excepción en
un `try/catch` y la traduce a `{ok:false, error}`.

Test de regresión `tests/lib/equiposActions.test.ts` (mismo patrón que
`tests/lib/entrenadoresActions.test.ts`, vía `accionComo()`): cubre las 8
funciones de alcance, confirmando que un admin completa cada operación y que
un entrenador no-admin recibe `{ok:false}` sin llegar a escribir nada.

---

## Pabellones y canchas (techdebt #153)

Sub-issue 119.5 de la épica #119. `app/admin/pabellones/actions.ts`
(`crearPabellon`, `actualizarPabellon`, `borrarPabellon`, `crearCancha`,
`actualizarCancha`, `borrarCancha`) lee/escribe `pabellones`/`canchas` vía
`lib/db/conTransaccion()` en vez de PostgREST. `admin/pabellones/page.tsx`
(lectura, fuera de alcance) sigue en Supabase, así que las policies `Solo
admin gestiona pabellones`/`Solo admin gestiona canchas`/`Lectura para
autenticados` siguen siendo la única protección real para ese llamador.

Por el hallazgo de RLS-bypass ("Driver Postgres directo" más arriba), las 6
funciones comprueban `select es_admin()` explícitamente antes de escribir,
igual que la #151/#152 — sustituyendo la protección que antes daban `Solo
admin gestiona pabellones`/`Solo admin gestiona canchas`. A diferencia de
`equipos`/`horarios_recurrentes`, aquí no hay ninguna RPC `SECURITY DEFINER`
de por medio (ni `pabellones` ni `canchas` tienen borrado con lógica
adicional), así que las 6 funciones siguen el mismo patrón simple de
`crearEquipo`/`actualizarEquipo`/`borrarEquipo`.

`crearPabellon` pasó de dos llamadas independientes a PostgREST (crear el
pabellón y, aparte, sus canchas — un fallo a mitad dejaba el pabellón ya
creado sin ellas, con un mensaje de error específico para ese caso) a una
única transacción: si falla cualquier `INSERT` de cancha, la transacción
completa hace `ROLLBACK` y no se crea nada. `borrarPabellon`/`borrarCancha`
conservan `mensajeErrorBorrado()` para traducir `23503` (cancha con
horarios/sesiones/partidos asociados, `ON DELETE RESTRICT`) a un mensaje
legible — `pabellones→canchas` es `ON DELETE CASCADE`, así que `borrarPabellon`
no debería toparse con `23503` en la práctica, pero mantiene el mismo manejo
por consistencia con `borrarEquipo`. Ni `pabellones` ni `canchas` tienen
restricción `UNIQUE` de nombre, así que no hace falta el manejo de `23505`
que sí tiene `crearEquipo`/`actualizarEquipo`.

Test de regresión `tests/lib/pabellonesActions.test.ts` (mismo patrón que
`tests/lib/equiposActions.test.ts`, vía `accionComo()`): cubre las 6
funciones de alcance, confirmando que un admin completa cada operación
(incluida la creación atómica de un pabellón con canchas), que un entrenador
no-admin recibe `{ok:false}` sin llegar a escribir nada, y que borrar un
pabellón con una cancha referenciada por un horario devuelve el mensaje de
`mensajeErrorBorrado()`.

---

## Horarios planificados e importación/exportación CSV (techdebt #154)

Sub-issue 119.6 de la épica #119, última migradora de `horarios_recurrentes`.
`app/admin/horarios/actions.ts` (`crearHorario`, `guardarHorario`,
`borrarHorario` — vista plana, alternativa a la ficha de equipo),
`lib/actions/horarios.ts` (`comprobarReasignacionSesionPlanificadaHoy`,
`sincronizarEntrenadorSesionPlanificadaHoy`) y las rutas
`app/api/exportar-horarios/route.ts`/`app/api/importar-horarios/route.ts`
leen/escriben `horarios_recurrentes`/`equipos`/`pabellones`/`canchas`/`perfiles`
vía `lib/db/conTransaccion()` en vez de PostgREST. Con esto, **ya no queda
ningún escritor de `horarios_recurrentes` en Supabase** — `Solo admin
gestiona horarios` deja de proteger nada de verdad para cualquier camino de
escritura (ver sección "`horarios_recurrentes`" más abajo).

Mismo hallazgo de RLS-bypass que la #151/#152/#153: `crearHorario`/
`guardarHorario` comprueban `select es_admin()` explícitamente, y
`borrarHorario` sigue invocando la RPC `SECURITY DEFINER`
`borrar_horario_recurrente()` (que ya comprueba `es_admin()` internamente)
por SQL directo, sin duplicar el chequeo — mismo patrón que
`borrarHorarioEquipo` (#152).

`comprobar_reasignacion_sesion_planificada_hoy()`/
`sincronizar_entrenador_sesion_planificada_hoy()` son también `SECURITY
DEFINER` con su propio `if not es_admin() then raise exception`, pero con
`supabase.rpc()` esa excepción nunca llegaba a JS (solo `{data: null,
error}`, que el código ignoraba devolviendo `[]`/no-op). Invocadas por SQL
directo sí lanzan: `lib/actions/horarios.ts` envuelve ambas llamadas en
`try/catch` para conservar el mismo no-op silencioso de siempre en vez de
reventar la Server Action. El chequeo de `perfiles.rol` que
`sincronizarEntrenadorSesionPlanificadaHoy()` hacía tras la RPC (antes de
avisar por email) se retira: era inalcanzable en la práctica (si la RPC
devuelve cambios sin lanzar, quien llama ya es admin).

`app/api/importar-horarios/route.ts` abre una `conTransaccion` para el
chequeo de admin + las 4 lecturas iniciales (equipos, pabellones, canchas,
entrenadores, horarios existentes — secuenciales dentro del mismo `client`,
nunca `Promise.all`: un `PoolClient` de `pg`, a diferencia de las llamadas
independientes de supabase-js, no admite dos consultas en vuelo a la vez) y
una `conTransaccion(fn, usuarioId)` **por fila** para cada `INSERT` — mismo
aislamiento fila-a-fila que ya tenía con PostgREST (un error inesperado en
una fila no bloquea las demás del mismo archivo).

Test de regresión nuevo `tests/lib/horariosActions.test.ts`: cubre
`crearHorario`/`guardarHorario`/`borrarHorario` (admin vs. no-admin, mismo
patrón que `equiposActions.test.ts`) y confirma que
`comprobarReasignacionSesionPlanificadaHoy`/
`sincronizarEntrenadorSesionPlanificadaHoy` no lanzan ni para un no-admin ni
para un admin sin sesión de hoy que reconciliar.

Bug detectado en la verificación manual (no en la suite automática, que solo
comprobaba status/Content-Type): la exportación salía vacía — ver
"Columnas `date`/`timestamptz` devueltas como objetos `Date`, no texto" más
arriba para la causa (`vigente_desde`/`vigente_hasta` sin castear a texto) y
la solución aplicada en ambas rutas. `tests/api/exportarHorarios.test.ts`
gana un caso que exige una fila real en el CSV exportado (no solo
status/Content-Type) y `tests/api/importarHorarios.test.ts` gana un caso de
solapamiento contra un horario ya existente en base de datos (el caso de
"conflicto en el mismo lote" ya existía, pero no cubría la comparación de
vigencia contra filas ya guardadas) — ambos habrían detectado el bug.

---

## Cuadrante (techdebt #155)

Sub-issue 119.7 de la épica #119. `app/entrenador/cuadrante/actions.ts`
(`cancelarCuadrante`, `deshacerCancelacionCuadrante`, único escritor real que
quedaba del módulo Cuadrante) invoca `cancelar_entrenamiento`/
`cancelar_ocurrencia_horario`/`deshacer_cancelacion_entrenamiento`/
`deshacer_cancelacion_ocurrencia` por SQL directo (`select * from
fn($1, $2, ...)` dentro de `lib/db/conTransaccion(fn, usuarioId)`) en vez de
`supabase.rpc()`.

A diferencia de las sub-issues anteriores, aquí **no hace falta ningún
chequeo de permiso explícito nuevo** (ni el hallazgo de RLS-bypass aplica de
la misma forma): las 4 funciones son `SECURITY DEFINER` y ya comprueban
permisos internamente contra `app_current_user_id()` (principal/secundario
del equipo, entrenador asignado/real de la sesión, entrenador habitual del
horario, o admin — `raise exception` si no), igual que
`borrar_entrenamiento_puntual()`/`borrar_horario_recurrente()` en la
#152/#154: basta con invocarlas dentro de la transacción que fija
`app.current_user_id`, sin duplicar la comprobación en JS. El `try/catch` que
ya envolvía la llamada (para traducir `error.message` de PostgREST) se
mantiene igual para traducir la excepción de Postgres lanzada por `pg`.

Las lecturas de las dos pantallas del cuadrante (`app/admin/cuadrante/page.tsx`,
`app/entrenador/cuadrante/page.tsx`) quedan **fuera de alcance**, igual que
`admin/pabellones/page.tsx` (#153) y `admin/horarios/page.tsx` (#152/#154):
son consultas de solo lectura ya protegidas por policies abiertas a
cualquier autenticado (`Lectura para autenticados` en `pabellones`/`canchas`/
`horarios_recurrentes`/`horarios_ocurrencias_canceladas`) o por RLS de
`sesiones` que ya deja ver todo a un admin — bypasarlas con el pool
`postgres` no aporta nada y obligaría a replicar a mano, sin necesidad, la
lógica de "Entrenador ve sus sesiones o admin ve todas"/"Segundo entrenador
ve las sesiones de su equipo".

Test de regresión nuevo `tests/lib/cuadranteActions.test.ts` (mismo patrón
que `tests/lib/equiposActions.test.ts`/`horariosActions.test.ts`): cubre
`cancelarCuadrante`/`deshacerCancelacionCuadrante` en los dos modos (`sesion`
y `ocurrencia`) — entrenador con permiso vs. entrenador ajeno (sigue
lanzando `{ok:false}` con el mismo mensaje de permiso) — y el caso sin sesión
de usuario (`{ok:false, error:'No autenticado'}`, resuelto antes de abrir
ninguna transacción). Los tests de `tests/rpc/cancelarEntrenamiento.test.ts`/
`cancelarOcurrenciaHorario.test.ts`/`deshacerCancelacionEntrenamiento.test.ts`/
`deshacerCancelacionOcurrencia.test.ts` no se han tocado — siguen
verificando la lógica de permisos de las funciones SQL en sí, que no cambia.

---

## `perfiles`

**Propósito:** perfil de aplicación de cada usuario (1:1 con `auth.users`),
con nombre, email, rol y estado activo/inactivo.

**Estructura:** `id uuid PK` (FK a `auth.users.id`, `ON DELETE CASCADE`),
`nombre text NOT NULL UNIQUE`, `email text NOT NULL`,
`rol text NOT NULL DEFAULT 'entrenador'` (check: `admin`|`entrenador`),
`activo boolean NOT NULL DEFAULT true`, `created_at timestamptz`.

**Relaciones:** referenciado por `equipos` (entrenador principal/secundario),
`horarios_recurrentes`, `sesiones`, `partidos`, `incidencias`,
`historial_balones`, `historial_reasignaciones`, `historial_cancelaciones`,
`horarios_ocurrencias_canceladas`, `historial_intentos_acceso_bloqueado`.

**`activo` y el acceso (issue #8):** `activo = false` bloquea por completo el
acceso — login, `proxy.ts` en cada petición a una ruta protegida,
recuperación y restablecimiento de contraseña —, de forma indistinguible
desde fuera de una cuenta inexistente. La comprobación no vive en RLS ni en
una función `SECURITY DEFINER` nueva (decisión explícita de Oiane):
`proxy.ts` sigue leyendo el propio perfil con el SDK de Supabase (permitido
por la policy `Ver el propio perfil o todos si admin`); desde la techdebt
#151, login/recuperación/restablecimiento (`lib/auth/accesoBloqueado.ts`)
consultan `perfiles` vía `lib/db/` en vez del SDK — ver "Driver Postgres
directo" más arriba y "Auth y gestión de entrenadores" más abajo. Ver
también `docs/ARCHITECTURE.md`, sección "Autenticación", y
`historial_intentos_acceso_bloqueado` más abajo.

**RLS / Policies:**
- `Ver el propio perfil o todos si admin` (SELECT): `id = app_current_user_id() OR es_admin()`.
- `Solo el admin gestiona perfiles`: sin cláusula `FOR`, aplica a
  INSERT/UPDATE/DELETE (y también SELECT) — `es_admin()` en `USING`/`WITH CHECK`.
- ~~`Ver entrenadores activos para poder reasignar`~~ — retirada (deuda
  técnica #49): exponía `nombre`/`email` de todos los entrenadores activos a
  cualquier autenticado (RLS no restringe columnas). Sustituida por
  `entrenadores_activos()`, que solo expone `id` y `nombre`.

**Triggers/Functions:** ninguno declarado directamente sobre esta tabla en
`schema.sql`. El alta de fila la dispara `al_crear_usuario`, un `AFTER INSERT`
sobre `auth.users` (no sobre `perfiles`) que ejecuta `gestionar_nuevo_usuario()`
— ver más abajo.

**Archivos que la usan:** prácticamente toda la app resuelve `rol` desde aquí
(`proxy.ts` no, pero sí `app/page.tsx`, `admin/layout.tsx`,
`app/api/*/route.ts`); `admin/entrenadores/*`, `admin/equipos/*` (selects de
entrenador principal/secundario, ya en contexto admin); la lista de
entrenadores para reasignar en `app/entrenador/sesion/[id]/page.tsx`
(prop de `PantallaSesion.tsx`) ya no consulta esta tabla directamente —
usa `entrenadores_activos()`; `app/entrenador/cuadrante/page.tsx` tampoco
la consulta directamente para el nombre del entrenador principal — usa
`nombres_perfiles()`.

---

## `equipos`

**Propósito:** cada equipo del club, con su clasificación deportiva y sus
entrenadores asignados.

**Estructura:** `id uuid PK`, `nombre text NOT NULL UNIQUE`, `tipo_liga text`
(check: `federado`|`ads`|`nacional`|`adultos`), `categoria text` (check: 7
valores, de `alevin` a `superliga2`), `genero text` (check:
`masculino`|`femenino`|`mixto`), `entrenador_principal_id` /
`entrenador_secundario_id` (FK a `perfiles`, `ON DELETE SET NULL`),
`created_at`.

**Relaciones:** `horarios_recurrentes`, `sesiones`, `partidos`,
`historial_reasignaciones` cuelgan de `equipo_id`.

**RLS:** `Lectura para autenticados` (SELECT, cualquier autenticado);
`Solo admin gestiona equipos` (todas las escrituras, `es_admin()`) — desde la
techdebt #152, `admin/equipos/*` ya no pasa por esta policy (RLS-bypass del
driver pg, ver sección "Equipos y horarios" más abajo).

**Archivos que la usan:** `admin/equipos/*` (CRUD, clasificación,
entrenadores), `admin/horarios/*`, `admin/cuadrante`, `entrenador/cuadrante`,
`entrenador/puntual` (para calcular `tipo_balon` vía
`tipoBalonDeEquipo()`), `lib/generarSesiones.ts`.

---

## `pabellones`

**Propósito:** instalación municipal (una dirección física) que agrupa una o
varias canchas.

**Estructura:** `id uuid PK`, `nombre text NOT NULL`, `direccion text`,
`created_at`.

**Relaciones:** `canchas.pabellon_id` (`ON DELETE CASCADE` — borrar un
pabellón borra sus canchas), `incidencias.pabellon_id` (`ON DELETE SET NULL`).

**RLS:** `Lectura para autenticados` — sigue siendo la protección real para la
lectura de `admin/pabellones/page.tsx` (aún en PostgREST); `Solo admin
gestiona pabellones` ya no protege ninguna escritura real, sustituida por un
chequeo explícito en `app/admin/pabellones/actions.ts` desde la techdebt
#153 (ver sección "Pabellones y canchas" más arriba) y también leída por
`app/api/importar-horarios/route.ts` desde la #154 (solo lectura, sin
chequeo de rol propio: ya viene detrás del `es_admin()` de esa ruta).

**Archivos que la usan:** `admin/pabellones/*`, todos los selectores de
pabellón/cancha (`admin/equipos/[id]`, `admin/horarios`, `admin/cuadrante`,
`entrenador/puntual`, `entrenador/incidencia/nueva`).

---

## `canchas`

**Propósito:** pista concreta dentro de un pabellón; unidad sobre la que se
lleva el inventario de balones.

**Estructura:** `id uuid PK`, `pabellon_id uuid NOT NULL` (FK,
`ON DELETE CASCADE`), `nombre text NOT NULL DEFAULT 'Pista única'`,
`balones_v4000 integer NOT NULL DEFAULT 0`,
`balones_v5000 integer NOT NULL DEFAULT 0`, `created_at`.

**Relaciones:** referenciada por `horarios_recurrentes`, `sesiones`,
`partidos` (todas `ON DELETE RESTRICT` — no se puede borrar una cancha con
entrenamientos u horarios asociados), `incidencias.cancha_id`
(`ON DELETE SET NULL`).

**RLS:** `Lectura para autenticados` — misma situación que `pabellones`: sigue
protegiendo la lectura vía PostgREST, pero `Solo admin gestiona canchas` ya no
protege ninguna escritura real, sustituida por un chequeo explícito en
`app/admin/pabellones/actions.ts` desde la techdebt #153 (ver sección
"Pabellones y canchas" más arriba).

**Archivos que la usan:** `admin/pabellones/*` (inventario editable),
`FilaCancha.tsx` (muestra disponibles = asignados − perdidos, calculado en
`admin/pabellones/page.tsx` a partir de `sesiones` y `partidos`), y de forma
indirecta por las RPC `balones_disponibles_cancha` /
`comprobar_conflicto_horario`.

**Nota de orden (issue #86):** `canchas` no tiene columna de orden
explícito ni ninguna consulta aplica `ORDER BY` sobre ella. Corregido en
cliente con `lib/ordenarCanchas.ts` (`ordenarPabellonesConCanchas()`, orden
natural numérico vía `localeCompare('es', { numeric: true })`), aplicado
tras cada consulta que trae `canchas` embebidas dentro de `pabellones` —
sin tocar esquema ni policies.

---

## `horarios_recurrentes`

**Propósito:** plantilla semanal ("el equipo X entrena los martes a las
17:00, 90 min, en la Pista 1") que genera sesiones automáticamente.

**Divergencia de nombre con la UI:** desde la feature #18, el front (admin y
entrenador) llama a esto "entrenamiento planificado" en todo el texto
visible; el modelo de datos, deliberadamente, no se renombró (tabla
`horarios_recurrentes`, columna `sesiones.horario_recurrente_id`, RPC
`borrar_horario_recurrente`). Renombrado completo pendiente — ver
`docs/TODO.md`, deuda técnica.

**Estructura:** `id uuid PK`, `equipo_id NOT NULL` (FK RESTRICT),
`cancha_id NOT NULL` (FK RESTRICT), `entrenador_habitual_id` (FK
`perfiles`, `SET NULL`), `dia_semana integer NOT NULL` (check 0–6),
`hora_inicio time NOT NULL`, `vigente_desde date NOT NULL DEFAULT CURRENT_DATE`,
`vigente_hasta date` (nullable = sin fin), `duracion_minutos integer NOT NULL
DEFAULT 90`, `created_at`.

**RLS:** `Lectura para autenticados`; `Solo admin gestiona horarios` ya no
protege ninguna escritura real — `admin/equipos/[id]/*` la sustituye por un
chequeo explícito desde la techdebt #152 (ver sección "Equipos y horarios"
más arriba) y `admin/horarios/*` (vista plana) desde la techdebt #154 (ver
sección "Horarios planificados e importación/exportación CSV" más arriba):
todos los escritores de esta tabla pasan ya por `lib/db/`.

**Triggers/Functions:** ninguna a nivel de tabla; se lee desde
`estadisticas_entrenadores()` para calcular "sesiones esperadas", desde
`asegurarSesionesDeHoy()` (código de aplicación) para generar `sesiones`, y
el borrado pasa por la RPC `borrar_horario_recurrente()` (en vez de un
`DELETE` directo) para poder resolver conflictos huérfanos de camino. Editar
`entrenador_habitual_id` desde el admin también dispara
`comprobar_reasignacion_sesion_planificada_hoy()` +
`sincronizar_entrenador_sesion_planificada_hoy()` (bug #71 / issue #79 —
detalle en la sección de funciones), para reconciliar la sesión de HOY de
ese horario si ya se había materializado con el entrenador anterior.

**Archivos que la usan:** `admin/horarios/*`, `admin/equipos/[id]/*`
(alta/edición desde la ficha del equipo, con comprobación de solapamiento en
el propio cliente; el borrado usa la RPC `borrar_horario_recurrente()`,
no un `.delete()` directo), `admin/cuadrante`, `entrenador/cuadrante`,
`app/api/exportar-horarios`, `app/api/importar-horarios`,
`lib/generarSesiones.ts`.

---

## `sesiones`

**Propósito:** registro de un entrenamiento concreto (generado desde un
horario recurrente, o puntual), con sus balones, estado y quién lo lleva.
Es la tabla central de la aplicación.

**Estructura:** `id uuid PK`, `horario_recurrente_id` (FK `SET NULL`, nulo =
puntual), `equipo_id NOT NULL` (FK RESTRICT), `cancha_id NOT NULL` (FK
RESTRICT), `entrenador_asignado_id` / `entrenador_real_id` (FK `perfiles`,
`SET NULL` — "asignado" es quien debería llevarla por horario, "real" es
quien la lleva de hecho tras posibles reasignaciones), `fecha_hora
timestamptz NOT NULL`, `modificada boolean DEFAULT false`,
`balones_recibidos integer`, `balones_perdidos integer NOT NULL DEFAULT 0`,
`balones_recibidos_confirmado boolean NOT NULL DEFAULT false` (una vez el
entrenador confirma manualmente, deja de recalcularse en automático),
`observaciones text`, `estado text NOT NULL DEFAULT 'pendiente'` (check:
`pendiente`|`en_curso`|`finalizada`|`cancelada`), `nota_horario_real text`,
`conflicto_aviso text`, `duracion_minutos integer`,
`tipo_balon text NOT NULL DEFAULT 'v4000'` (check `v4000`|`v5000`,
fijado en el momento de crear la sesión), `motivo_cancelacion text`
(check: 6 valores fijos — `ausencia_entrenador`, `faltan_jugadores`,
`problema_pabellon`, `climatologia_adversa`, `material_insuficiente`,
`otros` —, nulo salvo mientras `estado = 'cancelada'`), `created_at`,
`updated_at`.
Restricción única: `(horario_recurrente_id, fecha_hora)` — evita duplicar la
sesión de un mismo horario el mismo día.

**RLS:**
- `Entrenador ve sus sesiones o admin ve todas` (SELECT):
  `entrenador_asignado_id = app_current_user_id() OR entrenador_real_id = app_current_user_id() OR es_admin()`.
- `Segundo entrenador ve las sesiones de su equipo` (SELECT): vía subconsulta
  a `equipos.entrenador_secundario_id = app_current_user_id()`.
- `Admin inserta cualquier sesión, entrenador solo las suyas` (INSERT):
  `es_admin() OR entrenador_asignado_id = app_current_user_id()`.
- `Solo quien lleva la sesión ahora mismo puede editarla` (UPDATE):
  `entrenador_real_id = app_current_user_id() OR es_admin()`. Desde la deuda técnica
  #50, el `GRANT UPDATE` de la tabla para `anon`/`authenticated` está
  acotado a nivel de columna a `balones_recibidos`, `balones_perdidos`,
  `balones_recibidos_confirmado`, `nota_horario_real` y `estado` — las
  únicas que la aplicación escribe con `.update()` directo desde el cliente.
  El resto de columnas solo son alcanzables vía las RPC `SECURITY DEFINER`
  correspondientes (no sujetas a este `GRANT`, corren con los privilegios
  del owner). Riesgo residual (`estado` sigue en la lista, sin RPC propia
  para pendiente→en_curso/→finalizada) anotado en `docs/TODO.md`.
- `Solo admin borra sesiones` (DELETE): `es_admin()`. En la práctica solo se
  ejerce vía la RPC `borrar_entrenamiento_puntual()`, no con un `.delete()`
  directo desde el cliente.

**Triggers:**
- `al_cambiar_balones` (AFTER UPDATE) → `registrar_cambio_balones()`,
  que inserta en `historial_balones` si cambian `balones_recibidos` o
  `balones_perdidos`, usando `app.origen_cambio` (seteado por
  `actualizar_balones_automatico`) para distinguir manual/automático.
- `al_generar_sesion_recurrente_comprobar_conflicto` (AFTER INSERT, solo si
  `horario_recurrente_id IS NOT NULL`) → `comprobar_conflicto_al_generar_sesion()`.
  Comprueba, al materializarse perezosamente una sesión recurrente
  (`asegurarSesionesDeHoy()`), si ya existe otra sesión solapada en la misma
  cancha (típicamente un puntual creado antes de generarse este horario); si
  la hay, marca `conflicto_aviso` en ambas y crea una `incidencia` de tipo
  `conflicto_horario`, que dispara el email al admin. Cierra el hueco
  simétrico al de `crear_entrenamiento_puntual()`.

**Nota:** `duracion_minutos` se copia del horario planificado al generar la
sesión (`asegurarSesionesDeHoy()`) — antes se dejaba en `NULL`, y toda
comprobación de conflicto (`coalesce(duracion_minutos, 90)`) trataba
cualquier horario como si durara 90 minutos exactamente, dando falsos
conflictos con el siguiente horario de la misma cancha.

**Archivos que la usan:** `lib/generarSesiones.ts` (alta),
`app/entrenador/page.tsx`, `app/entrenador/sesion/[id]/*` (edición de
balones, reasignación, cancelación, finalización), `app/entrenador/puntual`
(alta vía RPC), `admin/cuadrante` (lectura + borrado de puntuales vía RPC
`borrar_entrenamiento_puntual`, `BotonBorrarPuntual.tsx`), `admin/equipos/[id]`
(histórico de puntuales + borrado, `FilaEntrenamientoPuntual.tsx`),
`admin/estadisticas` (vía RPC `estadisticas_entrenadores`),
`admin/pabellones` (cálculo de disponibles).

---

## `horarios_ocurrencias_canceladas`

**Propósito:** cancela una ocurrencia FUTURA de un horario planificado que
todavía no tiene sesión generada (las sesiones recurrentes se materializan
de forma perezosa, solo la de "hoy"), sin crear ninguna fila de `sesiones`
para ello — evita una sesión vacía que solo existiría para poder cancelarla.
Mientras exista la fila, esa fecha se ignora en la detección de conflictos
(`comprobar_conflicto_horario()`, `crear_entrenamiento_puntual()`) y no
cuenta como hueco ocupado: quien cree un puntual en ese hueco no ve ningún
aviso de solapamiento.

**Estructura:** `horario_recurrente_id uuid NOT NULL` (FK `CASCADE`),
`fecha date NOT NULL`, `motivo text NOT NULL` (check: mismos 6 valores que
`sesiones.motivo_cancelacion`), `cancelado_por` (FK `perfiles`, `SET NULL`),
`fecha_hora timestamptz NOT NULL DEFAULT now()`. Clave primaria compuesta
`(horario_recurrente_id, fecha)` — como mucho una cancelación activa por
ocurrencia.

**RLS:** `Lectura para autenticados` (mismo patrón que `horarios_recurrentes`
— el contenido no es más sensible). Sin policy de escritura: solo se
inserta/borra desde `cancelar_ocurrencia_horario()` /
`deshacer_cancelacion_ocurrencia()` (`SECURITY DEFINER`).

**Ciclo de vida:** cuando llega el día y `asegurarSesionesDeHoy()`
materializa la sesión de esa ocurrencia, la crea directamente con
`estado = 'cancelada'` y el mismo motivo, y borra la fila de esta tabla — a
partir de ahí `sesiones.estado` es la única fuente de verdad para esa
ocurrencia (ver `docs/CURRENT_STATE.md`, riesgos técnicos).

**Archivos que la usan:** `lib/generarSesiones.ts` (lectura + borrado al
materializar), `app/entrenador/cuadrante/*` (oculta del todo las ocurrencias
con una fila aquí; botón "Cancelar" → RPC `cancelar_ocurrencia_horario`),
`app/admin/cuadrante/page.tsx` (muestra la ocurrencia con etiqueta
"Cancelado" en vez de ocultarla).

---

## `historial_cancelaciones`

**Propósito:** evento independiente por cada cancelación o "deshacer" de un
entrenamiento (ya materializado como sesión, o una ocurrencia futura de un
horario planificado sin sesión todavía), con motivo, quién y cuándo — mismo
patrón que `historial_reasignaciones` (tabla de eventos, no se infiere del
estado actual).

**Estructura:** `id uuid PK`, `sesion_id` (FK `sesiones`, `CASCADE`, nulo si
la cancelación fue de una ocurrencia sin materializar), `horario_recurrente_id`
(FK `SET NULL`), `fecha_ocurrencia date` (nulo salvo para el caso sin
sesión), `equipo_id` / `cancha_id` (FK `SET NULL`), `accion text NOT NULL`
(check: `cancelada`|`deshecha`), `motivo text` (check condicionado: si
`accion = 'cancelada'`, uno de los 6 motivos de cancelación; si
`accion = 'deshecha'`, uno de los 2 motivos de deshacer —
`ya_no_aplica_motivo` | `cancelado_por_error`, obligatorio desde la
ampliación de issue #4), `actor_id` (FK `perfiles`, `SET NULL`), `fecha_hora
timestamptz NOT NULL DEFAULT now()`.

**RLS:** `Solo admin ve el historial de cancelaciones` (SELECT,
`es_admin()`). Sin policy de escritura — se inserta únicamente desde
`cancelar_entrenamiento()`, `deshacer_cancelacion_entrenamiento()`,
`cancelar_ocurrencia_horario()` y `deshacer_cancelacion_ocurrencia()`
(todas `SECURITY DEFINER`).

**Archivos que la usan:** ninguna pantalla del admin la consulta todavía
(igual que `historial_balones`, es de solo escritura desde la aplicación
actual — pendiente una pantalla de auditoría si se necesita en el futuro).

---

## `partidos`

**Propósito:** modelo de datos para partidos (con su propia gestión de
balones), **preparado pero sin interfaz construida** — ver
`docs/CURRENT_STATE.md`.

**Estructura:** `id uuid PK`, `equipo_id NOT NULL` (FK RESTRICT),
`cancha_id NOT NULL` (FK RESTRICT), `rival text NOT NULL`,
`fecha_hora timestamptz NOT NULL`, `entrenador_id` (FK `perfiles`,
`SET NULL`), `balones_entregados integer`, `todos_devueltos boolean`,
`balones_no_devueltos integer NOT NULL DEFAULT 0`,
`estado text NOT NULL DEFAULT 'pendiente'` (check
`pendiente`|`en_curso`|`finalizado`), `tipo_balon text NOT NULL
DEFAULT 'v4000'` (check `v4000`|`v5000`), `created_at`, `updated_at`.

**RLS:**
- `Entrenador ve sus partidos o admin ve todos` (SELECT):
  `entrenador_id = app_current_user_id() OR es_admin()`.
- `Entrenador actualiza su partido o admin todos` (UPDATE): igual condición.
- `Solo admin crea o borra partidos` (INSERT): `es_admin()`.
- `Solo admin borra partidos` (DELETE): `es_admin()`.

**Archivos que la usan:** `app/entrenador/incidencia/nueva/actions.ts`
(`cargarContextoIncidencia()` lee contexto si recibe `partidoId` por query
param, pero nada del código genera ese enlace) y `lib/notificarIncidencia.ts`
(mismo caso, solo lectura de contexto para el email). Ninguna pantalla de
alta/edición.

---

## `incidencias`

**Propósito:** reporte de un problema (red, poste, material, u otra, o un
conflicto de horario detectado automáticamente) en una instalación, asociado
a una sesión, un partido, o de forma independiente a un pabellón/cancha.

**Estructura:** `id uuid PK`, `sesion_id` (FK `sesiones`, `CASCADE`),
`partido_id` (FK `partidos`, `CASCADE`), `tipo text NOT NULL`,
`descripcion text`, `foto_url text`, `foto_error text` (registra que se
quiso subir una foto y falló, sin perder la incidencia),
`estado text NOT NULL DEFAULT 'abierta'` (check `abierta`|`resuelta`),
`reportado_por` (FK `perfiles`, `SET NULL`), `fecha_hora timestamptz`,
`pabellon_id` (FK `SET NULL`), `cancha_id` (FK `SET NULL`),
`resuelta_en timestamptz` (nulo mientras está abierta), `resuelta_por` (FK
`perfiles`, `SET NULL` — nulo si el cierre fue automático, el admin que la
marcó resuelta a mano si no). Checks: `incidencia_max_un_origen` (no puede
tener sesión Y partido a la vez), `incidencia_tiene_ubicacion` (debe tener
sesión, partido, o pabellón).

**RLS:**
- `Cualquier autenticado puede reportar una incidencia` (INSERT):
  `app_current_user_id() IS NOT NULL AND reportado_por = app_current_user_id() AND
  puede_reportar_incidencia(sesion_id, partido_id)` — desde la deuda técnica
  #48. `puede_reportar_incidencia()` reutiliza el mismo criterio que
  `cancelar_entrenamiento()` y funciones similares (admin, entrenador
  asignado/real de la sesión, o principal/secundario del equipo de la
  sesión/partido); si no hay `sesion_id` ni `partido_id` (incidencia
  general de pabellón/cancha), permite a cualquier autenticado.
- `Ver incidencias propias o todas si admin` (SELECT):
  `reportado_por = app_current_user_id() OR es_admin()`.
- `Solo admin actualiza o resuelve incidencias` (UPDATE): `es_admin()`.
- No hay policy de DELETE → nadie puede borrar incidencias vía API con RLS
  (solo `service_role` la saltaría).

**Triggers:**
- `al_cambiar_estado_incidencia` (BEFORE UPDATE, solo si `estado` cambia) →
  `registrar_resolucion_incidencia()`. Cuando `estado` pasa a `resuelta`,
  fija `resuelta_en = now()` y decide `resuelta_por` según
  `app.origen_incidencia` (mismo patrón que `app.origen_cambio` en
  `historial_balones`): si vale `'automatico'` (lo fijan
  `cancelar_entrenamiento()`, `borrar_horario_recurrente()` y
  `borrar_entrenamiento_puntual()` antes de resolver incidencias como
  efecto colateral), `resuelta_por` queda `null`; en cualquier otro caso
  (el botón "Marcar resuelta" de `/admin/incidencias`) se atribuye a
  `app_current_user_id()`. Si `estado` vuelve a `abierta` (reabrir), limpia ambos
  campos.

**Archivos que la usan:** `entrenador/incidencia/nueva/FormularioIncidencia.tsx`
(alta + subida a Storage), `admin/incidencias/*` (listado, filtros,
resolución manual — `resuelta_en`/`resuelta_por` los rellena el trigger;
`FilaIncidencia.tsx` muestra ambas fechas y, si está resuelta, "automático"
o "Nombre (admin)"), `lib/notificarIncidencia.ts` (lectura para el email),
`crear_entrenamiento_puntual()` y el trigger
`al_generar_sesion_recurrente_comprobar_conflicto` (insertan incidencias de
tipo `conflicto_horario` al detectar un solapamiento), `cancelar_entrenamiento()`,
`borrar_horario_recurrente()` y `borrar_entrenamiento_puntual()` (las
resuelven automáticamente cuando el solapamiento deja de existir, vía
`sesion_sigue_en_conflicto()`). Al borrar una sesión puntual, su propia
incidencia `conflicto_horario` abierta (si la tiene) se resuelve y se
desvincula (`sesion_id = null`, reasociada a `pabellon_id`/`cancha_id`)
**antes** de borrar la fila, para que sobreviva a la cascada sin resolverse;
el resto de incidencias de esa sesión sí desaparecen en cascada.

---

## `historial_balones`

**Propósito:** auditoría de cada cambio de `balones_recibidos` /
`balones_perdidos` en `sesiones`, con distinción manual/automático.

**Estructura:** `id uuid PK`, `sesion_id NOT NULL` (FK `CASCADE`),
`campo text NOT NULL` (check: `balones_recibidos`|`balones_perdidos`),
`valor_anterior` / `valor_nuevo integer`, `cambiado_por` (FK `perfiles`, sin
`ON DELETE` explícito → `NO ACTION`), `fecha_hora`, `origen text NOT NULL
DEFAULT 'manual'` (check `manual`|`automatico`).

**RLS:** `Solo admin ve el historial de balones` (SELECT, `es_admin()`). No
hay policy de INSERT/UPDATE/DELETE — solo se escribe vía el trigger
`registrar_cambio_balones()`, que corre `SECURITY DEFINER` y por tanto no
está sujeto al RLS del usuario que disparó el UPDATE en `sesiones`.

**Archivos que la usan:** ninguna pantalla del admin la consulta
directamente — No encontrado ningún componente que lea `historial_balones`
(solo se escribe, vía el trigger). Es una tabla de auditoría "de solo
escritura" desde la aplicación actual. Sus filas desaparecen en cascada si
se borra la sesión a la que pertenecen (`borrar_entrenamiento_puntual()`).

---

## `historial_reasignaciones`

**Propósito:** evento independiente por cada reasignación de sesión, para
poder sacar estadísticas de quién cede sesiones con más frecuencia (no se
infiere del estado actual de `sesiones`, que solo refleja el último cambio).

**Estructura:** `id uuid PK`, `sesion_id` (FK `CASCADE`), `equipo_id` (FK
`SET NULL`), `entrenador_anterior_id` / `entrenador_nuevo_id` (FK
`perfiles`, `SET NULL`), `reasignado_por` (FK `SET NULL`), `fecha_hora`.

**RLS:** `Solo admin ve el historial de reasignaciones` (SELECT). Sin policy
de escritura — se inserta únicamente desde `reasignar_sesion()`
(`SECURITY DEFINER`).

**Archivos que la usan:** `admin/reasignaciones/page.tsx` (historial +
ranking de quién cede más). Sus filas desaparecen en cascada si se borra la
sesión a la que pertenecen (`borrar_entrenamiento_puntual()`).

---

## `historial_intentos_acceso_bloqueado`

**Propósito:** auditoría de cada intento de acceso bloqueado por tratarse de
un perfil `activo = false` (issue #8) — login con contraseña correcta, o
solicitud de recuperación de contraseña. No cubre el email que no
corresponde a ningún perfil (ese caso no cambia de comportamiento ni se
registra) ni el corte de sesión a mitad de uso que hace `proxy.ts` (no
pedido por los criterios de aceptación de la historia).

**Estructura:** `id uuid PK`, `email text NOT NULL`, `perfil_id` (FK
`perfiles`, `ON DELETE SET NULL` — mismo criterio que `historial_reasignaciones`),
`tipo text NOT NULL` (check: `login`|`recuperacion_contrasena`),
`fecha_hora timestamptz NOT NULL DEFAULT now()`.

**RLS:** `Solo admin ve el historial de intentos de acceso bloqueado`
(SELECT, `es_admin()`). Sin policy de escritura para el cliente — a
diferencia del resto de tablas de histórico del esquema (que se escriben
desde una función `SECURITY DEFINER`), decisión explícita de Oiane (issue
#8) para no acoplar esta comprobación a una función SQL nueva de cara a una
futura reducción de la dependencia de RLS/Postgres. Hasta la techdebt #118
este código vivía en dos rutas API (`app/api/auth/comprobar-acceso`,
`app/api/auth/registrar-intento-login-bloqueado`) llamadas por `fetch()`
desde el navegador, con el insert hecho con `SUPABASE_SERVICE_ROLE_KEY` para
saltarse el RLS (que no tiene policy de INSERT); desde la techdebt #151 el
insert va vía `lib/db/` (conexión como `postgres`, RLS no aplica en
absoluto — ver "Driver Postgres directo" más arriba), invocado directamente
por los Server Actions de `lib/actions/auth.ts`, sin ruta API de por medio
ni service role key.

**Archivos que la usan:** ninguna pantalla del admin la consulta todavía
(mismo patrón "de solo escritura desde la aplicación" que `historial_balones`
— se consulta directamente en Supabase). Se escribe desde
`comprobarAccesoBloqueadoPorEmail()` (tipo `recuperacion_contrasena`, llamada
por el Server Action `solicitarRecuperacion()` antes de disparar
`resetPasswordForEmail`) y desde `comprobarBloqueoTrasLogin()` (tipo `login`,
llamada por el Server Action `iniciarSesion()` justo tras detectar
`activo = false` en el propio perfil, antes de cerrar la sesión) — ambas en
`lib/auth/accesoBloqueado.ts`.

---

## Funciones

Todas concedidas (`GRANT`) a `anon`, `authenticated` y `service_role` por
defecto de Supabase; la seguridad real la da la lógica interna
(`app_current_user_id()`, `es_admin()`), no el `GRANT`.

- **`app_current_user_id()`** — `SQL STABLE` (techdebt #150, sub-issue
  119.2 de la épica #33/#119 "Independencia de Supabase"). Shim de
  compatibilidad: `coalesce(nullif(current_setting('app.current_user_id',
  true), '')::uuid, auth.uid())`. Mientras ningún llamador fije
  `app.current_user_id` (la variable de sesión que ya prepara
  `lib/db/conTransaccion()`, techdebt #149, sin ningún llamador real
  todavía), se comporta exactamente como `auth.uid()` — no-op por
  construcción. Sustituye a `auth.uid()` en las 13 funciones `SECURITY
  DEFINER` que lo usaban y en 9 policies, y a `auth.role() =
  'authenticated'` (equivalente: `app_current_user_id() IS NOT NULL`) en
  las 6 policies de lectura para autenticados + la de inserción de
  incidencias generales — sin cambiar ningún criterio de permiso. Pensada
  para dejar de depender de `auth.uid()` módulo a módulo (sub-issues
  119.3 en adelante) sin romper a los llamadores que aún no hayan migrado.
- **`es_admin()`** — `SQL STABLE SECURITY DEFINER`, `SET "search_path" TO
  'public'` (fijado en la deuda técnica #47). Comprueba si
  `app_current_user_id()` tiene `rol='admin'` en `perfiles`. Es la base de
  casi todas las policies.
- **`entrenadores_activos()`** — `SQL STABLE SECURITY DEFINER`, `SET
  "search_path" TO 'public'`. Devuelve solo `id` y `nombre` de los
  `perfiles` con `rol='entrenador' AND activo=true`, ordenados por nombre.
  Sustituye el acceso directo a `perfiles` desde sesiones no admin
  (deuda técnica #49), que exponía también `email` sin poder restringirlo
  por RLS.
- **`nombres_perfiles(p_ids)`** — `SQL STABLE SECURITY DEFINER`, `SET
  "search_path" TO 'public'`. Mismo patrón que `entrenadores_activos()`
  (expone solo `id` y `nombre`) pero por lista explícita de ids — necesaria
  para resolver el nombre de un entrenador aunque esté desactivado, y para
  evitar el bloqueo del RLS de `perfiles` que sufre un `join` embebido
  directo hecho desde la sesión de un entrenador cualquiera (issue #71).
  Resuelve de una sola llamada todos los nombres de entrenador que puedan
  hacer falta en un cuadrante (principal y secundario del equipo, habitual
  del horario, real de la sesión o del puntual) — usada desde
  `app/entrenador/cuadrante/page.tsx` y `app/admin/cuadrante/page.tsx`.
- **`balones_disponibles_cancha(cancha_id, tipo_balon)`** — calcula
  balones asignados menos perdidos en sesiones/partidos de ese tipo. Única
  versión vigente desde la deuda técnica #43.
- **`sesion_sigue_en_conflicto(p_sesion_id)`** — `PLPGSQL STABLE SECURITY
  DEFINER`. Helper compartido: responde si una sesión concreta sigue
  solapándose con cualquier otra sesión activa o con algún
  `horarios_recurrentes` vigente sin materializar ese día (mismo criterio de
  dos fuentes que usan `comprobar_conflicto_horario()` /
  `crear_entrenamiento_puntual()`, incluido el contraste contra ocurrencias
  de ayer/hoy/mañana para horarios que cruzan la medianoche, bug #10). La
  usan `cancelar_entrenamiento()` y `borrar_horario_recurrente()` para
  decidir si un aviso ya se puede resolver.
- **`cancelar_entrenamiento(p_sesion_id, p_motivo)`** — `PLPGSQL SECURITY
  DEFINER`. Sustituye al `UPDATE` directo para cancelar un entrenamiento
  (issue #4). Comprueba permiso — `es_admin()`, ser
  `entrenador_real_id`/`entrenador_asignado_id`, o principal/secundario del
  equipo (comparaciones con `app_current_user_id()` envueltas en `coalesce(...,
  false)` desde el bug #105) —, rechaza cancelar una sesión `finalizada`,
  pone `estado = 'cancelada'`, guarda `p_motivo`, limpia `conflicto_aviso`
  propio, inserta el evento en `historial_cancelaciones`
  (`accion = 'cancelada'`), marca `app.origen_incidencia = 'automatico'`, y
  resuelve (vía `sesion_sigue_en_conflicto()`) sus propias incidencias de
  `conflicto_horario` y las de otras sesiones de la misma cancha que ya no
  tengan con qué solaparse. Devuelve los `id` de las incidencias resueltas,
  para que el cliente dispare un email de "conflicto resuelto" por cada una
  y, aparte, `notificarHuecoLiberado()`.
- **`deshacer_cancelacion_entrenamiento(p_sesion_id, p_motivo)`** —
  `PLPGSQL SECURITY DEFINER` (issue #4). Mismo permiso que
  `cancelar_entrenamiento()` (mismo fix de `coalesce` del bug #105). Exige
  `estado = 'cancelada'` y que `sesion_sigue_en_conflicto()` devuelva
  `false` (nadie ha ocupado ya el hueco); revierte `estado = 'pendiente'`,
  limpia `motivo_cancelacion` e inserta el evento en
  `historial_cancelaciones` (`accion = 'deshecha'`, con `p_motivo` — uno de
  `ya_no_aplica_motivo` | `cancelado_por_error`). El cliente, tras deshacer,
  dispara `notificarHuecoOcupado()`.
- **`cancelar_ocurrencia_horario(p_horario_id, p_fecha, p_motivo)`** /
  **`deshacer_cancelacion_ocurrencia(p_horario_id, p_fecha, p_motivo)`** —
  `PLPGSQL SECURITY DEFINER` (issue #4). Cancelan/deshacen una ocurrencia
  FUTURA de un horario planificado que todavía no tiene sesión generada,
  sin crear ninguna fila de `sesiones` — insertan/borran en
  `horarios_ocurrencias_canceladas` y registran el evento en
  `historial_cancelaciones`. Permiso: `es_admin()`, entrenador
  principal/secundario del equipo del horario, o
  `horarios_recurrentes.entrenador_habitual_id = app_current_user_id()` (issue #80,
  mismo criterio combinado que `cancelar_entrenamiento()`, mismo fix
  `coalesce` del bug #105). `cancelar_ocurrencia_horario` rechaza la
  llamada si ya existe una sesión generada para esa fecha.
  `deshacer_cancelacion_ocurrencia` exige `p_motivo` y comprueba (vía
  `comprobar_conflicto_horario()`) que nadie haya ocupado ya el hueco antes
  de borrar el override. Expuesta desde `app/entrenador/cuadrante` vía
  `BotonDeshacerCuadrante.tsx`.
- **`borrar_entrenamiento_puntual(p_sesion_id)`** — `PLPGSQL SECURITY
  DEFINER`. Sustituye a un `.delete()` directo para el borrado de
  entrenamientos puntuales por el admin. Comprueba `es_admin()`, rechaza la
  operación si la sesión no es puntual. Marca
  `app.origen_incidencia = 'automatico'`; si la sesión tiene su propia
  incidencia `conflicto_horario` abierta, la resuelve y desvincula
  (`sesion_id = null`, reasociada a cancha/pabellón, con el equipo
  capturado antes de borrar como texto en la propia `descripcion`) **antes**
  de borrar la sesión, para que sobreviva al `ON DELETE CASCADE`. El resto
  de `incidencias`, `historial_balones` e `historial_reasignaciones` de la
  sesión sí caen en cascada. Después resuelve, igual que
  `borrar_horario_recurrente()`, los avisos huérfanos de otras sesiones de
  la misma cancha. Devuelve los `id` de todas las incidencias resueltas. La
  UI muestra un aviso de confirmación reforzado si la sesión ya tiene
  `balones_perdidos > 0` o incidencias abiertas (se pierden al borrar, a
  diferencia de cancelar).
- **`borrar_horario_recurrente(p_horario_id)`** — `PLPGSQL SECURITY
  DEFINER`. Sustituye al `.delete()` directo. Comprueba `es_admin()`, borra
  el horario (las sesiones ya generadas quedan con
  `horario_recurrente_id = null` por `ON DELETE SET NULL`); marca
  `app.origen_incidencia = 'automatico'`; revisa todas las sesiones activas
  de esa cancha con `conflicto_aviso` no nulo, resolviendo (vía
  `sesion_sigue_en_conflicto()`) las que ya no tengan con qué solaparse.
  Devuelve los `id` de las incidencias resueltas.
- **`comprobar_conflicto_horario(cancha_id, fecha_hora, duracion_minutos)`**
  — devuelve las sesiones y horarios recurrentes que se solapan en esa
  cancha. Única versión vigente desde la deuda técnica #43; consulta tanto
  `sesiones` como `horarios_recurrentes` (una ocurrencia sin sesión
  generada todavía es visible para el chequeo), excluyendo las sesiones
  **canceladas** y cualquier ocurrencia con fila en
  `horarios_ocurrencias_canceladas` para esa fecha (issue #4). El contraste
  contra `horarios_recurrentes` comprueba las ocurrencias de ayer, hoy y
  mañana (relativas a la fecha local de `p_fecha_hora`), no solo el
  `dia_semana` exacto — cubre horarios que cruzan la medianoche (bug #10).
  El texto de hora que devuelve usa `at time zone 'Europe/Madrid'` (bug de
  zona horaria corregido, ver también `crear_entrenamiento_puntual()` y
  `lib/notificarIncidencia.ts`). Script: `supabase/conflicto_horario_medianoche.sql`.
- **`comprobar_conflicto_al_generar_sesion()`** — función de trigger (ver
  trigger homónimo en `sesiones`), complemento simétrico de lo anterior:
  comprueba conflictos al materializarse una sesión recurrente. No hace
  nada si la sesión nace ya `cancelada` (issue #4).
- **`crear_entrenamiento_puntual(equipo_id, cancha_id, fecha_hora, balones_recibidos, duracion_minutos, tipo_balon)`**
  — `PLPGSQL SECURITY DEFINER`. Inserta la sesión puntual con `app_current_user_id()`
  como entrenador asignado y real, detecta conflictos (contra `sesiones` y
  `horarios_recurrentes` no materializados, con el mismo mecanismo de
  ocurrencias de ayer/hoy/mañana del bug #10) y, si los hay, marca
  `conflicto_aviso` tanto en las sesiones afectadas como en la propia sesión
  recién creada, y crea una `incidencia` de tipo `conflicto_horario`. Única
  versión vigente desde la deuda técnica #43. El aviso sigue siendo
  "blando": nunca bloquea la creación, por diseño (ver
  `docs/PROJECT_HISTORY.md`). Tras la llamada RPC,
  `crearEntrenamientoPuntual()` (`app/entrenador/puntual/actions.ts`)
  comprueba si se creó esa incidencia y, si es así, llama directamente a
  `notificarIncidencia()` (`lib/notificarIncidencia.ts`) — la propia
  función SQL no envía el correo.
- **`cuadrante_entrenamientos_puntuales(desde, hasta)`** — `SQL STABLE
  SECURITY DEFINER`. Expone solo los campos no sensibles de las sesiones
  puntuales de todo el club (nombre de equipo, liga, categoría, entrenador
  principal, pabellón/cancha, `estado`, `motivo_cancelacion`,
  `entrenador_real_id`, `duracion_minutos`), para que cualquier entrenador
  vea el cuadrante completo sin acceso directo a `sesiones` (issue #4:
  ya no filtra `estado <> 'cancelada'`, para mostrar en vez de ocultar las
  canceladas con su motivo; issue #71: expone `entrenador_real_id` para
  calcular el rol correcto en vez de mostrar siempre al principal del
  equipo; issue #12: expone `duracion_minutos`).
  `entrenador_principal_nombre` se mantiene por compatibilidad pero ninguna
  pantalla lo consume ya (ambos cuadrantes resuelven los nombres con
  `nombres_perfiles()`).
- **`estadisticas_entrenadores(desde, hasta[, tipo_liga])`** — `PLPGSQL
  SECURITY DEFINER`, exige `es_admin()` internamente. Calcula sesiones
  esperadas (desde `horarios_recurrentes`, sin filtrar `sesiones`),
  registradas (cualquier sesión existente en el rango, **incluidas las
  canceladas** — ver "Inconsistencias" más abajo), balones perdidos y
  reasignaciones, todo por entrenador.
- **`reasignar_sesion(sesion_id, nuevo_entrenador_id)`** — `PLPGSQL SECURITY
  DEFINER`. Rechaza explícitamente reasignar una sesión `cancelada` (issue
  #4 — "tomar el hueco" pasa a ser siempre crear un entrenamiento puntual
  nuevo). Comprueba que quien llama es admin, el asignado, el real, o el
  segundo entrenador del equipo (mismo fix `coalesce` del bug #105);
  actualiza `entrenador_real_id` y, si la sesión no está finalizada, la
  vuelve a `pendiente` y resetea `balones_recibidos_confirmado`; registra el
  evento en `historial_reasignaciones`.
- **`comprobar_reasignacion_sesion_planificada_hoy(p_horario_id,
  p_nuevo_entrenador_habitual_id)`** / **`sincronizar_entrenador_sesion_planificada_hoy(p_horario_id,
  p_deshacer_reasignacion)`** — `PLPGSQL SECURITY DEFINER`, ambas
  restringidas a `es_admin()` (bug #71, ampliadas en la feature #79). Antes
  de guardar un cambio de `entrenador_habitual_id`, la primera comprueba (de
  solo lectura, recibiendo el candidato como parámetro para no depender de
  guardar antes de preguntar) si la sesión de HOY de ese horario ya fue
  reasignada manualmente a un tercero distinto tanto del entrenador
  asignado original como del candidato — el cliente usa el resultado para
  decidir si hace falta preguntar. Si coincide con el candidato (caso A), no
  hace falta preguntar. La segunda, llamada después de guardar, sincroniza
  siempre `entrenador_asignado_id`/`entrenador_real_id` con el nuevo
  habitual si no había reasignación en conflicto (o si coincidía, caso A),
  sin tocar `historial_reasignaciones`; si había un tercero distinto
  (caso B), deja la sesión intacta salvo que `p_deshacer_reasignacion =
  true`. Ambas consideran la sesión de HOY solo mientras esté `pendiente` o
  `en_curso` y no haya arrancado todavía. Cuando de verdad sustituye a un
  entrenador ya reasignado (caso B, "cambiar también esta sesión"), devuelve
  el contexto para que el cliente dispare el email al saliente
  (`notificarCambioEntrenadorSesion()`). En el cliente, el aviso al admin es
  un modal propio con tres botones ("Cambiar también esta sesión", "Solo
  futuros entrenamientos", "Cancelar") —
  `app/admin/horarios/ModalConflictoEntrenadorHabitual.tsx` — cuyo estado
  vive en el hook `useDecisionCambioEntrenador()`
  (`lib/sincronizarEntrenadorHorario.ts`). Llamadas desde
  `app/admin/horarios/FilaHorario.tsx` y
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`.
- **`actualizar_balones_automatico(sesion_id, valor)`** — `PLPGSQL SECURITY
  DEFINER`. Actualiza `balones_recibidos` marcando el origen como
  `automatico` (vía `set_config('app.origen_cambio', ...)`) para que el
  trigger de auditoría lo distinga de un cambio manual. Comprueba
  `es_admin()`, o `entrenador_asignado_id`/`entrenador_real_id = app_current_user_id()`
  (mismo fix `coalesce` del bug #105).
- **`registrar_cambio_balones()`** — trigger function, inserta en
  `historial_balones` cuando cambian los campos de balones. `v_origen` se
  calcula con `coalesce(nullif(current_setting('app.origen_cambio', true),
  ''), 'manual')` (bug #159): `current_setting(..., true)` puede devolver
  `''` en vez de `NULL` en una conexión reutilizada del pool de PostgREST
  que ya ejecutó antes `actualizar_balones_automatico()` en la misma
  sesión de Postgres (quirk de los GUC personalizados tras un
  `set_config(..., true)` ya confirmado) — sin el `nullif`, esa `''` se
  insertaba tal cual en `historial_balones.origen` y violaba su check
  (`manual`|`automatico`).
- **`registrar_resolucion_incidencia()`** — trigger function sobre
  `incidencias` (`al_cambiar_estado_incidencia`, `BEFORE UPDATE`). Cuando
  `estado` pasa a `resuelta`, fija `resuelta_en` y decide `resuelta_por`
  igual que `registrar_cambio_balones()` decide `origen` para
  `historial_balones` — vía `app.origen_incidencia`, con el mismo
  `nullif` defensivo del bug #159 (aquí no hay check constraint que
  violar, pero es el mismo patrón latente).
- **`puede_reportar_incidencia(p_sesion_id, p_partido_id)`** — `PLPGSQL
  STABLE SECURITY DEFINER` (deuda técnica #48). Comprueba si quien llama
  tiene relación con la sesión o el partido indicado (admin, entrenador
  asignado/real de la sesión, entrenador del partido, o
  principal/secundario del equipo correspondiente; mismo fix `coalesce` del
  bug #105); si ambos parámetros son `NULL` (incidencia general), devuelve
  `true` siempre. Usada en la `WITH CHECK` de la policy de INSERT de
  `incidencias`.
- **`gestionar_nuevo_usuario()`** — `PLPGSQL SECURITY DEFINER`. Inserta un
  `perfiles` a partir de un nuevo `auth.users`. Disparada por el trigger
  `al_crear_usuario` (`AFTER INSERT ON auth.users FOR EACH ROW`), que vive
  en el esquema `auth` (no en `public`, issue #46).

---

## Riesgos de seguridad detectados en las Policies

1. ~~**UPDATE de `sesiones` sin restricción de columnas.**~~ — corregido
   (deuda técnica #50): el `GRANT UPDATE` para `anon`/`authenticated` está
   acotado a nivel de columna a las que la aplicación escribe por
   `.update()` directo. Riesgo residual menor de `estado` sin RPC propia,
   ver `docs/TODO.md`.
2. **INSERT de `sesiones` no valida `entrenador_real_id`.** La policy de
   INSERT solo exige `entrenador_asignado_id = app_current_user_id()`; un entrenador
   podría, en teoría, insertar una fila con `entrenador_real_id` apuntando a
   otra persona. La aplicación nunca hace esto (usa siempre `app_current_user_id()` en
   ambos campos), pero no está impedido por RLS.
3. ~~**INSERT de `incidencias` no comprueba pertenencia.**~~ — corregido
   (deuda técnica #48): exige ahora `reportado_por = app_current_user_id()` y
   `puede_reportar_incidencia(sesion_id, partido_id)`.
4. ~~**Exposición de email de entrenadores.**~~ — corregido (deuda técnica
   #49): la policy que exponía `nombre`/`email` de todos los entrenadores
   activos fue retirada; sustituida por `entrenadores_activos()`.

## Inconsistencias detectadas entre código/esquema y `PROJECT_HISTORY.md`

- El backlog heredado pide "excluir entrenamientos cancelados del cálculo de
  sesión esperada sin registrar". En el código actual de
  `estadisticas_entrenadores()`, `sesiones_filtradas` **no** filtra por
  `estado`, así que una sesión cancelada sigue contando como "registrada"
  (tiene una fila) y por tanto no penaliza el cumplimiento. El problema tal y
  como está descrito en el histórico no se reproduce leyendo el SQL actual —
  recomendable confirmarlo con datos reales antes de priorizar un cambio.
