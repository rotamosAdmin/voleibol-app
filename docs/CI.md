# Base de datos y CI

## Sincronización con cada club

Cambios de esquema (tablas, funciones, RLS, triggers) se versionan con
`node-pg-migrate`, no con el CLI de Supabase (`supabase/migrations/` no
recibe ficheros nuevos desde la techdebt #157 — solo queda como historial).

Cada club es un proyecto Supabase propio (la app es monoclub), así que cada
migración se aplica club a club. La base local de los tests es la de
`.env.test` (`127.0.0.1:54322`).

Procedimiento paso a paso para dar de alta un club nuevo y rutina de cada
migración en todos los clubes: `docs/INSTALACION_CLUB.md` (feature #787).
Esta sección explica qué hace cada comando por dentro.

### Un entorno por club (feature #785)

Las variables de cada club van en `.env.local.<club>` (minúsculas, números y
guiones; ignorado por git), a partir de la plantilla versionada
`.env.club.example`, que explica de dónde sale cada una. La base local puede
ser un club más (p. ej. `.env.local.desa`, con las URLs de `127.0.0.1`).

| Comando | Qué hace |
|---------|----------|
| `npm run dev:club -- <club> [opciones de next dev]` | `next dev` contra ese club |
| `npm run migrate:club -- <club> [--dry-run]` | `node-pg-migrate up` en ese club |
| `npm run migrate:club -- <club> down` | revierte la última migración en ese club |
| `npm run migrate:clubes -- --dry-run` | lo pendiente en todos los clubes (solo `--dry-run`) |
| `npm run esquema:club -- <club> [--dry-run]` | esquema en la base vacía de un club nuevo (ver "La migración baseline en una base nueva") |
| `npm run club:instalar -- <club>` | después de `esquema:club`: datos del club, política de privacidad v1 y primer administrador (ver "Instalar un club nuevo") |
| `npm run web-publica:clubes [-- --subir]` | web pública de todos los clubes: comprueba `WEB_PUBLICA_SLUG`/`WEB_PUBLICA_DATABASE_URL` de cada uno y, con `--subir`, reescribe el secreto `WEB_PUBLICA_CLUBES` (ver "Web pública de partidos") |
| `npm run copias:clubes [-- --subir]` | copia de seguridad de todos los clubes: comprueba `COPIA_DATABASE_URL` y la clave S3 de cada uno y, con `--subir`, reescribe el secreto `COPIAS_CLUBES` (ver "Copias de seguridad") |
| `npm run clupik:subir -- <club> <carpeta> [--comprobar] [--sin-sincronizar]` | sube al bucket `clupik` del club las páginas de Clupik de la carpeta local de la temporada, tras comprobarlas, y sincroniza las competiciones de Clupik (ver `docs/INSTALACION_CLUB.md` §«ADS Sierra: subir las páginas de Clupik») |

Antes de conectar, cada comando (`scripts/club/entornoClub.ts`) muestra a qué
club y proyecto va y aborta si:

- `NEXT_PUBLIC_SUPABASE_URL`, `DATABASE_URL` y `DATABASE_URL_APP` no son del
  mismo proyecto (mismo `<ref>`: `https://<ref>.supabase.co`,
  `<usuario>.<ref>@…pooler.supabase.com`, `db.<ref>.supabase.co`; `127.0.0.1`
  cuenta como local). Caso real del análisis #777: un club nuevo con la
  `DATABASE_URL_APP` de Producción de otro habría leído los datos de ese otro;
- `DATABASE_URL_APP` conecta como `postgres` (dueño): la app iría sin RLS
  (feature #583). Solo en `dev:club`: migrar no usa esa conexión;
- falta alguna de las tres. `DATABASE_URL_APP` solo es obligatoria para
  `dev:club`: para migrar no se usa, y en un club nuevo el rol `app_voleibol`
  no tiene contraseña hasta después de las migraciones.

`dev:club` se apoya en que Next.js no pisa una variable ya definida en el
proceso: ganan las del club sobre `.env.local`. Las claves de `.env.local`
(y del resto de `.env` que carga `next dev`) que el club no define se pasan
vacías, para que ninguna llegue de otro club. Los comandos de migración pasan
`DATABASE_URL` del club al proceso aunque la shell tenga otra exportada.

`npm run migrate` y `npm run migrate:down` ya no existen (abortan con un
mensaje): aplicaban sobre lo que apuntara `.env.local`, normalmente
Producción del club piloto, y esa trampa provocó el incidente de la
techdebt #31. `.env.local` solo lo sigue leyendo `npm run dev` a secas.

Antes de aplicar nada, `--dry-run` lista lo pendiente sin tocar la base —
usarlo siempre para confirmar qué club se va a tocar de verdad.

**Claude Code nunca ejecuta estos comandos** (ni `migrate:club`, ni `down`,
ni `esquema:club`, ni `club:instalar`, ni `web-publica:clubes -- --subir`, ni `copias:clubes -- --subir`, ni `clupik:subir` sin `--comprobar`, contra ningún club) — ver "Ejecución de SQL y
migraciones" en `CLAUDE.md`. Puede crear y escribir el archivo de migración,
y usar `--dry-run` solo para informar. El usuario aplica los cambios.

### Instalar un club nuevo (feature #786)

En una base recién montada con `esquema:club` nadie puede entrar: todas las
altas se hacen desde la app con alguien ya logueado.
`npm run club:instalar -- <club>` (`scripts/club/instalar.ts`, lógica en
`scripts/club/instalarClub.ts`) lo resuelve desde la consola:

1. Muestra el proyecto de destino (misma comprobación de coherencia que el
   resto) y pide confirmación. Conecta con `DATABASE_URL` (dueño).
2. Se niega si quedan migraciones pendientes, si `clubes` no tiene
   exactamente una fila, si ya hay algún administrador o si ya hay política
   de privacidad publicada: no sobrescribe un club en uso.
3. Pide y valida (mismas reglas que la app) nombre y nombre corto, los datos
   del responsable del tratamiento (razón social, CIF, domicilio, email de
   protección de datos, DPD opcional) y el administrador (nombre, apellidos,
   email opcional).
4. Muestra el resumen y la política tal como se publicará y vuelve a pedir
   confirmación: `textos_legales` es inmutable.
5. En una transacción: actualiza la fila genérica de `clubes`, publica la
   versión 1 de la política (`lib/compliance/plantillaPoliticaPrivacidad.ts`,
   mismo texto que la migración `903-politica-privacidad-v4`) y crea el
   administrador con contraseña temporal y `debe_cambiar_contrasena`, aunque
   tenga email (desde la consola no se envían invitaciones). El usuario y la
   contraseña se muestran una sola vez.

Lo demás (identidad completa, escudo, imagen de login, paleta, temporada y
organizadores) se configura después desde la app.

Cuando una tarea modifica SQL:

1. Crear la migración: `npx node-pg-migrate create <nombre> -j sql`
2. Escribir el cambio en `migrations/<timestamp>_<nombre>.sql` (secciones
   `-- Up Migration` / `-- Down Migration`)
3. El usuario aplica en local (`npm run migrate:club -- desa`, o el club que
   apunte a `127.0.0.1`)
4. Ejecutar tests
5. El usuario aplica en cada club (`npm run migrate:clubes -- --dry-run` para
   ver dónde falta; después `npm run migrate:club -- <club>` uno a uno), como
   paso deliberado y separado
6. Actualizar docs/schema.sql

Para deshacer la última migración: `npm run migrate:club -- <club> down` — lo
ejecuta el usuario, no Claude Code.

Supabase local (`supabase start`) se sigue usando para Auth, Storage y el
resto de servicios de la plataforma — solo el versionado del esquema de
`public` cambia de herramienta.

### Regenerar docs/schema.sql (paso 6)

```
npx supabase db dump --schema public -f docs/schema.sql
```

La versión del CLI fijada en `package.json` (comprobado en 2.117.0) ya no
tiene `--exclude-table`: su único flag de exclusión (`--exclude`/`-x`) es,
según su propia ayuda, solo "from data-only dump" — no sirve para quitar el
`CREATE TABLE` de un volcado de esquema como este. Así que el volcado
incluye la tabla de control de `node-pg-migrate` (vive en `public`, pero es
metadato de la herramienta, no esquema de la app — techdebt #414) y hay que
quitarla a mano del `docs/schema.sql` resultante: buscar `pgmigrations` y
borrar todos sus objetos — `CREATE TABLE` y su `ALTER TABLE ... OWNER`, la
secuencia `pgmigrations_id_seq` (`CREATE SEQUENCE`, `OWNER` y `OWNED BY`), el
`SET DEFAULT nextval(...)`, la `PRIMARY KEY`, la policy «Sin acceso vía
PostgREST», el `ENABLE ROW LEVEL SECURITY` y los `GRANT` de tabla y
secuencia (techdebt #800). Las menciones a `public.pgmigrations` dentro del
cuerpo de una función se quedan: son código de la app. Usar siempre `npx supabase` (o `npm run db:sync`), no el
`supabase` global: el proyecto fija su propia versión del CLI como
devDependency (`package.json`), y puede no coincidir con la que haya
instalada globalmente — igual que con `node-pg-migrate`, el nombre del
comando no garantiza qué versión se ejecuta de verdad.

**Claude Code tampoco ejecuta este comando** (aunque `db dump` sea de solo
lectura) — lo ejecuta el usuario, igual que el resto de esta sección.

**Comprobación en CI (techdebt #898).** El job «Tests de integración» vuelca
el esquema de la base recién migrada con ese mismo comando
(`tests/setup/ci/comprobarEsquema.sh`) y lo compara con `docs/schema.sql`
tras normalizar los dos lados (`tests/setup/ci/normalizarEsquema.mjs`: quita
los objetos de `pgmigrations` y las líneas en blanco repetidas). Si difieren,
el job falla con el diff y el aviso «regenera docs/schema.sql»: un PR con una
migración y sin el paso 6 no pasa. `supabase db dump` hace el `pg_dump` en un
contenedor que descarga el CLI, así que el script reintenta ante los límites
de los registros.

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

Después, `npm run migrate:club -- <club>` (o `npx node-pg-migrate up` sin
más) aplica de verdad cualquier migración posterior a la baseline. GitHub
Actions hace estos dos pasos en cada corrida (`.github/workflows/tests.yml`),
porque su base es siempre nueva — nunca acumula estado entre ejecuciones como
sí lo hace la base local persistida en Docker.

**Club nuevo (base Supabase vacía, feature #785).** La baseline tampoco se
puede ejecutar de verdad sobre una base vacía: el volcado solo recogió
`public`, así que le falta el trigger `al_crear_usuario` sobre `auth.users`,
y la migración `1788871018929_retira-trigger-al-crear-usuario` lo borra con
`DROP TRIGGER` sin `IF EXISTS` (fallaría). Además deja `search_path` vacío
para el resto de la sesión. El camino es el mismo que el de CI, que se
prueba en cada PR, con `supabase/migrations/*` aplicado con `supabase db
push` en lugar de `supabase start`. Lo encapsula
`npm run esquema:club -- <club>` (`scripts/club/esquemaInicial.ts`):

1. comprueba que la base no tiene tablas en `public` (si las tiene, se niega:
   para ponerla al día, `migrate:club`);
2. `supabase db push --db-url <DATABASE_URL>` — `supabase/migrations/*`, sin
   `seed.sql` (pide confirmación);
3. `node-pg-migrate up 1788816471901_baseline-esquema-actual --fake`;
4. `node-pg-migrate up`.

Con `--dry-run` hace la comprobación y `supabase db push --dry-run`, y no
aplica nada. `DATABASE_URL` debe ser la del pooler en modo sesión (puerto
5432). Después, el usuario activa los roles desde el SQL Editor del club
(`ALTER ROLE app_voleibol ...`, y `web_publica` si publica su web — ver las
secciones de cada rol) y rellena `DATABASE_URL_APP` en `.env.local.<club>`.
La base arranca con el club genérico de la sección siguiente.
Probado contra un proyecto Supabase recién creado (club de prueba
Dragons, 2026-10-13): `--dry-run`, montaje real y `dev:club` arrancando
contra él.

`npm run db:sync` (`supabase db pull && supabase db reset`) reinicia la base
de datos local reproduciendo solo `supabase/migrations/*` (congelado en la
techdebt #157) — después de usarlo hay que ejecutar `npm run migrate:club -- <club local>` para
volver a aplicar cualquier migración de `migrations/` posterior a esa fecha.

### Una base nueva arranca con un club genérico (techdebt #784)

Cada club es una base de datos propia (la app es monoclub), así que lo que
siembran las migraciones es lo que ve cualquier club nuevo. Desde la #784
no siembran nada del club piloto: la fila de `clubes` se llama "Club nuevo",
sin datos del responsable del tratamiento, sin escudo ni imagen de login,
y por tanto sin política de privacidad publicada (las migraciones de
`textos_legales` solo publican para clubes con el responsable completo).
Los datos de cada club los pone su instalación (análisis #777).

Las bases migradas antes (Producción del club piloto y la local) no
cambian: `node-pg-migrate` solo comprueba el nombre y el orden de las
migraciones ya ejecutadas, no su contenido, y no las vuelve a ejecutar.

La base de los tests sí cuenta con los datos del club piloto: el
`globalSetup` de vitest (`tests/setup/clubPiloto.ts`) rellena el
responsable y publica la política desde
`compliance/03-plantilla-politica-privacidad.md` si faltan — en CI,
siempre; en local, nunca (ya los tiene). Ver `docs/TESTING.md`.

### Saltos de línea en las migraciones (techdebt #664)

`node-pg-migrate` lee cada `.sql` tal cual está en disco. Con
`core.autocrlf=true` (Windows) una copia de trabajo los tendría con CRLF y
los literales multilínea se sembrarían con `\r\n`: la versión 1 de
`textos_legales` (migración `577-textos-legales`, el único literal multilínea
sembrado como dato) acababa con `\r` y con la línea del DPD vacía, porque el
`replace(..., E'...\n', '')` que la quita no coincidía. Producción y CI (Linux)
se sembraron con LF y están bien.

`.gitattributes` fija `*.sql text eol=lf`, así que ya no pasa en ninguna copia
de trabajo. En una copia clonada antes de ese cambio, los `.sql` siguen con
CRLF en disco hasta que se vuelvan a escribir: borrarlos y
`git checkout -- .` (con el árbol limpio). Lo detecta `tests/lib/textosLegales.test.ts` ("sin
retornos de carro").

Una base **local** ya sembrada con CRLF se corrige así (lo ejecuta el usuario,
nunca en Producción ni con `.env.local`):

- **Rehacer la base local desde cero** con los `.sql` ya en LF: los pasos de
  "La migración baseline en una base nueva" (`up` de la baseline con
  `--fake`, `up`) y después el `ALTER ROLE app_voleibol` de la sección
  siguiente.

No se publica una versión 2 del texto: obligaría a un acuse nuevo (#578) para
corregir algo que en Producción ya está bien.

Una base local sembrada con CRLF también los arrastra al volcado del paso 6:
el cuerpo de alguna función sale con `\r\n` en `docs/schema.sql`. Git los
normaliza a LF al hacer `git add`, y la comprobación del esquema en CI los
ignora (`normalizarEsquema.mjs` normaliza los saltos de línea). Si aun así
un `.sql` llega al índice con CRLF, su copia de trabajo aparece modificada
para siempre en `git status`: se arregla con `git add --renormalize
<fichero>`. Lo vigila `tests/lib/sqlSinCrlfEnRepositorio.test.ts`, que mira
el índice (no la copia de trabajo).

---

### Rol de la aplicación `app_voleibol` (feature #583)

Desde la #583 la app no conecta como `postgres`: `lib/db/pool.ts` usa
`DATABASE_URL_APP`, con el rol `app_voleibol` (no propietario, sujeto a RLS
— ver `docs/DATABASE.md`, "Row Level Security"). `DATABASE_URL` (dueño)
queda para las migraciones y para sembrar/limpiar en los tests. Sin
`DATABASE_URL_APP`, la app falla al conectar (no cae a `DATABASE_URL`).

La migración `1791063011561_583-rls-real` crea el rol **sin `LOGIN` ni
contraseña** — la contraseña nunca va en una migración. Tras aplicarla, en
cada entorno (lo ejecuta el usuario, no Claude Code):

- **Local**: contraseña de desarrollo fija `app_voleibol`, la que esperan
  `tests/setup/config.ts` y CI:

  ```
  psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres"     -c "ALTER ROLE app_voleibol WITH LOGIN PASSWORD 'app_voleibol'"
  ```

  y en el `.env.local.<club>` de la base local (para `dev:club`):
  `DATABASE_URL_APP=postgresql://app_voleibol:app_voleibol@127.0.0.1:54322/postgres`.
  Los tests derivan esa URL de `DATABASE_URL` de `.env.test` y no leen
  `DATABASE_URL_APP` de la shell, para no acabar nunca en Producción.
- **CI** (`tests.yml`): un paso tras las migraciones hace el mismo
  `ALTER ROLE` sobre la base efímera.
- **Producción** (cada club): `ALTER ROLE app_voleibol WITH LOGIN PASSWORD '<secreta>'`
  desde el SQL Editor de Supabase; `DATABASE_URL_APP` (en
  `.env.local.<club>` y, al desplegar, en Vercel) con la URL del pooler
  cambiando el usuario por `app_voleibol.<ref-del-proyecto>`, el puerto por
  el del **Transaction pooler (6543)** y la contraseña nueva — nunca el
  usuario `postgres`: `dev:club` aborta. Las migraciones (`DATABASE_URL`)
  siguen por el Session pooler (5432): el de transacciones no sirve para
  migrar. Desactivar la Data API (Project Settings → Data API): la
  app no usa PostgREST. En un club nuevo es el paso 5 de
  `docs/INSTALACION_CLUB.md`.

En local la Data API sigue activa, pero ningún test la usa: siembran por
`pg` (`docs/TESTING.md`).

### Rol de la web pública `web_publica` (feature #728)

La migración `1791665925971_728-web-publica` crea el rol `web_publica` **sin
`LOGIN` ni contraseña**, igual que `app_voleibol`. Solo puede leer las vistas
`web_publica_*` (ver `docs/DATABASE.md`). Tras aplicarla (lo ejecuta el
usuario, no Claude Code):

- **Local**: contraseña de desarrollo fija `web_publica`, la que espera
  `tests/setup/config.ts` (`tests/lib/obtenerDatosWebPublica.test.ts` conecta
  con el rol de verdad, como el workflow: `postgres` no puede hacer `SET
  ROLE web_publica` en Supabase):

  ```
  docker exec supabase_db_voleibol-app psql -U postgres -c "ALTER ROLE web_publica WITH LOGIN PASSWORD 'web_publica'"
  ```

  (sin `psql` en Windows, el del contenedor). `npm run datos:web-publica`
  puede usar en local esta conexión o la de dueño.
- **CI** (`tests.yml`): un paso tras las migraciones hace el mismo
  `ALTER ROLE` sobre la base efímera.
- **Producción**: `ALTER ROLE web_publica WITH LOGIN PASSWORD '<secreta>'`
  desde el SQL Editor de Supabase. La URL del pooler, con el usuario
  `web_publica.<ref-del-proyecto>` y esa contraseña, va en
  `WEB_PUBLICA_DATABASE_URL` de `.env.local.<club>`, y de ahí al secreto
  `WEB_PUBLICA_CLUBES` de GitHub Actions (ver "Web pública de partidos").

### Rol de las copias de seguridad `copia_seguridad` (techdebt #903)

La migración `1793400000000_903-rol-copia-seguridad` crea el rol
`copia_seguridad` **sin `LOGIN` ni contraseña**. Solo lee: `SELECT` en todas
las tablas y secuencias de `public`, también las que creen las migraciones
futuras (privilegios por defecto de `postgres`), y `BYPASSRLS`, porque
`pg_dump` lee con `row_security = off` y aborta en una tabla con RLS si el rol
no la salta. `tests/rpc/rolCopiaSeguridad.test.ts` comprueba en el catálogo
que lee todo y no escribe nada. Tras aplicarla (lo ejecuta el usuario):

- **Local y CI**: nada. Ningún test conecta con el rol.
- **Cada club**: `ALTER ROLE copia_seguridad WITH LOGIN PASSWORD '<secreta>'`
  desde el SQL Editor. La URL del pooler con el usuario
  `copia_seguridad.<ref>` va en `COPIA_DATABASE_URL` de `.env.local.<club>`,
  y de ahí al secreto `COPIAS_CLUBES` (ver "Copias de seguridad").

---

## Conexión TLS a Postgres (techdebt #1034)

Toda conexión a la base de un club va cifrada y comprobando que al otro lado
está Supabase: la app (`DATABASE_URL_APP`, Transaction pooler 6543), las
migraciones y `esquema:club` (`DATABASE_URL`, Session pooler 5432),
`club:instalar`, `web-publica:clubes`, `copias:clubes`, la regeneración de
la web pública y la copia de seguridad (`pg_dump`/`psql`). La decisión vive
en `lib/db/conexionSegura.ts` (`docs/ARCHITECTURE.md`, «Conexión a Postgres
con TLS»):

- **Local** (`127.0.0.1`, `localhost`, `::1`: Supabase CLI y CI), sin TLS.
- **Cualquier otro host**, TLS con la CA de Supabase y comprobando el
  nombre del servidor (`verify-full`). No hay variable para desactivarlo.
- La CA está en el repositorio, `certificados/supabase-ca.crt` (es pública).
  Sin ella, todo lo remoto falla al conectar, y el build de Vercel, al
  arrancar. Si dos clubes tuvieran CA distintas, el fichero las lleva
  concatenadas una detrás de otra.
- Las URLs no llevan `sslmode` ni otros parámetros de SSL: `pg` los
  aplicaría por encima de la configuración común, así que se rechazan.
- El SMTP exige STARTTLS (`requireTLS`, `lib/email/transportador.ts`).

Lo comprueban `tests/lib/conexionSegura.test.ts` y
`tests/lib/conexionesPostgresConTls.test.ts` (todo `Pool`/`Client` con
`opcionesConexion`, nada de `rejectUnauthorized: false`, la CA en el
repositorio y en el build).

### Descargar la CA (una vez, y con cada club nuevo)

En el navegador, en cada proyecto de Supabase: **Database → Settings →
SSL Configuration**. Anotar si «Enforce SSL on incoming connections» está
desactivado y pulsar **«Download certificate»** (suele llamarse
`prod-ca-2021.crt`). Guardar cada uno con el nombre del club
(`collado.crt`, `dragons.crt`) en Descargas.

Compararlos, en PowerShell, desde la carpeta de descargas:

```powershell
cd "$env:USERPROFILE\Downloads"
Get-FileHash .\collado.crt, .\dragons.crt
```

Mismo `Hash` → se usa uno. Distinto → se concatenan los dos en el mismo
fichero. Copiarlo a `certificados\supabase-ca.crt` del repositorio (desde
la carpeta del proyecto, `voleibol-app`):

```powershell
New-Item -ItemType Directory -Force .\certificados
Copy-Item "$env:USERPROFILE\Downloads\collado.crt" .\certificados\supabase-ca.crt
npx vitest run tests/lib/conexionesPostgresConTls.test.ts
```

Salida esperada: `Tests  7 passed (7)`. Si falla «es un certificado de CA
válido», el fichero no es el que se descarga de Supabase o ha caducado.

### Comprobar los dos poolers (antes de desplegar)

Desde `voleibol-app`, con los `.env.local.<club>` de siempre (no aplica
nada):

```powershell
npm run migrate:clubes -- --dry-run   # Session pooler (5432), todos los clubes
npm run copias:clubes                 # 5432 con copia_seguridad
npm run web-publica:clubes            # 5432 con web_publica
npm run dev:club -- dragons           # Transaction pooler (6543): abrir la app y entrar
```

Cada uno debe conectar como antes. Errores típicos:

| Mensaje | Causa |
|---|---|
| `self-signed certificate in certificate chain` / `unable to get local issuer certificate` | La CA de `certificados/supabase-ca.crt` no es la que firma ese pooler: volver a descargarla de ese proyecto y concatenarla. |
| `Hostname/IP does not match certificate's altnames` | La URL no usa el host del pooler que da «Connect» (`aws-1-<region>.pooler.supabase.com`). |
| `Falta certificados/supabase-ca.crt` | El fichero no está en esa copia del repositorio. |
| `lleva parámetros de SSL` | La URL tiene `?sslmode=…` o similar: quitarlo del `.env.local.<club>`, de Vercel o del secreto. |

### Orden del despliegue

1. La PR con el código y `certificados/supabase-ca.crt`, en verde.
2. Fusionar y comprobar los dos clubes (`docs/WORKFLOW.md` §«Publicar una
   versión»), y lanzar a mano «Copia de seguridad» y «Publicar la web
   pública» desde Actions.
3. **Después**, en cada proyecto: Database → Settings → SSL Configuration →
   activar **«Enforce SSL on incoming connections»**. Hacerlo antes deja la
   versión anterior de la app sin base de datos. Puede reiniciar la base
   (unos segundos sin conexión): mejor fuera de horario de entrenamientos.
4. Comprobar de nuevo la app de cada club y, al día siguiente, que las
   copias y la web pública programadas han salido en verde.

Un club nuevo la activa desde el principio (`docs/INSTALACION_CLUB.md`,
paso 1).

---

## Copias de seguridad (techdebt #903)

El plan gratuito de Supabase no tiene copias descargables ni restaurables. La
copia la hace `.github/workflows/copia-seguridad.yml`
(`scripts/copia-seguridad/copiar.sh`) para todos los clubes de
`COPIAS_CLUBES`:

- **Base, cada día** (02:37 UTC): `pg_dump --data-only` del esquema `public`
  con `copia_seguridad`, precedido de un `TRUNCATE` de todas sus tablas y de
  `SET session_replication_role = replica` (`restaurar.sql`), más la última
  migración aplicada (`version.txt`) y el proyecto (`ref.txt`). El esquema
  no se copia: sale de las migraciones del repositorio.
- **Storage, los domingos** (y a mano, con «storage»): todos los buckets por
  la API S3 del proyecto (`https://<ref>.supabase.co/storage/v1/s3`). 30
  copias diarias completas con las fotos no cabrían en los 10 GB gratuitos
  de B2.
- Cada parte se empaqueta (`tar.gz`) y se cifra con
  [`age`](https://age-encryption.org) para la clave pública de la encargada,
  en el runner: nada sin cifrar sale de él. Se sube a Backblaze B2 (región
  `eu-central`, Ámsterdam) como `<club>/base/<fecha>.tar.gz.age` y
  `<club>/storage/<fecha>.tar.gz.age`.
- **Retención: 30 días**, por la regla de ciclo de vida del bucket (no por el
  workflow). La clave de B2 del workflow es de solo escritura: quien la
  robara no podría leer ni borrar las copias.
- Un club que falla no para los demás; el workflow acaba en rojo y
  `avisar-fallos.yml` abre una issue.
- La conexión diaria a la base y la de Storage del domingo cuentan como
  actividad: un proyecto gratuito de Supabase se pausa tras 7 días sin ella.

Coste: unos 2 minutos de Actions por ejecución (instalar `pg_dump` 17 y
copiar), unos 60 al mes, más los domingos con Storage.

### Configuración (una vez)

1. **Clave de cifrado**, en el equipo de la encargada y fuera de la
   carpeta del repositorio: `age-keygen -o copias-rotamos.txt` (en Windows,
   `winget install FiloSottile.age` y abrir una terminal nueva). La línea
   `# public key: age1…` es la pública. La privada es la línea
   `AGE-SECRET-KEY-1…`: guardarla en el gestor de contraseñas (en el de
   Google, que no admite ficheros, como una entrada con sitio
   `https://secure.backblaze.com`, usuario `copias-rotamos (clave age)`,
   la línea como contraseña y la pública en la nota) y en un segundo sitio
   fuera del portátil (impresa o en un USB), **nunca en el repositorio ni
   en GitHub**. Sin ella, las copias no se pueden descifrar. Después, borrar
   `copias-rotamos.txt` del disco: si está en una carpeta sincronizada
   (OneDrive), acabaría en la nube. Para usarla, el fichero se rehace con
   esa única línea (`docs/INSTALACION_CLUB.md` §"Restaurar una copia de
   seguridad", paso 1).
2. **Backblaze B2**: cuenta gratuita con región **EU Central** (se elige al
   crearla y no se puede cambiar), un bucket privado (p. ej.
   `rotamos-copias`) y, en «Lifecycle Settings» → «Use custom lifecycle
   rules», una regla para todo el bucket (prefijo vacío) que oculte cada
   fichero a los 30 días de subirlo y lo borre al día siguiente
   (`daysFromUploadingToHiding: 30`, `daysFromHidingToDeleting: 1`). Después,
   «Application Keys» → nueva clave **solo para ese bucket** y con acceso
   **Write Only**.
3. **GitHub** (Settings → Secrets and variables → Actions):

   | Nombre | Tipo | Valor |
   |--------|------|-------|
   | `COPIAS_CLAVE_PUBLICA` | Variable | La clave pública `age1…` |
   | `COPIAS_B2_BUCKET` | Variable | El nombre del bucket |
   | `COPIAS_B2_ENDPOINT` | Variable | `https://` + el «Endpoint» del bucket (`s3.eu-central-003.backblazeb2.com`) |
   | `COPIAS_B2_KEY_ID` | Secreto | `keyID` de la clave de aplicación |
   | `COPIAS_B2_APPLICATION_KEY` | Secreto | `applicationKey` de la clave de aplicación |
   | `COPIAS_CLUBES` | Secreto | JSON con todos los clubes. No se edita a mano: `npm run copias:clubes -- --subir` |

### Cada club

Pasos completos en `docs/INSTALACION_CLUB.md` §10: contraseña de
`copia_seguridad`, una clave S3 de Storage (Storage → Settings → S3
Connection; Supabase no las hace de solo lectura, así que la clave da acceso
completo a Storage y vive solo en `.env.local.<club>` y en el secreto) y
`npm run copias:clubes -- --subir`. `scripts/club/copiasClubes.ts` (lógica en
`scripts/club/copiaSeguridad.ts`) hace lo mismo que `web-publica:clubes`:
valida las tres variables de cada club (todas o ninguna, del mismo
proyecto, no local y con el usuario `copia_seguridad`), conecta con cada
base como lo hará el workflow y comprueba que el rol salta RLS y lee todas
las tablas, y con `--subir` reescribe `COPIAS_CLUBES` y ofrece lanzar la
copia con Storage. La clave S3 no la comprueba: la prueba esa primera
ejecución.

Restaurar: `docs/INSTALACION_CLUB.md` §"Restaurar una copia de seguridad".

### Carpeta `backup/` local

Ignorada por git. **No se guardan en ella datos reales sin cifrar**: una
copia de Producción en el portátil es una copia de datos de menores fuera
del sistema y sin retención. Para trabajar con datos de un club, se
descarga y descifra la copia de B2 en una carpeta temporal y se borra al
terminar.

---

## Tareas programadas

Las rutas `/api/*` de mantenimiento aceptan `POST` con
`Authorization: Bearer <CRON_SECRET>` (el de cada club) y no saben quién las
llama. Cada club es un despliegue con su URL y su secreto, así que cada
disparador llama a los dos. Se reparten por frecuencia:

| Tarea | Ruta | Cuándo | Quién la lanza |
|---|---|---|---|
| Cierre de sesiones vencidas | `/api/cerrar-sesiones-vencidas` | cada 15 min | cron-job.org |
| Partidos jugados | `/api/actualizar-partidos-jugados` | cada 10 min, sábados y domingos de 10:00 a 23:00 (Europe/Madrid) | cron-job.org |
| Competiciones | `/api/actualizar-competiciones` | cada día, 03:15 | cron-job.org → `actualizar-competiciones.yml` |
| Competiciones de Clupik | `/api/actualizar-competiciones?grupo=clupik` | cada día, 16:00 | cron-job.org → `actualizar-competiciones.yml` (`grupo: clupik`) |
| Purga de datos vencidos | `/api/purgar-datos-vencidos` | cada día, 03:45 | cron-job.org → `purgar-datos-vencidos.yml` |

«Partidos jugados» y «Competiciones» (no la de Clupik) recogen además el
resultado y la cronología de los partidos anotados en el marcador en directo
(feature #1110); si el marcador falla, la tarea sigue igual.

**Frecuentes, directos**: no pasan por Actions, para no lanzar una ejecución
cada pocos minutos. Son cuatro trabajos de cron-job.org (dos por club), `POST` a la ruta
con la cabecera `Authorization: Bearer <secreto del club>`. cron-job.org
espera 30 s la respuesta, así que solo caben tareas rápidas.

**Diarios, por un workflow**: la actualización de competiciones tarda unos
80 s en Collado, más de lo que espera cron-job.org. Por eso cron-job.org no
llama a la app: lanza el workflow con `workflow_dispatch` por la API de GitHub
(mismo método que la web pública, §"Disparador externo de la web pública"), y
el workflow hace los `curl`. Los workflows no llevan `schedule`: GitHub no
garantiza esas ejecuciones y descarta parte de ellas. Cada workflow tiene una
matriz de clubes (`COLLADO`, `DRAGONS`) con `fail-fast: false`: si un club
falla, el otro se ejecuta igualmente. Leen, por club:

| Tipo | Nombre | Valor |
|------|--------|-------|
| Variable | `APP_URL_<CLUB>` | `https://<club>.rotamos.es` |
| Secreto | `CRON_SECRET_<CLUB>` | el `CRON_SECRET` del proyecto de Vercel de ese club |

(Settings › Secrets and variables › Actions.)

Los trabajos de cron-job.org (por workflow, no por club) son:

```
POST https://api.github.com/repos/rotamosAdmin/voleibol-app/actions/workflows/actualizar-competiciones.yml/dispatches
POST https://api.github.com/repos/rotamosAdmin/voleibol-app/actions/workflows/purgar-datos-vencidos.yml/dispatches
```

con las mismas cabeceras, cuerpo `{"ref":"main"}` y token que el de la web
pública (§"Disparador externo de la web pública": el de *Actions: Read and
write* sobre este repositorio sirve para todos), a las 03:15 y a las 03:45
(zona `Europe/Madrid`), todos los días, con aviso por email tras fallos
seguidos. El primero sincroniza todas las competiciones salvo las de Clupik
(`grupo` por defecto, `general`).

**Competiciones de Clupik, a las 16:00** (feature #1062,
`docs/DECISIONES.md` §«Organizadores de competición»): un tercer trabajo
lanza el mismo workflow con `grupo: clupik`. No pide nada a Clupik: vuelve a
leer las páginas que el admin ha subido al bucket `clupik` (feature #1063),
así que recoge una subida aunque nadie pulse «Sincronizar ahora». Es
opcional: sin él, esas competiciones se actualizan a mano desde Temporadas.
Configuración, una vez:

1. En cron-job.org, *Cronjobs* → el de «Actualizar competiciones» → menú
   `⋮` → *Clone* (copia URL, cabeceras y token).
2. En la copia:
   - *Title*: `Actualizar competiciones de Clupik`.
   - *Schedule* → *Every day at* `16:00` (la zona de la cuenta es
     `Europe/Madrid`; si no, *User-defined* con horas `16`, minutos `0`).
   - *Advanced* → *Request body*:
     `{"ref":"main","inputs":{"grupo":"clupik"}}`. El resto (método
     `POST`, las cuatro cabeceras) queda como en el original.
   - *Notifications*: avisar por email tras fallos seguidos.
3. **Probar** con *Test run*: debe dar `200`, como el original. En
   GitHub, *Actions* → «Actualizar competiciones» muestra una ejecución nueva
   en pocos segundos; en su paso de cada club, la URL termina en
   `?grupo=clupik` y la respuesta es
   `{"ok":true,"sincronizadas":<n>,"errores":<m>}` (`0` y `0` mientras no
   haya competiciones de Clupik enlazadas).

Errores típicos: `422` en el *Test run* es un cuerpo mal escrito (comillas
sin escapar o `inputs` con otro nombre); `401`, el token caducado (se
renueva como el de la web pública); `400` del endpoint, un `grupo` que no es
`general` ni `clupik`. Si falta una página o no es la que toca, la
ejecución acaba bien y la competición queda con el motivo en su estado
(«Falta la página de Calendario en la carpeta …»). Responden `2xx` al crearse la ejecución; si el workflow falla, abre
la issue de aviso (§"Avisos de fallos"); si no llega a lanzarse (token
caducado), cron-job.org avisa por email.

Un club nuevo se añade a la matriz de los dos workflows
(`docs/INSTALACION_CLUB.md` §13). Los dos aceptan también *Run workflow* a
mano (en «Actualizar competiciones», eligiendo el `grupo`).

---

## Avisos de fallos (techdebt #903)

`.github/workflows/avisar-fallos.yml` se dispara al terminar cada workflow
de su lista (`workflow_run`). Si era una ejecución programada y ha fallado,
abre la issue «[Aviso] Ha fallado «<workflow>»» (etiqueta `bug`, mencionando
a la dueña del repositorio), o comenta en ella si ya está abierta, y GitHub
la notifica por email. Las lanzadas a mano no avisan, salvo las de «Publicar web pública»,
«Actualizar competiciones» y «Purgar datos vencidos»: el cron externo las
lanza con `workflow_dispatch`. La issue se cierra a
mano al arreglar la causa. El `GITHUB_TOKEN` no puede añadirla al proyecto
«Voleibol App»: hay que hacerlo a mano si se va a trabajar en ella.

La lista va por nombre (`name:` de cada workflow): **al añadir un workflow
con `schedule`, o que lance cron-job.org, añadirlo** (y, en el segundo caso,
a la condición del job). Ya están los dos de cron HTTP diarios; los
frecuentes los lanza cron-job.org sin pasar por Actions.

---

## Web pública de partidos (feature #728)

Web estática de partidos y clasificación de cada club, sin usuario, en
GitHub Pages: `https://rotamos.github.io/<slug>/` (repo público
`Rotamos/rotamos.github.io`, organización gratuita `rotamos`). La publica
`.github/workflows/publicar-web-publica.yml`, en dos partes:

- **Datos** (`npm run datos:web-publica -- <salida>`,
  `scripts/web-publica/generarDatos.ts`, menos de 1 minuto): por cada club,
  `<slug>/datos.json` y los escudos (`<slug>/escudos/*.png`,
  `<slug>/escudo-club.png`) y los logotipos de los patrocinadores activos
  (`<slug>/patrocinadores/<id>.png`, bugfix #823, copiados del bucket `club`
  en cada ejecución), leídos de las vistas `web_publica_*`. Los
  escudos de equipos y rivales salen del bucket `escudos` de la app
  (`web_publica_escudos`, techdebt #738), nunca de la federación, y solo se
  copian los que no estén ya en la web publicada. En la raíz,
  `.well-known/security.txt` (techdebt #1043, `lib/securityTxt.ts`): se
  reescribe en cada ejecución para que su `Expires` no caduque. Se
  ejecuta siempre: cada hora de sábado 07:00 a domingo 23:00 de Madrid, cada
  12 horas el resto de la semana, y a mano. Los cron van en el minuto 23, no
  en el 0 (bugfix #766): GitHub no garantiza `schedule` y al inicio de cada
  hora descartaba la mayoría de ejecuciones; puede seguir retrasándolas unos
  minutos.
- **Estructura** (`npm run build:web-publica -- <salida>`: `next build` con
  `WEB_PUBLICA=1` — `output: 'export'`, solo las páginas `*.publica.tsx` — y
  `scripts/web-publica/empaquetar.mjs`): en la ejecución programada solo
  si el código de la web ha cambiado desde la última vez que se compiló (el
  commit queda en `.estructura-commit` de la web publicada y se compara con
  `git diff` en los ficheros de la web), o a mano con la opción
  "estructura". Un merge a `main` no publica nada por sí mismo: lo recoge
  la siguiente ejecución programada. No lee la base de datos.

Publica un único commit, sin historial (`git push --force`), en `main` del
repo público. Si algo falla, no publica y la web anterior sigue visible.

La ejecuta un cron externo (§"Disparador externo de la web pública") y, de
respaldo, el `schedule` de GitHub.

Configuración en `voleibol-app` (Settings → Secrets and variables →
Actions):

| Nombre | Tipo | Valor |
|--------|------|-------|
| `WEB_PUBLICA_CLUBES` | Secreto | JSON `[{"slug": "cv-collado-villalba", "databaseUrl": "postgresql://web_publica.<ref>:<contraseña>@<pooler>:5432/postgres"}]`, con **todos** los clubes publicados (más `"appUrl": "https://<club>.rotamos.es"` si el club tiene `APP_URL` https en su `.env.local.<club>`: es la app a la que la web avisa de cada visita, feature #774). No se edita a mano: lo reescribe entero `npm run web-publica:clubes -- --subir` (abajo) |
| `WEB_PUBLICA_DEPLOY_KEY` | Secreto | Clave SSH privada. La pública va como *deploy key* con escritura ("Allow write access") en `Rotamos/rotamos.github.io` |

### Secreto de los clubes (feature #793)

GitHub no deja leer un secreto, solo reescribirlo entero, y un club que
falte en `WEB_PUBLICA_CLUBES` deja de publicarse. Por eso cada club guarda
su parte en su `.env.local.<club>` (`WEB_PUBLICA_SLUG`,
`WEB_PUBLICA_DATABASE_URL`; ver `.env.club.example`) y
`npm run web-publica:clubes` (`scripts/club/publicarWebPublica.ts`, lógica
en `scripts/club/webPublica.ts`) monta el secreto con todos ellos:

- valida cada club: las dos variables o ninguna, slug `[a-z0-9-]` sin
  repetir, URL del mismo proyecto que el resto del entorno, no local
  (GitHub Actions no la alcanza) y con el usuario `web_publica`;
- lee de cada base, en solo lectura y con `web_publica` (como el
  workflow), un resumen de lo que se publicaría;
- con `-- --subir`, tras confirmar, `gh secret set WEB_PUBLICA_CLUBES`
  (el JSON por la entrada estándar, sin mostrar contraseñas) y, si se
  confirma, `gh workflow run publicar-web-publica.yml -f estructura=true`.

Si algún club falla, no sube nada. Pasos completos al dar de alta un club:
`docs/INSTALACION_CLUB.md` §9.

En local, para probarla:

```
WEB_PUBLICA_SLUGS=cv-collado-villalba npm run build:web-publica
WEB_PUBLICA_CLUBES='[{"slug":"cv-collado-villalba","databaseUrl":"postgresql://postgres:postgres@127.0.0.1:54322/postgres"}]' npm run datos:web-publica
npx serve dist-web-publica
```

### CSP de la web pública y ajustes de GitHub (techdebt #1036)

**CSP.** GitHub Pages no permite cabeceras, así que `empaquetar.mjs` pone en
cada HTML (`404.html` y los de cada club) un
`<meta http-equiv="Content-Security-Policy">` con `scripts/web-publica/csp.mjs`:
`default-src 'self'`, scripts solo `'self'` y por hash los pocos en línea de
la exportación estática de Next (calculados sobre el HTML generado, sin
`'unsafe-inline'` ni `eval`), `object-src 'none'`, `img-src 'self' data:` y
`connect-src` el propio origen más las `appUrl` de `WEB_PUBLICA_CLUBES`
(el aviso del contador de visitas). Como esas `appUrl` se leen al compilar la
estructura, un club nuevo o una `appUrl` distinta pide recompilarla;
`npm run web-publica:clubes -- --subir` ya ofrece lanzar el workflow con
`estructura=true`. Una pantalla que necesite otro origen (otra fuente, otra
imagen remota) lo añade en `csp.mjs`; `tests/lib/cspWebPublica.test.ts` fija
la forma de la política. Para probarla en local:

```
WEB_PUBLICA_SLUGS=cv-collado-villalba WEB_PUBLICA_CLUBES='[{"slug":"cv-collado-villalba","appUrl":"http://localhost:3000"}]' npm run build:web-publica
```

y abrir la web servida con la consola del navegador: no debe haber avisos
de CSP. `tests/lib/datosWebPublicaSinPersonas.test.ts` comprueba que
`datos.json` no lleva entrenador, convocatoria ni respuesta de nadie.

**Ajustes de `Rotamos/rotamos.github.io` y de la organización** (los aplica la
usuaria en GitHub; el repo es público y lo ven familias y menores):

| Dónde | Ajuste |
|-------|--------|
| Repo › General › Pull requests | Creación limitada a colaboradores («Collaborators only») |
| Repo › General › Features | Issues y Projects desactivados (Wiki y Discussions ya lo están) |
| Repo › Rules › Rulesets | Ruleset sobre `main`: restringir borrado, actualizaciones y *force push*, con la *deploy key* y la usuaria en la lista de *bypass* (el workflow hace `git push --force`) |
| Repo › Code security | Secret scanning y push protection activados |
| Repo › Actions › General | Actions desactivadas (el repo no tiene workflows) |
| Repo › Deploy keys | `publicar-web-publica` con escritura; anotar su fecha de alta y rotarla una vez al año: clave nueva, actualizar `WEB_PUBLICA_DEPLOY_KEY`, borrar la vieja |
| Org › Authentication security | 2FA obligatoria |
| Org › Member privileges | Sin permiso para cambiar la visibilidad; permiso base «Read». «Sin repos públicos» no se puede aplicar: en el plan Free de la organización la casilla *Public* de «Repository creation» no se deja desmarcar. Es aceptable mientras `rotamosAdmin` sea la única miembro; si entra alguien más, hay que volver a decidirlo |

Tras tocar el ruleset, lanzar el workflow a mano y comprobar que publica.
Verificación:

```
gh api repos/Rotamos/rotamos.github.io --jq '{pull_request_creation_policy, has_issues, has_projects, has_wiki, has_discussions, security_and_analysis}'
gh api repos/Rotamos/rotamos.github.io/rulesets
gh api repos/Rotamos/rotamos.github.io/actions/permissions --jq .enabled
gh api repos/Rotamos/rotamos.github.io/keys --jq '.[] | {title, read_only, created_at}'
gh api orgs/Rotamos --jq '{two_factor_requirement_enabled, members_can_create_public_repositories, default_repository_permission}'
```

### Disparador externo de la web pública (feature #1012)

GitHub no garantiza las ejecuciones `schedule` y descarta parte de ellas, aun
en el minuto 23. Por eso el
servicio gratuito [cron-job.org](https://cron-job.org) llama cada hora a la
API de GitHub para lanzar el workflow con `workflow_dispatch`; el
`schedule` queda de respaldo y la `concurrency` del workflow evita
ejecuciones simultáneas. La petición:

```
POST https://api.github.com/repos/rotamosAdmin/voleibol-app/actions/workflows/publicar-web-publica.yml/dispatches
Authorization: Bearer <token>
Accept: application/vnd.github+json
X-GitHub-Api-Version: 2026-03-10
Content-Type: application/json

{"ref":"main"}
```

Responde `200` con los datos de la ejecución creada (cron-job.org da por buena
cualquier `2xx`). Sin `inputs`, publica solo los datos (la estructura la
recompila el propio workflow si el código cambió).

Configuración (una vez; el token se renueva al caducar):

1. **Token** — en los ajustes de la cuenta (avatar → Settings, no el Settings
   del repositorio) → Developer settings, al final de la barra lateral →
   Personal access tokens → Fine-grained tokens → Generate new token
   (directo: https://github.com/settings/personal-access-tokens/new): nombre
   `cron-web-publica`, caducidad 1 año, *Only select repositories* →
   `rotamosAdmin/voleibol-app`, *Repository permissions* → **Actions: Read and
   write** (Metadata: Read se añade solo) y nada más. Copiarlo en el
   momento: no se vuelve a mostrar.
2. **Cuenta** en cron-job.org (gratis) y, en *Settings*, zona horaria
   `Europe/Madrid`.
3. **Crear el cron** (*Cronjobs → Create cronjob*):
   - *Title*: `Publicar web pública`; *URL*: la de arriba.
   - *Schedule* → *User-defined*: minutos `10`; horas `7-23`; días del mes
     y meses *every*; días de la semana *Saturday* y *Sunday*. Segundo
     cron igual con horas `8, 20` y *Monday–Friday*. Se usa el minuto 10 y
     no el 0 (carga de inicio de hora) ni el 23 (el del respaldo de GitHub).
   - *Advanced*: *Request method* `POST`; cabeceras `Authorization`
     (`Bearer <token>`), `Accept`, `X-GitHub-Api-Version` y
     `Content-Type`; *Request body* `{"ref":"main"}`.
   - *Notifications*: avisar por email tras fallos seguidos.
4. **Probar**: *Test run* en cron-job.org debe dar `200`, y
   `gh run list --workflow publicar-web-publica.yml` mostrar una ejecución
   `workflow_dispatch` nueva en pocos segundos.
5. **Comprobar tras un fin de semana**: ejecuciones por hora
   (`gh run list --workflow publicar-web-publica.yml --limit 100`).

Un fallo de la ejecución abre la issue de aviso (§"Avisos de fallos"); si el
token caduca o se revoca, cron-job.org recibe `401` y avisa por email. Los
crons frecuentes de las rutas `/api/*` los lanza el mismo servicio (§"Tareas programadas").

---

## Versión de Postgres en CI

GitHub Actions no usa la CLI de Supabase: el job de integración levanta la
imagen `supabase/postgres:<versión>` (`POSTGRES_VERSION` en
`.github/workflows/tests.yml`). Debe ser la misma que arranca
`npx supabase start` en local con la CLI de `package.json` (`docker ps`,
imagen `supabase/postgres`). Al subir la CLI, comprobar esa versión y
actualizar `POSTGRES_VERSION`.

---

## Cuándo se ejecuta la suite en GitHub Actions (techdebt #734)

El repo es público: los runners estándar de GitHub no consumen cupo de
minutos. Aun así, la suite no se repite sobre un código que ya se ha
probado:

- **PR**: suite completa, como siempre. Es la comprobación definitiva:
  en local, antes del commit, solo se ejecutan los tests relacionados con
  el cambio (`npm run test:cambios`, techdebt #746, ver
  `docs/TESTING.md` §"Antes de hacer commit"). El job de componentes sube el
  artefacto `arbol-probado` con el árbol (`HEAD^{tree}`) del commit
  probado, que en un PR es `refs/pull/<n>/merge` (el código tal como
  quedaría en `main`).
- **Push a `main`**: el job `decidir` busca el PR del commit, sus
  ejecuciones en verde para su último commit y compara su
  `arbol-probado` con el árbol del squash. Si coincide (`main` no cambió
  entre los tests del PR y el merge), no repite la suite y termina en
  segundos. Si no coincide (entró otro PR entretanto), ejecuta la suite
  completa. Ante cualquier duda (commit sin PR, PR sin ejecución en
  verde, artefacto caducado —se guarda 5 días, el máximo de los ajustes
  del repo—, error de la API),
  también ejecuta la suite completa.
- **Solo documentación** (`docs/**`, `compliance/**`, `docs/mockups/**`,
  `**/*.md`): ni el PR ni `main` lanzan la suite. Ningún test ni la app
  leen esos ficheros en ejecución. Si algún día la app o un test empieza a
  leer un `.md`, hay que sacarlo de la lista.
  `compliance/**` se cuenta desde la raíz: no incluye `lib/compliance/`.
  Excepción (techdebt #784): `compliance/03-plantilla-politica-privacidad.md`
  sí lanza la suite, porque la base de los tests publica la política del
  club piloto desde ella. Por eso el filtro es `paths` con exclusiones
  (`!`, decide el último patrón que coincide) y no `paths-ignore`.

Que el árbol del squash sea el mismo que el del commit de merge probado se
comprobó con los 5 últimos PR antes de la #734 (`git merge-tree
--write-tree <main anterior> <cabeza del PR>` = árbol del squash).

No está activada la regla de protección "Require branches to be up to date
before merging".

La PR sigue ejecutando siempre la suite completa: en la techdebt #912 se
descartó ejecutar en la PR solo la integración «afectada» (`vitest list
--changed`) y la completa en `main`, porque con la integración ya reducida
el ahorro era pequeño y un fallo no detectado por el análisis de imports
aparecería después del merge.

### Jobs (techdebt #760, #912)

- **Tests de componentes y lint**: `npm run test:ui` y después
  `npm run lint -- --max-warnings 0` (sin errores ni avisos), este último
  aunque fallen los tests (`!cancelled()`), para ver ambos resultados. Van
  juntos para no pagar otro arranque de job ni otra instalación. Antes
  ningún workflow ejecutaba el lint y llegó a acumular 144 errores y ~3.800
  avisos (la mayoría, salidas de build de la web pública:
  `.next-web-publica/` y `dist-web-publica/` están en los `globalIgnores`
  de `eslint.config.mjs`).
- **Tipos y compilación** (techdebt #902): `npm run build`,
  `npx tsc --noEmit`, `tsc -p tsconfig.web-publica.json` y
  `npm run build:web-publica`, cada uno aunque falle el anterior
  (`!cancelled()`). El build va primero porque genera `next-env.d.ts`
  (ignorado por git), con los tipos de las imágenes: sin él, `tsc` falla con
  TS2307 en un checkout limpio. El job sube el heap de Node a 4 GB: el type
  check de Next agotó los ~2 GB por defecto. Sin base de datos y con variables ficticias: el layout
  raíz es `force-dynamic` (docs/ARCHITECTURE.md, «Variables de entorno»), así
  que ni el build prerenderiza páginas con datos ni nada se conecta. Vitest
  transpila con esbuild y ESLint no hace un `tsc` completo: antes un error de
  tipos o de compilación llegaba a `main` en verde. Los tipos se comprueban **solo aquí**: `next.config.ts` lleva `typescript.ignoreBuildErrors` porque repetirlos en el build de Vercel agotaba la memoria del contenedor (`Out of Memory`, bugfix #1052); un error de tipos ya no rompe el despliegue, rompe este job, y por eso `tests/lib/tiposSoloEnCi.test.ts` exige que siga ejecutando `tsc`. En local, un `tsc` justo
  después de alternar `next dev` y `next build` puede fallar por los tipos
  viejos de `.next/types` frente a `.next/dev/types`; en CI no ocurre.
- **Tests de integración**: en paralelo, ver la sección siguiente.

### Límite de tiempo de los jobs (techdebt #973)

Todo job de `.github/workflows/` lleva `timeout-minutes`. Sin él, GitHub
deja correr un job colgado hasta 6 horas, que ocupa un runner y retrasa las
ejecuciones siguientes.

Se elige en torno a **3 veces el máximo medido** (últimas ejecuciones
correctas), para no cortar una ejecución lenta pero legítima:

| Job | Máximo medido | `timeout-minutes` |
|---|---|---|
| `decidir` | 0,3 min | 5 |
| `componentes` | 2,8 min | 10 |
| `compilacion` | 3,1 min | 10 |
| `integracion` | 5,5 min | 15 |
| `cache-dependencias`, `publicar-web-publica`, `limpiar-actions` | 0,8–1,5 min | 10 |
| `copia-seguridad` | 1,4 min | 30 |
| `avisar-fallos` | — | 5 |
| `actualizar-competiciones` | 1,3 min (Collado) | 10 |
| `purgar-datos-vencidos` | sin medir | 10 |

Los `curl` de los crons llevan `--max-time` por debajo del límite de su job
(540 s para 10 min; 320 s en competiciones, justo por encima de los 300 s de
`maxDuration` de su ruta), para que el fallo diga «la app no respondió» y no
«job cancelado». El límite de la purga es una estimación: se revisa al
medirla. Si la duración de un job crece, se revisa su límite.

`tests/lib/workflowsConTimeout.test.ts` falla si algún job no lleva
`timeout-minutes` o lo lleva por encima de 60 sin un comentario en la misma
línea que lo justifique.

**Ante una incidencia de GitHub Actions** (https://www.githubstatus.com):
un job en cola sin runner no se cobra, así que se espera. Si el job se
cuelga ya en el runner, se cancela y se relanza. No cambiar workflows
durante la incidencia: cada cambio en `tests.yml` relanza el CI de la PR.

### Duplicación de código (techdebt #908)

El job `componentes` ejecuta `npm run duplicacion` tras el lint:
`jscpd@4.3.0` sobre `app`, `components`, `lib` y `layout` (bloques de ≥ 8
líneas y ≥ 60 tokens, sin `design-system`), con `--threshold 1.5`. Si el
porcentaje de líneas duplicadas supera el 1,5 %, el job falla; la medida
tras #908 es del 1,3 % (antes, 2,9 %). Para ver los bloques:
`npx jscpd@4 app components lib layout --min-tokens 60 --min-lines 8 --ignore "**/design-system/**"`.
Sin base de datos ni tests: sirve el mismo `node_modules` del job.

### Dependabot (techdebt #902)

`.github/dependabot.yml` abre cada semana una PR por ecosistema (npm y
GitHub Actions) con los parches y menores agrupados; las versiones mayores
llegan una a una. Las PR pasan por la misma `tests.yml` que cualquier otra.
En las acciones, Dependabot actualiza el SHA y el comentario de versión a la
vez (ver la sección siguiente). Las alertas de vulnerabilidades (Settings ›
Code security › «Dependabot alerts») están activadas.

### Dependencias vulnerables (techdebt #980)

`npm audit` y `npm audit --omit=dev` dan 0 vulnerabilidades. Cuando un aviso
llega por una dependencia transitiva y su corrección está en un major que la
dependencia directa no admite, `npm audit fix --force` no sirve (baja
`eslint`, `eslint-config-next` o `node-pg-migrate` varias mayores): se fija la
versión parcheada con `overrides` en `package.json`. Hoy hay uno:

| `override` | Aviso | Quién lo arrastra |
|------------|-------|-------------------|
| `minimatch` `^11.0.8` | GHSA-cf2h-pxjq-68xw, GHSA-c859-jr93-m5j4 y GHSA-hqmv-qgp3-jx75 (corregidos desde la 11.0.8) | `eslint`, `typescript-eslint`, `eslint-config-next` y `glob` (este, de `node-pg-migrate`) |

Al añadir o subir un `override` se comprueban `npm run lint`, la suite
completa y que `node-pg-migrate` sigue arrancando. Cuando `eslint`,
`eslint-config-next` o `node-pg-migrate` publiquen una versión que ya traiga la
corrección, se quita el `override` correspondiente y se vuelve a pasar
`npm audit`.

### Detección de secretos (techdebt #1117)

`voleibol-app` es público: tiene activados «Secret scanning» y «Push
protection» (Settings › Code security). El primero revisa todo el historial y
abre una alerta por cada secreto que reconoce; el segundo rechaza el `push`
que lleva uno. Ambos reconocen los formatos de los proveedores que colaboran
con GitHub, no una contraseña cualquiera ni una URL de Postgres: no
sustituyen el cuidado al hacer commit.

- **Si un `push` se rechaza**: quitar el secreto de los commits sin subir
  (borrarlo en un commit nuevo no basta) y volver a subir. El *bypass* solo se
  usa con un valor de ejemplo, marcando que es de test o falso positivo.
- **Si salta una alerta**: un secreto real se revoca o rota en su proveedor y
  después se cierra la alerta; quitarlo del código no lo invalida.

Verificación (la segunda orden no debe devolver ninguna alerta):

```
gh api repos/rotamosAdmin/voleibol-app --jq .security_and_analysis
gh api "repos/rotamosAdmin/voleibol-app/secret-scanning/alerts?state=open" --jq length
```

### Cadena de suministro de GitHub Actions (techdebt #1038)

Los workflows manejan los secretos más valiosos: las bases con el rol
`copia_seguridad`, las claves de B2, el `CRON_SECRET` de cada club y la deploy
key de la web pública. Una acción o una dependencia comprometida correría con
ellos, así que:

- **Acciones fijadas por SHA completo**, con la versión en comentario:
  `uses: actions/checkout@<sha de 40 caracteres> # v7.0.1`. Una etiqueta se
  puede mover; un SHA no. Todas las acciones son de `actions/*` (de GitHub);
  no se usan acciones de terceros: lo que antes hacía una (borrar ejecuciones
  antiguas) es un paso con `gh api`. Para fijar una nueva:
  `gh api repos/<dueño>/<acción>/git/ref/tags/<etiqueta> --jq .object.sha`
  (si el objeto es una etiqueta anotada y no un `commit`, resolver también esa
  etiqueta). Dependabot mantiene los SHA al día.
- **Un secreto va solo en el paso que lo usa**, nunca en el `env` del job ni
  en un paso que ejecute `npm ci` (lo vería el script de instalación de
  cualquier dependencia). Un job con secretos instala con
  `npm ci --ignore-scripts`; las dependencias de la web pública (`sharp`,
  `tsx`, `next`) no necesitan scripts de instalación. Los jobs de
  `tests.yml` y `cache-dependencias.yml` solo usan el `GITHUB_TOKEN` y
  siguen con `npm ci`.
- **Web pública** (`publicar-web-publica.yml`): `WEB_PUBLICA_CLUBES` está en
  los pasos que lo necesitan (slugs y generación de datos); la compilación de
  la estructura recibe `WEB_PUBLICA_APPS`, el mismo JSON reducido a `slug` y
  `appUrl` (lo único que usa la CSP), sin URLs de bases de datos. La web
  publicada se clona sin credenciales (`persist-credentials: false`; el repo
  es público) y la deploy key se escribe en un fichero temporal solo dentro de
  «Publicar», con las claves SSH del servidor que publica GitHub
  (`api.github.com/meta`), y se borra al terminar.
- **Retención**: `limpiar-actions.yml` borra las ejecuciones de más de 60
  días (antes 7), para poder investigar un incidente de los workflows con
  secretos.

`tests/lib/workflowsCadenaDeSuministro.test.ts` falla si una acción no está
fijada por SHA con su versión, si un job que ejecuta `npm ci` lleva un secreto
en su `env` o en ese paso, si un job con secretos instala sin
`--ignore-scripts` o si el checkout de otro repositorio deja credenciales.

**Ajustes del repo** (los aplica la usuaria en GitHub, **después** de fusionar
la PR: con `sha_pinning_required` un workflow con etiquetas dejaría de
ejecutarse). Settings › Actions › General › «Actions permissions»: «Allow
`rotamosAdmin`, and select non-`rotamosAdmin`, actions and reusable
workflows» con solo «Allow actions created by GitHub» marcado y «Require actions to be pinned to a
full-length commit SHA». Equivale a:

```
gh api -X PUT repos/rotamosAdmin/voleibol-app/actions/permissions \
  -F enabled=true -f allowed_actions=selected -F sha_pinning_required=true
gh api -X PUT repos/rotamosAdmin/voleibol-app/actions/permissions/selected-actions \
  -F github_owned_allowed=true -F verified_allowed=false
```

Al añadir una acción de otro autor hay que permitirla en esa lista, además de
fijarla por SHA.

Tras tocar un workflow con secretos, lanzarlo a mano y comprobar que sigue
funcionando: «Publicar web pública» con `estructura=true`, «Copia de
seguridad», «Purgar datos vencidos», «Actualizar competiciones» y «Limpieza de
Actions Antiguos».

### Tests de integración: solo Postgres (techdebt #912)

Los tests de integración solo necesitan Postgres: la app habla con la base
por `pg`, los tests siembran y comprueban por `pg`
(`tests/setup/tablasPropietario.ts`, ver `docs/TESTING.md`) y Storage se
simula. El job no arranca Kong, PostgREST, GoTrue ni Storage:

1. **Contenedor `postgres`**: la imagen `supabase/postgres` (ver «Versión de
   Postgres en CI»), que ya trae los roles `anon`, `authenticated`,
   `service_role` y `supabase_admin` y los esquemas `auth` y `storage`. La
   arranca `tests/setup/ci/arrancarPostgres.sh` en segundo plano mientras se
   instalan las dependencias, y un paso posterior espera a que acepte
   conexiones. No va como `services:` del job: el runner la descargaría de un
   único registro, y los runners de GitHub comparten IPs y agotan sus límites
   (`toomanyrequests` de ghcr.io, `Data limit exceeded` de public.ecr.aws para
   descargas anónimas, visto en la primera ejecución de la #912). El script
   prueba ghcr.io (autenticado con el `GITHUB_TOKEN`), Docker Hub y
   public.ecr.aws, con reintentos.
2. **`tests/setup/ci/serviciosSupabase.sql`**, como `supabase_admin`
   (`docker exec` al contenedor). La imagen trae el esquema `auth` completo
   para lo que usan las migraciones, pero de `storage` solo el esquema vacío:
   sus tablas las crea el servicio de Storage al arrancar. El script crea
   `storage.buckets` y `storage.objects` con la definición de Storage
   (columnas, claves, dueño `supabase_storage_admin`, permisos y RLS), sin
   sus triggers ni funciones internas; las migraciones del proyecto insertan
   buckets y crean policies sobre ellas. Si una migración nueva usa otra
   tabla o columna de `storage`, hay que añadirla aquí (definición: `pg_dump
   --schema-only -t storage.<tabla>` sobre el Supabase local). Solo para CI.
3. `supabase/migrations/*.sql` y `supabase/seed.sql` con `psql`, lo que
   antes hacía `supabase start`.
4. La baseline con `--fake`, `node-pg-migrate up` y los `ALTER ROLE` de
   `app_voleibol` y `web_publica`, como en «La migración baseline en una
   base nueva».

En local los tests siguen usando el Supabase local completo (`supabase
start`), que también sirve para probar la app a mano; la Data API local ya
no la usa ningún test.

**Tiempos** (de la PR a verde; el camino crítico es la integración):

| | Integración | PR |
|---|---|---|
| Antes (PR del 17 al 20-10-2026: caché de imágenes, `docker load`, `supabase start`) | 315–346 s | ≈ 5,5 min |
| Después (PR de la #912, ejecución 39447611749, sin acierto en la caché de `node_modules`) | 164 s (Postgres listo 8 s después de `npm ci`; tests, 98 s) | 2 min 49 s |

Con la integración reducida, el camino crítico pasa a estar empatado con
«Tests de componentes y lint» (165 s: tests 90 s, lint 35 s). En esa
ejecución ningún job acertó en la caché de `node_modules` (`npm ci`, ~28 s
en cada uno), porque `cache-dependencias.yml` aún no había corrido en
`main`.

### Caché de `node_modules` (techdebt #912)

Los dos jobs restauran `node_modules` de una caché con clave
`node-modules-<SO>-node24-<hash de package-lock.json>` y solo ejecutan
`npm ci` si no acierta. Las cachés de Actions se aíslan por rama (una creada
en un PR solo la lee ese PR; la de `main`, todos) y en `main` los jobs de
tests casi nunca corren (`decidir`), así que la crea
`.github/workflows/cache-dependencias.yml` en `main`: al mergear cambios en
`package-lock.json` o en el propio workflow, los lunes y jueves (una caché
sin leer 7 días se expulsa) y a mano. Si la clave ya existe no hace nada.
Los jobs solo la restauran. Al cambiar `package-lock.json` en una PR, esa PR
no acierta (instala con `npm ci`) hasta que el cambio llega a `main`. La
versión mayor de Node (`24`) va en la clave: si cambia en un workflow,
cambiarla en los tres sitios.

### Versión de Node

Todos los workflows instalan Node con `actions/setup-node@v7` y la versión
exacta fijada (`node-version: '24.22.3'`), no `'24'` ni `check-latest`
(ver `docs/DECISIONES.md`). Con `'24'` a secas, `setup-node` usaría el
Node 24 que traiga la imagen del runner, que va días o semanas por detrás
de los parches de seguridad. El paso «Instalar Node» del log muestra la
versión que corrió.

Cuando Node publique un parche de seguridad de la línea 24:

1. Instalar el parche en local (instalador `.msi` de
   https://nodejs.org/dist/) y comprobar `node -v`.
2. Cambiar `node-version` en los cinco pasos «Instalar Node»: tres en
   `tests.yml`, uno en `cache-dependencias.yml` y uno en
   `publicar-web-publica.yml`.
3. La clave de la caché de `node_modules` no se toca: solo lleva la versión
   mayor (`node24`), y un parche no cambia el ABI de los binarios nativos.
4. Vercel usa la versión mayor configurada en
   el proyecto y el último parche que tenga en cada despliegue: comprobar en
   el log del build que ya lo ha incorporado y volver a desplegar.

---

## Motivo

Evitar divergencias entre:

- Producción
- Supabase local
- GitHub Actions
