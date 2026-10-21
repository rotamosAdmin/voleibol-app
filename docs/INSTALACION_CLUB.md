# Instalar un club nuevo

Procedimiento completo y repetible para dar de alta un club nuevo **en
local** (feature #787, análisis #777), y rutina para mantener todos los
clubes al día. Cada club es un proyecto Supabase propio: la app es monoclub.

Fuera de alcance: el despliegue (Vercel, crons y credenciales de Google por
club) queda para la tarea "Desplegar la aplicación en producción" (issue
#571). Al desplegar, `APP_URL` es obligatoria (el origen público del club,
p. ej. `https://app.mi-club.es`): sin ella la app no arranca, porque con
ella se construyen los enlaces de los emails y el acceso con Google (ver
`.env.club.example` y `docs/ARCHITECTURE.md` §«Cabeceras de seguridad»).
Es la misma URL que los workflows de cron leen como `vars.APP_URL`.

Los detalles técnicos de cada comando están en `docs/CI.md`
§"Sincronización con cada club"; esta guía dice qué hacer y en qué orden.

> **Claude Code no ejecuta ninguno de estos comandos** contra ningún club
> (`esquema:club`, `migrate:club`, `club:instalar`, SQL Editor…): los
> ejecuta el usuario. Ver "Ejecución de SQL y migraciones" en `CLAUDE.md`.

En los ejemplos, `<club>` es el nombre corto del entorno (minúsculas,
números y guiones: `dragons`) y `<ref>` el id del proyecto Supabase.

**Requisitos:** el repositorio con `npm install` hecho. No hace falta
Docker ni el CLI global de Supabase: los scripts usan el de
`node_modules`.

---

## 1. Crear el proyecto en Supabase

1. En la organización de Supabase de la encargada del tratamiento, "New
   project". Las cuentas de los proveedores están a su nombre
   (`compliance/README.md`, "Papeles en el tratamiento").
2. **Región en la UE**, la misma que el resto (`eu-west-1`, Irlanda), por
   RGPD: `compliance/05-proveedores-subencargados.md`.
3. Contraseña de la base: generarla y guardarla aparte. Es la del usuario
   `postgres` (dueño) y solo se usa para migrar.

## 2. Dónde sacar cada valor

| Valor | Dónde |
|-------|-------|
| `<ref>` | Project Settings → General → Project ID (es el subdominio de todas las URLs) |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API: `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API Keys → `service_role` (secreta) |
| `DATABASE_URL` | Botón **«Connect»** → **Session pooler** (`postgres.<ref>@aws-1-<region>.pooler.supabase.com:5432`), con la contraseña de la base del paso 1 |

Usar siempre el **Session pooler**, nunca la "Direct connection"
(`db.<ref>.supabase.co`): esa solo tiene DNS IPv6 y falla con `ENOTFOUND`
en redes sin salida IPv6. Tampoco el pooler de transacciones (puerto 6543):
no sirve para migrar.

## 3. Crear `.env.local.<club>`

Copiar `.env.club.example` como `.env.local.<club>` y rellenarlo. La
plantilla explica cada variable. Este fichero nunca se versiona.

- `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `DATABASE_URL`:
  los del paso 2.
- `DATABASE_URL_APP`: **dejarla vacía** por ahora. El rol `app_voleibol`
  no existe hasta aplicar las migraciones (paso 5).
- SMTP: los datos del proveedor de email del club (hoy Brevo). Sin ellos
  la app arranca, pero no envía invitaciones ni enlaces de recuperación.
- Google (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`): opcional. Las
  credenciales de desarrollo solo cubren `localhost`.
- Federaciones: dejar las URLs de la plantilla. El id del club en cada
  federación no va aquí, va en la temporada (paso 8).

Las tres URLs (`NEXT_PUBLIC_SUPABASE_URL`, `DATABASE_URL` y
`DATABASE_URL_APP`) deben ser del mismo `<ref>`: si no, todos los comandos
abortan antes de conectar.

## 4. Montar el esquema en la base vacía

Siempre primero con `--dry-run`, que no aplica nada:

```
npm run esquema:club -- <club> --dry-run
npm run esquema:club -- <club>
```

Comprobar en la cabecera que muestra que el club y el proyecto (`<ref>`)
son los esperados. `esquema:club` se niega si la base ya tiene tablas en
`public`; para ponerla al día se usa `migrate:club` (paso 12). Qué hace por
dentro: `docs/CI.md` §"La migración baseline en una base nueva".

Al terminar, la base tiene un club genérico ("Club nuevo", sin
responsable del tratamiento ni política: techdebt #784), la temporada
`2026/2027` activa (sin organizadores marcados), los organizadores
disponibles (FMVB, RFEVB y Manual) y los buckets de Storage que usa la app
(`club`, `escudos`, `incidencias`). También crea `personas`, vacío y sin
uso desde la feature #574: se puede borrar desde el dashboard.

## 5. Roles de la base y Data API

Las migraciones crean los roles `app_voleibol` (la app), `web_publica`
(la web pública) y `copia_seguridad` (la copia de seguridad) **sin login ni
contraseña**: nunca van en una migración.

1. En el **SQL Editor** del proyecto:

   ```sql
   ALTER ROLE app_voleibol WITH LOGIN PASSWORD '<secreta>';
   ```

   Contraseña **solo alfanumérica** (o codificada con `encodeURIComponent`
   al ponerla en la URL): `@`, `:`, `/`, `#`, `?` o `%` rompen la URL de
   conexión.
2. En `.env.local.<club>`, `DATABASE_URL_APP` = la misma URL del pooler de
   `DATABASE_URL`, cambiando el usuario por `app_voleibol.<ref>` y la
   contraseña por la nueva:

   ```
   DATABASE_URL_APP=postgresql://app_voleibol.<ref>:<secreta>@aws-1-<region>.pooler.supabase.com:5432/postgres
   ```

   Nunca con el usuario `postgres`: la app iría sin RLS y `dev:club`
   aborta.
3. Solo si el club va a tener web pública (paso 9): lo mismo con
   `web_publica` (`ALTER ROLE web_publica WITH LOGIN PASSWORD '<secreta>'`),
   con otra contraseña distinta. Su URL va en `WEB_PUBLICA_DATABASE_URL` de
   `.env.local.<club>` (usuario `web_publica.<ref>`): ver paso 9.
4. Lo mismo con `copia_seguridad`, con otra contraseña distinta
   (`ALTER ROLE copia_seguridad WITH LOGIN PASSWORD '<secreta>'`). Su URL va
   en `COPIA_DATABASE_URL` (usuario `copia_seguridad.<ref>`): ver paso 10.
5. **Desactivar la Data API** (Project Settings → Data API): la app no usa
   PostgREST.

Detalles: `docs/CI.md` §"Rol de la aplicación `app_voleibol`", §"Rol de la
web pública `web_publica`" y §"Rol de las copias de seguridad
`copia_seguridad`".

## 6. Instalar el club

```
npm run club:instalar -- <club>
```

1. Muestra el proyecto de destino: confirmar solo si es el correcto.
2. Pide el nombre del club y el nombre corto, los datos del responsable
   del tratamiento (razón social, CIF, domicilio, email de protección de
   datos y, si lo hay, DPD) y el primer administrador (nombre, apellidos y
   email opcional).
3. Muestra el resumen y la **política de privacidad tal como se
   publicará**. Revisarla bien antes de confirmar: es la versión 1 y no se
   puede modificar (`textos_legales` es inmutable).
4. Muestra **una sola vez** el usuario y la contraseña temporal del
   administrador. Copiarlos.

Se niega si quedan migraciones pendientes o si el club ya está en uso (ya
tiene administrador o política publicada). Detalles: `docs/CI.md`
§"Instalar un club nuevo".

## 7. Arrancar y primer acceso

```
npm run dev:club -- <club>
```

1. Abrir `http://localhost:3000` y entrar con el usuario y la contraseña
   temporal del paso 6.
2. La app obliga a cambiar la contraseña (`/cambiar-contrasena-inicial`).
3. Si el administrador tiene email y el SMTP está configurado: Ajustes ›
   Administrador permite confirmar el correo y, desde ahí, recuperar la
   contraseña por email.

## 8. Configuración dentro de la app

Todo desde la cuenta del administrador.

1. **Ajustes › Identidad**: datos del club, escudo e imagen del login.
2. **Ajustes › Apariencia**: paleta de colores (o dejar la de por defecto).
3. **Ajustes › General**: duración por defecto de los entrenamientos.
   Atajo: "Importar configuración" (pie de Identidad) carga el fichero que
   genera "Exportar configuración" en otro club (identidad, imágenes,
   paleta y duración). Revisar el modal de cambios antes de confirmar:
   también trae el nombre del club de origen.
4. **Temporadas**: revisar la temporada activa (nombre y fechas) o crear la
   que toque y activarla.
5. **Organizadores** (misma pantalla, «Editar»): marcar los que use el club
   y meter sus datos al marcarlos: FMVB, el id del club; RFEVB, el id del
   club y los ids de grupo (feature #750). Sin organizador marcado no se
   pueden dar de alta competiciones de esa federación.
6. **Pabellones**: alta de los pabellones y canchas del club (la dirección
   se puede importar desde la federación).
7. **Equipos** de la temporada, competiciones, horarios y personas (alta
   una a una o "Importar CSV" en Personas).

## 9. Opcional: web pública

Web estática de partidos y clasificación del club, sin usuario, en
`https://rotamos.github.io/<slug>/`. La publica el workflow «Publicar web
pública» para todos los clubes a la vez, leyendo cada base con el rol
`web_publica`. El repositorio `Rotamos/rotamos.github.io` y su clave de
despliegue (`WEB_PUBLICA_DEPLOY_KEY`) son comunes: no se tocan por club.

El workflow lee la lista de clubes del secreto `WEB_PUBLICA_CLUBES` de
GitHub, que lleva **todos** los clubes publicados (slug y conexión de
cada uno). GitHub no deja leer un secreto, solo reescribirlo entero: por
eso no se edita a mano. Cada club guarda su parte en su
`.env.local.<club>` y `npm run web-publica:clubes` monta el secreto con
todos ellos (feature #793).

1. **Contenido**: la web muestra los partidos y clasificaciones de los
   equipos de la temporada activa, así que antes tiene que estar hecho el
   paso 8 (organizadores, equipos y competiciones), o saldrá vacía.
2. **Rol**: `web_publica` con contraseña alfanumérica (paso 5.3).
3. **Variables del club** en `.env.local.<club>` (bloque «Web pública» de
   `.env.club.example`):

   ```
   WEB_PUBLICA_SLUG=<slug>
   WEB_PUBLICA_DATABASE_URL=postgresql://web_publica.<ref>:<secreta>@aws-1-<region>.pooler.supabase.com:5432/postgres
   ```

   - **Slug**: el tramo de la URL (`rotamos.github.io/<slug>/`).
     Minúsculas, números y guiones, p. ej. `dragons-moralzarzal`. No
     cambiarlo después: cambiaría la URL que el club haya difundido.
   - **URL**: el mismo pooler en modo sesión (puerto 5432) que
     `DATABASE_URL`, con el usuario `web_publica.<ref>` y la contraseña del
     paso 2.
4. **Los demás clubes publicados**, solo la primera vez: cada club que ya
   tenga web tiene que tener también estas dos variables en su
   `.env.local.<club>`, o el comando lo dejará fuera del secreto y dejará de
   publicarse. Collado Villalba (`.env.local.collado`) se publicaba antes de
   este comando:

   - `WEB_PUBLICA_SLUG=cv-collado-villalba`;
   - `WEB_PUBLICA_DATABASE_URL`: la `databaseUrl` que se pegó en el secreto
     (si se guardó en el gestor de contraseñas). Si no se conserva, fijar
     una contraseña nueva en el SQL Editor de **su** proyecto (`ALTER ROLE
     web_publica WITH LOGIN PASSWORD '<nueva>'`) y usar esa. Desde ese
     momento, su web deja de actualizarse (el secreto aún tiene la
     contraseña antigua) hasta el paso 6: hacerlos seguidos.
5. **Comprobar** (no sube nada):

   ```
   npm run web-publica:clubes
   ```

   Lista los clubes con y sin web y, de cada uno con web, lo que se
   publicaría (club, temporada, equipos, partidos y clasificaciones),
   leído con `web_publica` como lo leerá el workflow. Aborta si a algún
   club le falta una de las dos variables, tiene un slug no válido o
   repetido, o su URL es de otro proyecto, de la base local o de un usuario
   que no es `web_publica`, o si no puede conectar.
6. **Subir el secreto y publicar**:

   ```
   npm run web-publica:clubes -- --subir
   ```

   Hace lo mismo que el paso 5 y, tras confirmar, reescribe
   `WEB_PUBLICA_CLUBES` con `gh secret set` (GitHub CLI con `gh auth
   login` hecho; las contraseñas no salen por pantalla). Después ofrece
   lanzar «Publicar web pública» con **«estructura»**: confirmar. La
   página de un club nuevo es estructura, no solo datos, y las ejecuciones
   programadas solo recompilan la estructura si cambia el código: sin esto
   el club daría 404. (Sin `gh`, a mano: GitHub → Actions → «Publicar web
   pública» → «Run workflow», marcando «estructura».)
7. **Comprobar la web**: que el workflow acaba en verde (GitHub → Actions)
   y que `https://rotamos.github.io/<slug>/` muestra el nombre, el escudo y
   los colores del club y sus partidos (GitHub Pages tarda un par de
   minutos en servir lo nuevo). Los demás clubes deben seguir publicados.

A partir de ahí se actualiza sola: cada hora de sábado y domingo y cada 12
horas el resto de la semana. Para dar de baja la web de un club: quitar sus
dos variables y repetir el paso 6. Detalles: `docs/CI.md` §"Web pública de
partidos".

## 10. Copia de seguridad

**Obligatoria antes de meter datos reales.** El workflow «Copia de
seguridad» copia cada noche la base de todos los clubes, y los domingos su
Storage, cifradas y en Backblaze B2 (UE), con 30 días de retención. Lee la
lista de clubes del secreto `COPIAS_CLUBES`, que se monta igual que el de la
web pública: cada club guarda su parte en `.env.local.<club>`. La
configuración común (clave de cifrado, B2, variables de GitHub) se hace una
sola vez: `docs/CI.md` §"Copias de seguridad".

1. **Rol**: `copia_seguridad` con contraseña alfanumérica (paso 5.4).
2. **Clave S3 de Storage**: en el proyecto, Storage → Settings → S3
   Connection → «New access key». Copiar el «Access key ID» y el «Secret
   access key» (este solo se muestra una vez).
3. **Variables del club** en `.env.local.<club>` (bloque «Copia de
   seguridad» de `.env.club.example`):

   ```
   COPIA_DATABASE_URL=postgresql://copia_seguridad.<ref>:<secreta>@aws-1-<region>.pooler.supabase.com:5432/postgres
   COPIA_S3_ACCESS_KEY_ID=<access key id>
   COPIA_S3_SECRET_ACCESS_KEY=<secret access key>
   ```
4. **Comprobar** (no sube nada): `npm run copias:clubes`. Conecta con cada
   club como lo hará el workflow y aborta si a alguno le falta una variable,
   su URL es de otro proyecto, local o de otro usuario, o el rol no puede
   leer todas las tablas. Como con la web pública, los clubes que ya tienen
   copia deben tener sus tres variables en su `.env.local.<club>`, o se
   quedarán fuera del secreto.
5. **Subir el secreto y probar**: `npm run copias:clubes -- --subir`.
   Reescribe `COPIAS_CLUBES` tras confirmar y ofrece lanzar la copia con
   Storage: confirmar, y comprobar que el workflow acaba en verde y que en
   el bucket de B2 aparecen `<club>/base/<fecha>.tar.gz.age` y
   `<club>/storage/<fecha>.tar.gz.age`. GitHub solo lanza a mano los
   workflows que están en `main`: si `copia-seguridad.yml` aún no lo está
   (la primera configuración), la prueba se hace tras el merge, desde
   GitHub → Actions → «Copia de seguridad» → «Run workflow».

Si una copia programada falla, se abre una issue «[Aviso] Ha fallado
«Copia de seguridad»» (`docs/CI.md` §"Avisos de fallos").

## 11. Compliance del club

Qué se repite por club (`compliance/README.md`, "Qué se repite por club"):

- **Política de privacidad** (03): la publica `club:instalar` con los datos
  del paso 6. Nada que hacer a mano.
- **Registro de actividades del responsable** (01): uno por club, generado
  desde la plantilla con sus datos. Se le entrega al club.
- **Contrato de encargo** (04): uno por club, firmado por el club y la
  encargada antes de meter datos reales. Firmado, se guarda **fuera del
  repositorio**.
- **Registro del encargado** (02): una fila más en la tabla de clubes, con
  la fecha del contrato.
- **Proveedores** (05): los DPA son por cuenta de proveedor, no por club;
  un proyecto nuevo en la misma organización de Supabase no exige otro. Sí
  hay que revisar la región (paso 1).
- **Confidencialidad** (10): por persona con acceso a los datos, no por
  club.

## 12. Rutina para cada migración nueva

Cada migración se aplica club a club. Orden:

1. **Local** (`npm run migrate:club -- desa`, o el club que apunte a
   `127.0.0.1`) y tests en verde.
2. **Ver dónde falta**, sin tocar nada:

   ```
   npm run migrate:clubes -- --dry-run
   ```

3. **Club a club**, siempre con `--dry-run` primero, empezando por los de
   prueba (p. ej. Dragons) y acabando por los que tienen datos reales
   (Collado Villalba):

   ```
   npm run migrate:club -- <club> --dry-run
   npm run migrate:club -- <club>
   ```

4. Si la migración crea un rol o algo que no puede ir en ella (una
   contraseña), repetir el paso manual en cada club.

Para deshacer la última en un club: `npm run migrate:club -- <club> down`.

---

## Restaurar una copia de seguridad

Para recuperar un club tras una pérdida de datos (tabla borrada, migración
mal aplicada, proyecto perdido). Se restaura siempre en un **proyecto
nuevo y vacío**, nunca encima del dañado: el dañado se conserva hasta
comprobar la restauración. Lo ejecuta el usuario (son comandos contra una
base).

**Requisitos:** la clave privada de `age` (`docs/CI.md` §"Copias de
seguridad", paso 1), `age` y la CLI de AWS (`winget install
FiloSottile.age Amazon.AWSCLI`) y la base local de Supabase arrancada (su
contenedor trae `psql` 17; en Windows no hay otro).

1. **Elegir y descargar la copia** desde el bucket de B2 (web de Backblaze →
   Browse Files): la última de `<club>/base/` anterior al problema y la
   última de `<club>/storage/`.
2. **Descifrar** en una carpeta temporal fuera del repositorio:

   ```
   mkdir base storage
   age --decrypt -i copias-rotamos.txt <fecha>.tar.gz.age | tar -xz -C base
   ```

   `base/` queda con `restaurar.sql`, `version.txt` (última migración
   aplicada al hacer la copia) y `ref.txt` (proyecto de origen). Igual con la
   de Storage en `storage/`.
3. **Proyecto nuevo**: pasos 1 a 5 de esta guía con un `<club>` nuevo (p. ej.
   `collado-restaurado`). En el paso 4, el esquema tiene que quedar **en la
   migración de `version.txt`**: si `main` tiene migraciones posteriores,
   montarlo desde el commit que la añadió (`git log --oneline --
   migrations/<nombre de version.txt>.sql`, `git checkout <commit>`,
   `npm run esquema:club -- <club>`, `git checkout main`). No hacer el paso 6
   (`club:instalar`): los datos vienen de la copia.
4. **Apuntar las URLs de Storage al proyecto nuevo**: los escudos, logotipos
   e imágenes del club se guardan con la URL completa del proyecto de
   origen. En Git Bash, con los `<ref>` de origen (`ref.txt`) y de destino:

   ```
   sed -i 's#https://<ref-origen>.supabase.co/storage/#https://<ref-destino>.supabase.co/storage/#g' base/restaurar.sql
   ```
5. **Cargar los datos**, en una sola transacción (si algo falla, no queda
   nada a medias):

   ```
   docker exec -i supabase_db_voleibol-app psql "<DATABASE_URL del club nuevo>" --single-transaction -v ON_ERROR_STOP=1 -f - < base/restaurar.sql
   ```

   `restaurar.sql` vacía las tablas que ha dejado `esquema:club` y carga las
   de la copia, incluida `pgmigrations`, sin disparar triggers.
6. **Subir Storage** con una clave S3 del proyecto nuevo (paso 10.2), bucket
   a bucket (`club`, `escudos`, `incidencias`; los crea `esquema:club`):

   ```
   AWS_ACCESS_KEY_ID=<id> AWS_SECRET_ACCESS_KEY=<secreta> aws s3 sync storage/<bucket> s3://<bucket> --endpoint-url https://<ref-destino>.supabase.co/storage/v1/s3 --region <region>
   ```
7. **Supresiones posteriores a la copia**: si entre la fecha de la copia y
   la restauración se suprimió a alguna persona, la copia la trae de vuelta.
   Repetir esas supresiones (Personas → «Suprimir datos») antes de abrir el
   club: constan en la auditoría de datos personales del proyecto dañado
   (operación `SUPRIMIR`).
8. **Comprobar y cambiar**: `npm run dev:club -- <club-nuevo>`, entrar con
   un administrador y revisar los datos recientes, las imágenes y
   Operaciones. Después: `migrate:club` hasta `main` si se montó desde un
   commit anterior, la copia de seguridad (paso 10) y, si tiene, la web
   pública (paso 9). Al desplegar, cambiar las variables del club en Vercel
   por las del proyecto nuevo.
9. **Borrar la carpeta temporal** con los datos descifrados.

La restauración se ensaya **una vez al año** (y tras cambiar el formato de
la copia) con un club de prueba, para saber que funciona antes de
necesitarla.

---

## Lista de comprobación final

- [ ] `npm run migrate:club -- <club> --dry-run` no muestra nada pendiente.
- [ ] Login con el administrador y cambio de contraseña hechos.
- [ ] La cabecera muestra el nombre (y el escudo) del club nuevo.
- [ ] `/privacidad` muestra la política del club, con su razón social y CIF.
- [ ] Ninguna referencia a Collado Villalba: cabecera, login, pestaña del
      navegador («<club> · Rotamos»), política y Ajustes.
- [ ] Ajustes › Identidad, «Versión de la aplicación»: la última migración
      coincide con la de local.
- [ ] Storage del proyecto: existen los buckets `club`, `escudos` e
      `incidencias`.
- [ ] Data API desactivada.
- [ ] Temporada activa con los organizadores del club marcados y sin
      «Faltan datos».
- [ ] Si tiene web pública: `npm run web-publica:clubes` en verde para
      todos los clubes y `https://rotamos.github.io/<slug>/` con sus datos.
- [ ] `npm run copias:clubes` en verde para todos los clubes y la primera
      copia del club (base y Storage) en el bucket de B2.

## Problemas frecuentes

| Síntoma | Causa | Solución |
|---------|-------|----------|
| `ENOTFOUND db.<ref>.supabase.co` | Conexión directa (solo IPv6) | Usar la URL del **Session pooler** (paso 2) |
| `ENOTFOUND …pooler.supabase.com` | Fallo de red o DNS puntual | Reintentar; revisar la red y la URL |
| El comando aborta: URLs de proyectos distintos | Alguna URL copiada de otro club (típico: `DATABASE_URL_APP`) | Las tres con el mismo `<ref>` (paso 3) |
| `dev:club` aborta: `DATABASE_URL_APP` con `postgres` | Se usó el usuario dueño | Usuario `app_voleibol.<ref>` (paso 5) |
| `password authentication failed for user "app_voleibol"` | Falta el `ALTER ROLE`, o la contraseña no coincide | Repetir el paso 5.1 y copiar la misma contraseña |
| Error al interpretar la URL de conexión | Contraseña con `@`, `:`, `/`, `#`, `?` o `%` | Contraseña alfanumérica o codificada (paso 5) |
| `esquema:club` se niega: la base tiene tablas | No es una base vacía | `migrate:club` para ponerla al día |
| `club:instalar` se niega: migraciones pendientes | Falta aplicar alguna | `npm run migrate:club -- <club>` y repetir |
| `club:instalar` se niega: club en uso | Ya tiene administrador o política | Ya está instalado: entrar con ese administrador |
| La web pública del club nuevo da 404 | Se publicó sin «estructura» | Relanzar el workflow marcando «estructura» (paso 9.6) |
| Otro club ha desaparecido de la web pública | Su `.env.local.<club>` no tiene las variables `WEB_PUBLICA_*` cuando se subió el secreto | Añadírselas y repetir `web-publica:clubes -- --subir` (paso 9.4) |
| `web-publica:clubes` no puede leer la base de un club | `web_publica` sin contraseña, o no coincide con la de `WEB_PUBLICA_DATABASE_URL` | Paso 5.3 y la URL del pooler con `web_publica.<ref>` (paso 9.3) |
| `web-publica:clubes -- --subir`: no se encuentra `gh` o falla | GitHub CLI sin instalar o sin `gh auth login` | Instalarlo e iniciar sesión, o subir el secreto a mano (`docs/CI.md`) |
| El workflow falla al leer la base del club | Contraseña de `web_publica` cambiada después de subir el secreto | Repetir `web-publica:clubes -- --subir` (paso 9.6) |
| `copias:clubes`: «el rol no salta RLS» o «sin permiso de lectura» | Falta la migración #903 en el club | `npm run migrate:club -- <club>` |
| `copias:clubes` no puede conectar con un club | `copia_seguridad` sin contraseña, o no coincide con la de `COPIA_DATABASE_URL` | Paso 5.4 y la URL del pooler con `copia_seguridad.<ref>` (paso 10.3) |
| La copia de Storage falla con `AccessDenied` o `InvalidAccessKeyId` | Clave S3 borrada o mal copiada | Una clave nueva (paso 10.2) y repetir `copias:clubes -- --subir` |
| Un club ha dejado de copiarse | Su `.env.local.<club>` no tenía las variables `COPIA_*` al subir el secreto | Añadírselas y repetir `copias:clubes -- --subir` |
| No llegan los emails | SMTP sin configurar en `.env.local.<club>` | Rellenar el bloque de email (paso 3) |
| El botón de Google no funciona | Sin credenciales, o redirección no autorizada | Opcional en local; ver el despliegue (#571) y #917 |
