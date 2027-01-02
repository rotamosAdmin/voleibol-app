# Instalar un club nuevo

Procedimiento completo y repetible para dar de alta un club nuevo **en
local** (feature #787, análisis #777), y rutina para mantener todos los
clubes al día. Cada club es un proyecto Supabase propio: la app es monoclub.

Publicar el club en Vercel es el §13. `APP_URL` es obligatoria en un
despliegue (el origen público del club, p. ej.
`https://dragons.rotamos.es`): sin ella la app no arranca, porque con ella se
construyen los enlaces de los emails y el acceso con Google (ver
`.env.club.example` y `docs/ARCHITECTURE.md` §«Cabeceras de seguridad»).
Las tareas programadas (crons) de un club nuevo están en el §13; el
login con Google (un solo cliente OAuth para todos los clubes) está en el §14;
la revisión de las cuentas y plataformas (2FA, tope de gasto, claves) está en
el §15; el DNS de `rotamos.es` contra la suplantación de emails (SPF, DKIM,
DMARC y CAA), el §16.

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
4. **TLS obligatorio:** Database → Settings → SSL Configuration →
   «Download certificate» y compararlo con `certificados/supabase-ca.crt`
   (`Get-FileHash`). Si es distinto, se concatena a ese fichero en una
   rama y se publica antes de seguir (`docs/CI.md` §«Conexión TLS a
   Postgres»). Después, activar «Enforce SSL on incoming connections»: en un
   club nuevo no hay ninguna versión anterior que conecte sin cifrar.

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
no sirve para migrar. Ese es el de la app (`DATABASE_URL_APP`, paso 5).

## 3. Crear `.env.local.<club>`

Copiar `.env.club.example` como `.env.local.<club>` y rellenarlo. La
plantilla explica cada variable. Este fichero nunca se versiona.

- `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `DATABASE_URL`:
  los del paso 2.
- `DATABASE_URL_APP`: **dejarla vacía** por ahora. El rol `app_voleibol`
  no existe hasta aplicar las migraciones (paso 5).
- SMTP: los datos del proveedor de email del club (hoy Brevo). Sin ellos
  la app arranca, pero no envía invitaciones ni enlaces de recuperación.
  El dominio de `SMTP_FROM` necesita SPF, DKIM y DMARC (§16).
- Google (`GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`): opcional. Las
  credenciales de desarrollo solo cubren `localhost`; las de Producción,
  en el §14.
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
disponibles (FMVB, RFEVB, ADS Sierra y Manual) y los buckets de Storage que usa la app
(`club`, `escudos`, `incidencias`, `clupik`). También crea `personas`, vacío y sin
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
   `DATABASE_URL`, cambiando el usuario por `app_voleibol.<ref>`, el puerto
   por **6543** (Transaction pooler) y la contraseña por la nueva:

   ```
   DATABASE_URL_APP=postgresql://app_voleibol.<ref>:<secreta>@aws-1-<region>.pooler.supabase.com:6543/postgres
   ```

   La app no guarda estado de sesión en la conexión, así que va por el
   pooler de transacciones: en Vercel cada instancia abre sus conexiones, y
   las del Session pooler del plan gratuito se agotan en cuanto hay varias
   instancias a la vez (`docs/ARCHITECTURE.md`, «Transacciones por
   petición»).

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
3. **Ajustes › General**: duración por defecto de los entrenamientos y, si
   el club lo quiere y la instalación tiene `MARCADOR_URL` y
   `MARCADOR_TOKEN`, «Marcador en directo».
   Atajo: "Importar configuración" (pie de Identidad) carga el fichero que
   genera "Exportar configuración" en otro club (identidad, imágenes,
   paleta y duración). Revisar el modal de cambios antes de confirmar:
   también trae el nombre del club de origen.
4. **Temporadas**: revisar la temporada activa (nombre y fechas) o crear la
   que toque y activarla.
5. **Organizadores** (misma pantalla, «Editar»): marcar los que use el club
   y meter sus datos al marcarlos: FMVB, el id del club; RFEVB, el id del
   club y los ids de grupo (feature #750); ADS Sierra no pide nada (sus
   páginas se suben a Storage, «ADS Sierra: subir las páginas de Clupik»).
   Sin organizador marcado no se pueden dar de alta competiciones suyas.
6. **Pabellones**: alta de los pabellones y canchas del club (la dirección
   se puede importar desde la federación).
7. **Equipos** de la temporada, competiciones, horarios y personas (alta
   una a una o "Importar CSV" en Personas).

### ADS Sierra: subir las páginas de Clupik

Clupik no deja que la app lea su web (feature #1063): cada semana se guardan
desde el navegador el calendario y la clasificación de cada grupo en el que
juega el club, y `npm run clupik:subir` los sube al bucket `clupik` de
Storage y sincroniza.

**La carpeta en tu ordenador.** Una por temporada (el nombre da igual, p. ej.
`Documentos\ADS\2026-2027`), y dentro `<categoría>\<fase>\<grupo>\`
(o `<categoría>\<fase>\` si la fase no tiene grupos, o solo `<categoría>\` si la
categoría es una sola competición, p. ej. una liga a ida y vuelta):

```
2026-2027\
  infantil-femenino\
    1fase\
      grupo2\        ← calendario y clasificación de ese grupo
  cadete-femenino\
    2fase\
      grupooro\
  alevin-femenino\    ← competición única: calendario y clasificación aquí mismo
```

Una carpeta tiene páginas o subcarpetas, no las dos cosas (el script lo
señala). Se configura en la app igual en los tres casos.

Las categorías se llaman exactamente así: `absoluto-femenino`,
`absoluto-masculino`, `alevin-femenino`, `alevin-mixto`, `benjamin-mixto`,
`cadete-femenino`, `cadete-mixto`, `infantil-femenino`, `infantil-mixto`,
`juvenil-femenino`. Fases y grupos, solo minúsculas, números y guiones
(`1fase`, `grupo2`, `grupooro`). En Supabase no hay que crear nada: al
subir se crean las carpetas.

**Cada semana, por cada grupo**

1. En el navegador, en Clupik, abrir el grupo → pestaña *Calendario* → ver
   **todas las jornadas** (la dirección termina en `/all`) → `Ctrl + S` →
   *Tipo*: «Página web, completa» o «solo HTML» (sirven las dos) → guardar
   en la carpeta del grupo. El nombre del fichero da igual, y si ya estaba
   el de la semana pasada se puede sobrescribir o dejar: vale el más
   reciente.
2. Lo mismo con la pestaña *Clasificación*.

**Subir y sincronizar** (una vez, cuando estén todos los grupos). En la
terminal de VS Code, en la carpeta del proyecto:

```
npm run clupik:subir -- collado "C:\Users\oruiz\OneDrive\Documents\ADS\2026-2027"
```

(`dragons` para el otro club; `desa` para la base local). Salida esperada:

```
Club «collado» (.env.local.collado) → proyecto Supabase <ref>

Páginas de C:\...\2026-2027:
  ✓ infantil-femenino/1fase/grupo2: 55 partidos, 11 equipos

Subiendo a clupik/2026-2027/:
  ↑ infantil-femenino/1fase/grupo2

Sincronizando las competiciones de Clupik:
  ✓ Infantil ADS · infantil-femenino/1fase/grupo2
```

Comprueba cada grupo como la app antes de subir: si algo no vale (✖), lo
dice y no sube nada. Sube a la carpeta de la temporada activa del club
(«2026/2027» → `2026-2027`). Con `--comprobar` solo revisa, sin subir; con
`--sin-sincronizar` sube pero no sincroniza.

**Grupos nuevos.** Si el script dice «Grupos nuevos (en la app, "Actualizar
catálogo" y enlázalos)»: Temporadas › la temporada › «Nueva competición» →
ADS Sierra → «Actualizar catálogo» → elegir el grupo («infantil · femenino ·
1ª Fase · Grupo 2») → «Vuestro equipo en el grupo» → crear (queda a 3
sets). Después, «Sincronizar ahora» o volver a lanzar el script.

Errores típicos (los da el script con ✖, o salen en el estado de la
competición):

- «Falta la página de Calendario/Clasificación en la carpeta …»: falta
  subir una de las dos.
- «… no es el de todas las jornadas»: se guardó el calendario de una sola
  jornada; volver a guardarlo con todas.
- «… no son del mismo grupo»: el calendario y la clasificación son de
  grupos distintos.
- «… es la pantalla "Comprobando tu navegador"»: se guardó antes de que
  Clupik cargara la página; esperar a que salga y guardar de nuevo.
- «El equipo … no está en la clasificación»: la competición está enlazada a
  otro grupo o equipo; editarla y volver a elegir.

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

## 13. Publicar el club en Vercel

Cada club es **un proyecto de Vercel propio** (`rotamos-<club>`) sobre el
mismo repositorio, con su Supabase y su subdominio de `rotamos.es`: la app es
monoclub, así que un despliegue lleva las variables de un solo club. Plan
**Pro**: el DPA de Vercel solo cubre Pro y Enterprise
(`compliance/05-proveedores-subencargados.md`).

1. **Proyecto**: vercel.com/new → importar el repositorio. Framework Next.js,
   comandos por defecto. Las funciones corren en `dub1` (`vercel.json`, común
   a todos los proyectos).
2. **Variables de entorno**, solo en **Production**, antes del primer
   despliegue (Settings › Environment Variables). Las del `.env.local.<club>`
   que usa la app:

   | Variable | Valor |
   |----------|-------|
   | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | las del club |
   | `DATABASE_URL_APP` | el rol `app_voleibol` por el pooler de transacciones (paso 5) |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | las del proveedor de email |
   | `FMVB_API_BASE_URL`, `RFEVB_API_BASE_URL` | las de la plantilla |
   | `APP_URL` | `https://<club>.rotamos.es` |
   | `MARCADOR_URL`, `MARCADOR_TOKEN` | opcionales, solo si el club quiere el marcador en directo: `https://marcador.rotamos.es` y una credencial propia de este club (*Sensitive*), cuyo resumen SHA-256 se da de alta en el marcador (`PARTNER_TOKENS`). Para que los partidos lleven los escudos, en el Vercel **del marcador** añade a `PARTNER_LOGO_URLS` (entradas separadas por comas) `<nombre>=https://<proyecto>.supabase.co/storage/v1/object/public/`, con el mismo nombre que en `PARTNER_TOKENS` y la barra final, y vuelve a publicar el marcador. Compruébalo importando en el programa de vídeo un partido de prueba: sin esta entrada se crea sin escudos y sin ningún error |
   | `WEB_PUBLICA_SLUG` | el slug de su web pública (el mismo del `.env.local.<club>`); solo si publica su web. Es el que acepta el contador de visitas |
   | `CRON_SECRET` | un valor propio de cada club (64 caracteres hexadecimales) |
   | `TOTP_CLAVE_CIFRADO` | otro valor propio de cada club (64 caracteres hexadecimales: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`), el mismo para siempre: cifra la verificación en dos pasos de las cuentas y, si cambia, nadie con la verificación activa puede entrar hasta que se la quiten. Sin ella la app no arranca |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | opcionales: las del cliente OAuth común (§14) |

   **Nunca** `DATABASE_URL` (el dueño de la base, solo para migrar), ni
   `COPIA_*` ni ningún `WEB_PUBLICA_*` salvo `WEB_PUBLICA_SLUG` (los demás son de los workflows de GitHub). Las tres
   URLs de Supabase deben ser del mismo `<ref>`.
3. **Solo `main`**: no hay que configurar nada. Lo fija `vercel.json`
   (`git.deploymentEnabled`) para todos los proyectos: una rama o una PR no
   genera despliegue. Sin previews.
4. **Dominio**: Settings › Domains → `<club>.rotamos.es`; Vercel muestra un
   `CNAME` propio del proyecto, que se crea en la zona DNS del dominio sin
   tocar los demás registros (los del correo).
5. **Comprobar**: `https://<club>.rotamos.es/login` carga y entra el
   administrador; `curl.exe -I` del login devuelve las cabeceras de
   seguridad; Ajustes › Identidad muestra la versión y el entorno
   `Producción`.

Si el email falla con «IP no reconocida», es el bloqueo de IPs de Brevo:
las funciones de Vercel salen de IPs que cambian, así que se desactiva
(Security › Authorized IPs).

6. **Tareas programadas** (`docs/CI.md` §«Tareas programadas»), con el
   `CRON_SECRET` del paso 2:
   - **cron-job.org**: dos trabajos nuevos, `POST` a
     `https://<club>.rotamos.es/api/cerrar-sesiones-vencidas` (cada 15 min) y
     `/api/actualizar-partidos-jugados` (cada 10 min, sábados y domingos de
     10:00 a 23:00, zona Europe/Madrid), con la cabecera
     `Authorization: Bearer <CRON_SECRET>`. *Test run* debe dar `200`.
   - **GitHub Actions** (Settings › Secrets and variables › Actions): la
     variable `APP_URL_<CLUB>` y el secreto `CRON_SECRET_<CLUB>` (el club en
     mayúsculas), y el club añadido a la `matrix` de
     `actualizar-competiciones.yml` y `purgar-datos-vencidos.yml`. Probar
     cada uno con *Run workflow*. Los trabajos de cron-job.org que los
     lanzan son por workflow, no por club (también el de las 16:00 de las
     competiciones de Clupik, `docs/CI.md` §«Tareas programadas»): no se
     tocan.

Cada versión nueva se publica fusionando en `main`
(`docs/WORKFLOW.md` §«Publicar una versión»).

---

## 14. Login con Google

Un solo cliente OAuth de Google sirve a todos los clubes: la app no guarda
credenciales por club, solo `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` en
Production de cada proyecto de Vercel (los mismos valores en todos). Vive en
un proyecto de Google Cloud propio de Rotamos, con una cuenta de Google sin
datos personales, y se maneja desde **Google Auth Platform** (buscarlo en la
barra de la consola).

**Configuración del proyecto (una sola vez)**

1. **Información de la marca**: nombre «Rotamos», correo de asistencia (el de
   la cuenta con la que se entra en la consola o un Grupo de Google que
   gestione; no admite otro), página principal y política de privacidad (la
   de un club, `https://<club>.rotamos.es/privacidad`, que es pública), el
   dominio autorizado `rotamos.es` y un contacto del desarrollador.
2. **Dominio verificado**: Google exige que `rotamos.es` esté verificado en
   Search Console, con la misma cuenta que administra el proyecto, como
   propiedad de tipo **Dominio** (registro `TXT` `google-site-verification=…`
   en el DNS, junto a los demás sin tocarlos). **No se borra nunca**. Si falta,
   la marca no se puede publicar («el sitio web … no está registrado a tu
   nombre»); tras verificar hay que esperar hasta 24 horas.
3. **Público**: tipo **Externo** y estado **En producción**. En «Pruebas» solo
   entran los usuarios de prueba y las sesiones de Google caducan a los 7 días.
4. **Acceso a los datos**: solo `openid`, `userinfo.email` y `userinfo.profile`
   (no son sensibles: la app no necesita verificación de Google).

**Cliente OAuth** (Clientes › Crear cliente): tipo *Aplicación web*, sin
«Orígenes de JavaScript» (el flujo va por el servidor) y con una **URI de
redirección por club**, exacta y sin barra final:

```
https://<club>.rotamos.es/api/auth/google/callback
```

**Alta de un club nuevo**: añadir su URI al cliente existente, cargar las dos
variables en Production de su proyecto de Vercel y **redesplegar** (las
variables solo se aplican a despliegues nuevos). El secreto no va en el
repositorio ni se pega en chats o tickets; en Google Cloud solo se ve entero al
crearlo.

**Comprobar**: en `https://<club>.rotamos.es/login`, «Google» con una cuenta
cuyo email exista en la app entra. Con un email sin cuenta, la app responde «No
hay ninguna cuenta con ese email de Google»: el login funciona y falta el
alta.

Google es un responsable independiente del tratamiento
(`compliance/05-proveedores-subencargados.md`).

---

## 15. Cuentas y seguridad

La seguridad de Rotamos depende tanto del código como de las cuentas que lo
publican y guardan los datos: quien entre en una de ellas se lleva todo. Un
merge a `main` despliega todos los clubes (y el plan gratuito de GitHub no
permite proteger la rama), Supabase da la base completa, Vercel las variables
de entorno con todas las claves y B2 las copias. Son tareas manuales, en cada
panel; ninguna se puede comprobar desde el repositorio.

**Para cada servicio**: 2FA con app de autenticación o llave (no SMS), códigos
de recuperación guardados **fuera del ordenador** (sin ellos, activar el 2FA
puede dejar fuera de la propia cuenta) y solo las personas que hagan falta.

**Una sola vez para toda la plataforma** (un club nuevo no las repite):

*GitHub*
- [ ] 2FA en la cuenta personal y en la organización `Rotamos` (Settings ›
      Authentication security › «Require two-factor authentication»).
- [ ] Settings › Developer settings: sin tokens personales ni OAuth Apps que no
      se usen. El token de cron-job.org es *fine-grained*, solo con «Actions:
      Read and write» en los repos que lanza, y con caducidad.
- [ ] Repo `voleibol-app` › Settings › Code security: «Dependabot alerts»,
      «Secret scanning» y «Push protection» activados, sin alertas abiertas
      (`docs/CI.md` §«Detección de secretos»).
- [ ] Repo `voleibol-app` › Settings › Actions › General: solo acciones de
      GitHub y «Require actions to be pinned to a full-length commit SHA»
      (`docs/CI.md` §«Cadena de suministro de GitHub Actions»).

*Brevo*
- [ ] 2FA y clave SMTP solo para el envío. La restricción de IP se revisa
      sabiendo que Vercel no tiene IP fija.

*Google Cloud* (§14)
- [ ] 2FA; el cliente OAuth solo con URI de redirección de `*.rotamos.es`, sin
      `localhost` en Producción.

*Backblaze B2* (§10)
- [ ] 2FA; la clave de aplicación limitada al bucket de copias y, si el ciclo
      de vida lo permite, sin permiso de borrado; la clave privada de `age`
      guardada fuera del ordenador (es la única forma de descifrar las copias).

*cron-job.org*
- [ ] 2FA si lo admite y contraseña única: guarda los `CRON_SECRET` y el token
      de GitHub.

*DonDominio* (`rotamos.es`)
- [ ] 2FA y bloqueo de transferencia del dominio: quien controla el DNS
      controla los emails y puede emitir certificados para `*.rotamos.es`.
- [ ] SPF, DKIM, DMARC y CAA publicados (§16).

*Gestor de contraseñas*
- [ ] Todas las credenciales anteriores en un gestor. Los
      `.env.local.<club>` solo en el ordenador de trabajo (con cifrado de
      disco) y en el gestor.

**Para cada club** (se repiten en cada club nuevo):

*Vercel* (el proyecto del club; 2FA y miembros del equipo se revisan una vez)
- [ ] **Spend Management**: tope de gasto con aviso y pausa. En Pro el uso por
      encima del incluido se cobra: un ataque de peticiones se convierte en
      factura.
- [ ] **Firewall: regla de límite de peticiones** (`limite-publico`, abajo,
      techdebt #1039) y saber activar «Attack Challenge Mode».
- [ ] Deployment Protection: las URLs `*.vercel.app` de los despliegues piden
      autenticación de Vercel; solo responde el dominio `<club>.rotamos.es`.
- [ ] Variables sensibles (`DATABASE_URL_APP`, `SUPABASE_SERVICE_ROLE_KEY`,
      `SMTP_PASSWORD`, `CRON_SECRET`, `TOTP_CLAVE_CIFRADO`, `GOOGLE_CLIENT_SECRET`) marcadas como
      «Sensitive».
- [ ] Tokens de acceso de la cuenta: borrar los que no se usen.

*Supabase* (el proyecto del club, en su organización; 2FA de la cuenta y
organizaciones sin miembros de más)
- [ ] «Enforce SSL» (solo **después** de desplegar el código que conecta con
      TLS, #1034; antes, la app dejaría de conectar).
- [ ] Data API desactivada o sin `public` en los esquemas expuestos (§5): la
      app solo usa `pg` y Storage. Tras tocarlo, subir y ver una foto de
      incidencia para comprobar que Storage sigue funcionando.
- [ ] Authentication: alta de usuarios (*signups*) de Supabase Auth
      desactivada, que la app no usa.
- [ ] Claves: la `service_role` heredada (JWT sin caducidad) sustituida por una
      clave `sb_secret_…`, revocable por separado, y la antigua revocada.
- [ ] Contraseñas de `postgres`, `app_voleibol`, `web_publica` y
      `copia_seguridad` largas y aleatorias (≥ 32 caracteres) y **distintas
      por club**.
- [ ] Security Advisor revisado (#312).

### Firewall de Vercel: límite de peticiones (techdebt #1039)

La app solo limita por sí misma el login, la recuperación de contraseña y el
cambio de email (`intentos_acceso`). Todo lo demás que alguien puede pedir sin
sesión, o con una cuenta cualquiera, lo frena el Firewall de Vercel, que se
configura **en cada proyecto** (`rotamos-cv-villalba`, `rotamos-dragons`): en
Vercel, proyecto › **Firewall** › *Configure* › *Add New… › Rule*.

El plan solo admite **una regla de *rate limit* por proyecto**, y cada bloque
«If» solo lleva una condición (no se puede añadir un `AND` dentro del bloque).
Por eso es una única regla, `limite-publico`, con cinco bloques «If» unidos con
**OR** y un contador compartido por IP:

| Bloque «If» (todos con OR) | Qué frena |
|---|---|
| Request Path *starts with* `/api/ligas/` | API pública de liga: cada petición puede llegar a la base |
| Request Path *starts with* `/liga/acta/` | Página pública del acta, con un UUID distinto en cada petición |
| Request Path *equals* `/api/club/icono` | Pública; el servidor guarda el icono, pero cada petición sigue siendo una invocación |
| Request Path *equals* `/api/visitas-web-publica` | Infla el contador y gasta invocaciones |
| Request Path *equals* `/login` | Complementa el límite por cuenta de la app: frena el relleno de credenciales desde una IP |

Debajo de los bloques: **Rate Limit › Fixed Window**, **60** segundos, **120**
peticiones, clave **IP Address**, y *Then* **Too Many Requests (429)**.

Como el contador es uno solo, las peticiones a las cinco rutas se suman: ya no
hay un umbral por ruta. Se ha escogido 120 porque un pabellón, un colegio o
una familia comparten IP y no deben quedarse fuera; en `/login` y en la ruta
de visitas no se distingue el método (`POST`), que no cambia el resultado en
la práctica. Si la regla bloquea a quien no
debe, se sube el número; no se quita la regla. Una regla bloqueada por error
se desactiva desde el mismo panel, sin desplegar. Si el plan permitiera más
reglas, convendría separarla por ruta, con un umbral por cada una.

**Probarla.** Un `curl` en ráfaga no sirve: Vercel reta por sí mismo a los
clientes que no son un navegador a partir de unas 20 peticiones seguidas desde
una IP (`403` con `X-Vercel-Mitigated: challenge` y `Retry-After`), sin ninguna
regla propia y antes de que la regla llegue a su umbral; con este plan no se
ha encontrado forma de desactivarlo. El resultado de una regla que actúa se ve
en Firewall › Traffic, serie *Rate Limited*. Con `curl.exe -s -D - -o NUL <url>`
se ven las cabeceras de una respuesta bloqueada.

El reto no debería afectar a las tareas programadas: los workflows «Actualizar
competiciones» y «Purgar datos vencidos» llaman a la app con `curl` una vez al
día desde GitHub Actions, muy por debajo del umbral. Tras crear la regla, se
miran sus ejecuciones en GitHub (pestaña Actions) y se comprueba que siguen en
verde; un `403` ahí sería este reto y se abre un caso con el soporte de Vercel
como falso positivo.

**Si hay un ataque** (picos de invocaciones en el uso de Vercel, o el tope de
gasto —*Spend Management*— a punto de saltar): Firewall › **Attack Challenge
Mode**, activar. Todo visitante pasa un reto del navegador; puede bloquear
llamadas que no vienen de un navegador (cron-job.org, la web pública en GitHub
Pages que avisa de cada visita), así que se activa solo mientras dura el ataque
y se desactiva después. Los dos proyectos son independientes: se activa en el
que recibe el ataque.

---

## 16. DNS de `rotamos.es`: SPF, DKIM, DMARC y CAA (techdebt #1040)

Sin estos registros cualquiera puede enviar un email con remitente
`…@rotamos.es` («Rotamos: restablece tu contraseña») y los buzones de las
familias no tienen ninguna regla para rechazarlo. Se configuran **una vez**
en el panel de DNS de DonDominio (la zona del dominio); la app no cambia.
Cada club envía con su `SMTP_FROM`: si un club usa un dominio propio, ese
dominio necesita los mismos SPF, DKIM y DMARC (se repite este apartado con
ese dominio).

Reglas que evitan los fallos típicos:

- **Un solo registro SPF** por nombre. Dos TXT que empiecen por `v=spf1` lo
  invalidan (`permerror`): se edita el existente, no se añade otro. Otros TXT
  en el mismo nombre (el `brevo-code` del paso 3) no molestan.
- **SPF admite 10 consultas DNS** (cada `include:` suma). Con DonDominio y
  Brevo sobra.
- **DMARC aprueba si pasa SPF *o* DKIM alineado con el dominio del `From`.**
  Brevo envía con su propio dominio de rebote (`gw.d.sender-sib.com`): su SPF
  pasa, pero para ese dominio, no para `rotamos.es`. Lo que alinea es el
  **DKIM**: sin autenticar el dominio en Brevo, DMARC fallaría aunque el SPF
  de `rotamos.es` sea correcto.
- **Nunca se pasa directamente a `p=reject`/`-all`** si el dominio envía
  email: primero `p=none` y `~all` unas semanas, leyendo los informes.

### Paso 0 · Ver qué hay hoy

PowerShell, en cualquier carpeta. Cada comando muestra lo que está publicado
(el DNS puede tardar minutos en reflejar un cambio):

```powershell
nslookup -type=TXT rotamos.es
nslookup -type=TXT _dmarc.rotamos.es
(Invoke-RestMethod "https://dns.google/resolve?name=rotamos.es&type=CAA").Answer | Format-List name, type, data
```

- El primero debe mostrar la línea `v=spf1 …`. Si hay más de una, hay que
  fundirlas en una.
- El segundo, `Non-existent domain`, si aún no hay DMARC.
- El tercero, sin resultado, si aún no hay CAA. Se consulta por la API de
  Google porque `Resolve-DnsName -Type CAA` no existe en PowerShell 5.

### Paso 1 · Averiguar desde qué dominio sale el email

En Vercel, proyecto del club › Settings › Environment Variables, mira
`SMTP_FROM` (o en `.env.local.<club>`). Ese es el remitente real. En
Collado y Dragons es `equipo@rotamos.es`.

| `SMTP_FROM` termina en… | Qué hacer |
|---|---|
| `@rotamos.es` | Pasos 2 a 4: SPF con Brevo, DKIM de Brevo y DMARC |
| otro dominio (el del club, o el de Brevo) | Los pasos 2 a 4 en **ese** dominio, en su propio DNS (si es el de Brevo, no se puede: pide un remitente de un dominio del club, #921). `rotamos.es` pasa a la fila siguiente |
| ninguno: `rotamos.es` no envía nunca email, solo recibe | SPF `v=spf1 include:spf.dondominio.com -all` y DMARC `v=DMARC1; p=reject` directamente; se saltan los pasos 2 a 4 (el CAA, paso 5, se hace igual) |

### Paso 2 · SPF

En el panel de DonDominio, en la gestión de DNS del dominio, editar el TXT de
`rotamos.es` que ya existe (el que empieza por `v=spf1`; no crear otro):

```
v=spf1 include:spf.dondominio.com include:spf.brevo.com ~all
```

`~all` (softfail) y no `-all` hasta el paso 6. Si no se envía nada desde
DonDominio (solo recibe), se mantiene su `include:` por si acaso.

### Paso 3 · DKIM de Brevo

1. Brevo › Remitentes, dominios y direcciones IP dedicadas › Dominios ›
   *Autentica dominio* en la fila de `rotamos.es` (o *Añadir un nuevo
   dominio* si no está).
2. Brevo muestra cuatro registros. Los tres primeros son obligatorios;
   créalos en la zona de DonDominio **tal como los muestra el panel**
   (botón *Copiar*, porque el valor se corta en pantalla):

   | Tipo | Nombre | Valor |
   |---|---|---|
   | TXT | `@` | `brevo-code:…` |
   | CNAME | `brevo1._domainkey` | `b1.rotamos-es.dkim.brevo.com` |
   | CNAME | `brevo2._domainkey` | `b2.rotamos-es.dkim.brevo.com` |
   | TXT | `_dmarc` | el del paso 4 |

   Si el nombre queda como `brevo1._domainkey.rotamos.es.rotamos.es`, sobra
   la parte final.
3. Esperar unos minutos y pulsar de nuevo la autenticación en Brevo: el
   dominio pasa a «Autentificado». «Estado de marca: Sin marca» es el
   subdominio opcional para los enlaces de seguimiento de Brevo y no
   interviene.

### Paso 4 · DMARC

Crear el TXT en el nombre `_dmarc` (DonDominio añade `.rotamos.es`) con el
valor que propone Brevo:

```
v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com
```

Los informes agregados (IPs y dominios, sin datos de personas) los recibe y
los muestra Brevo, así que no hace falta un buzón propio. Con un buzón
propio, tiene que ser de `rotamos.es` (o un reenvío de DonDominio): los
receptores solo envían informes a otro dominio si ese dominio lo autoriza.

### Paso 5 · CAA

Averigua antes qué autoridad emite los certificados de `*.rotamos.es` (si no
coincide con la del registro, Vercel no podrá renovarlos):

```powershell
$tcp = New-Object Net.Sockets.TcpClient('dragons.rotamos.es', 443)
$ssl = New-Object Net.Security.SslStream($tcp.GetStream())
$ssl.AuthenticateAsClient('dragons.rotamos.es')
$ssl.RemoteCertificate.Issuer
$tcp.Close()
```

Debe salir `O=Let's Encrypt` (lo que usan Vercel y GitHub Pages; el `CN`, como
`YR2`, es solo su intermedio). Si es otra autoridad, el CAA se escribe con
esa. Después, en DonDominio, un registro CAA en `rotamos.es`: flag `0`, tag
`issue`, valor `letsencrypt.org` (sin comillas si el panel separa los
campos). Cubre también los subdominios. Se comprueba con la consulta del
paso 0.

### Paso 6 · Comprobar y endurecer

1. **Cabeceras**: desde la app, enviar «recuperar contraseña» o una
   invitación a una cuenta de Gmail propia › abrir el mensaje en Gmail web ›
   ⋮ › *Mostrar original*. Deben aparecer `SPF: PASS`, `DKIM: PASS` con
   `rotamos.es` y `DMARC: PASS`. El SPF sale para `gw.d.sender-sib.com`; lo
   que sostiene a DMARC es el DKIM (`header.i=@rotamos.es`). Si DMARC falla
   y SPF/DKIM pasan, es un problema de **alineación**: falta el paso 3.
2. **Consultas**: `nslookup -type=TXT _dmarc.rotamos.es` muestra la política.
3. **Certificados**: Vercel › proyecto › Settings › Domains: el dominio sigue
   en «Valid Configuration» tras publicar el CAA.
4. **Tras unas semanas** con informes limpios (todo lo legítimo en `pass`):
   `p=quarantine`, y si no hay incidencias, `p=reject`. El SPF pasa a `-all`
   solo cuando DMARC ya lo confirma; ese SPF solo decide sobre el correo cuyo
   remitente de rebote sea `rotamos.es`, no sobre el de Brevo.

**Si los emails de la app acaban en spam o no llegan** después de un
cambio: vuelve al valor anterior (`p=none`, `~all`) y mira el informe DMARC
o las cabeceras del mensaje; casi siempre falta un `include:` o el DKIM sin
autenticar. Un CAA que no incluye a la autoridad correcta no rompe los
certificados ya emitidos, pero sí su renovación: se corrige con el mismo
panel.

Estado de la zona (se actualiza al cambiarla):

| Registro | Valor | Hecho |
|---|---|---|
| SPF | `v=spf1 include:spf.dondominio.com include:spf.brevo.com ~all` | [x] |
| DKIM | Brevo: `brevo-code`, `brevo1`/`brevo2._domainkey`; dominio «Autentificado» | [x] |
| DMARC | `v=DMARC1; p=none; rua=mailto:rua@dmarc.brevo.com` (luego `quarantine`, `reject`) | [x] |
| CAA | `0 issue "letsencrypt.org"` | [x] |
| Prueba con Gmail en Collado y en Dragons: SPF, DKIM y DMARC en `pass` | | [x] |

---

## Restaurar una copia de seguridad

Hay dos casos, con los mismos primeros pasos:

- **Restauración real**, para recuperar un club tras una pérdida de datos
  (tabla borrada, migración mal aplicada, proyecto perdido). Se restaura
  siempre en un **proyecto nuevo y vacío**, nunca encima del dañado: el
  dañado se conserva hasta comprobar la restauración.
- **Ensayo**, **una vez al año** y tras cambiar el formato de la copia: se
  restaura la copia de un club en la base local (`desa`) para saber que
  funciona antes de necesitarla.

Lo ejecuta la encargada, no Claude Code: son comandos contra una base.

### Antes de empezar

- **Terminal: Git Bash**, en todos los pasos. Ni `cmd` ni PowerShell:
  no tienen `head` ni `<`, y Windows PowerShell 5 guarda con `>` en
  UTF-16, que `psql` no entiende. Git Bash se abre desde el menú Inicio, o
  con clic derecho en una carpeta → «Open Git Bash here». El indicador
  acaba en `MINGW64 /c/…`; en `cmd` es `C:\…>` y en PowerShell, `PS C:\…>`.
- **Programas**: `age` y la CLI de AWS (`winget install FiloSottile.age
  Amazon.AWSCLI`, y abrir una terminal nueva), Docker Desktop y la base
  local de Supabase arrancada (`npx supabase start` en el repositorio): su
  contenedor trae `psql` 17, y en Windows no hay otro.
- **La CLI de AWS con el cliente de transferencia clásico** (una vez por
  equipo). Con el CRT, que usa por defecto, Supabase Storage rechaza las
  transferencias con `SignatureDoesNotMatch` (#954):

  ```
  aws configure set default.s3.preferred_transfer_client classic
  ```
- **Carpeta de trabajo**: una carpeta nueva fuera del repositorio y fuera
  de OneDrive, p. ej. `C:\restauracion`. Todos los comandos se ejecutan en
  ella salvo los que dicen otra cosa; si el indicador muestra `(main)`,
  estás en el repositorio. Cada ventana de Git Bash tiene su propia carpeta
  y sus propias variables (`export`): si abres otra, repite el `cd` y los
  `export`.

### 1. Rehacer el fichero de la clave privada

La clave está en el gestor de contraseñas (`docs/CI.md` §"Copias de
seguridad", paso 1). En la carpeta de trabajo, con la línea
`AGE-SECRET-KEY-1…` copiada del gestor y pegada entre las comillas:

```
cd /c/restauracion
echo 'AGE-SECRET-KEY-1…' > copias-rotamos.txt
age-keygen -y copias-rotamos.txt
```

`age-keygen -y` saca la clave pública a partir de la privada: tiene que ser
**la misma `age1…`** que la variable `COPIAS_CLAVE_PUBLICA` de GitHub
(Settings → Secrets and variables → Actions → Variables). Si da
`unknown identity type`, la línea no empieza exactamente por
`AGE-SECRET-KEY-1`: un espacio o unas comillas de más al pegarla, o una
línea de texto sin `#` delante.

### 2. Descargar las copias

En la web de Backblaze → «Browse Files» → bucket `rotamos-copias` →
carpeta del club:

- de `<club>/base/`, la última copia **anterior al problema** (en un
  ensayo, la última);
- de `<club>/storage/`, la última (se hace los domingos).

Moverlas a la carpeta de trabajo. Si se descargan varias a la vez,
Backblaze las mete en una carpeta `backblaze_download_…` con la misma
estructura (`<club>/base/<fecha>.tar.gz.age`): se puede trabajar dentro de
ella.

### 3. Descifrar

Las carpetas `base` y `storage` tienen que existir antes del `tar`; si no,
falla con `tar: could not chdir to 'base'` y `age` añade
`The pipe has been ended`:

```
mkdir -p base storage
age --decrypt -i copias-rotamos.txt <club>/base/<fecha>.tar.gz.age | tar -xz -C base
age --decrypt -i copias-rotamos.txt <club>/storage/<fecha>.tar.gz.age | tar -xz -C storage
ls base storage
cat base/version.txt base/ref.txt
```

- `base/` tiene `restaurar.sql` (los datos), `version.txt` (la última
  migración aplicada al hacer la copia) y `ref.txt` (el proyecto de
  origen).
- `storage/` tiene una carpeta por bucket (`club`, `escudos`,
  `incidencias`…) y `ref.txt`.

### 4. Preparar la base de destino

**Restauración real: proyecto nuevo.** §1 a §5 de esta guía con un
`<club>` nuevo (p. ej. `collado-restaurado`), sin el §6
(`club:instalar`): los datos vienen de la copia. En el §4, el esquema
tiene que quedar **en la migración de `version.txt`**. Si `main` tiene
migraciones posteriores, montarlo desde el commit que la añadió, en el
repositorio:

```
git log --oneline -- migrations/<nombre de version.txt>.sql
git checkout <commit>
npm run esquema:club -- <club>
git checkout main
```

**Ensayo: guardar antes los datos de `desa`.** `restaurar.sql` vacía todas
las tablas, y los tests necesitan los de `desa` (club piloto, usuarios de
prueba). Comprobar que `desa` está en la misma migración que
`version.txt` (`npm run migrate:club -- desa --dry-run` en el repositorio:
sin pendientes, y `version.txt` es la última de `migrations/`). Después,
en la carpeta de trabajo:

```
head -8 base/restaurar.sql > desa-antes.sql
docker exec supabase_db_voleibol-app pg_dump -U postgres --schema=public --data-only >> desa-antes.sql
ls -lh desa-antes.sql
```

La cabecera de `restaurar.sql` (vaciar las tablas, cargar sin triggers)
sirve igual para reponer `desa` al final. El aviso de `pg_dump` sobre
claves ajenas circulares (`horarios_planificados`) es normal: la cabecera
ya desactiva los triggers. `desa-antes.sql` debe pesar cientos de KB o
más, no unos pocos.

### 5. Apuntar las URLs de Storage al destino

Los escudos, logotipos e imágenes se guardan con la URL completa del
proyecto de origen (`ref.txt`):

```
sed -i 's#https://<ref-origen>.supabase.co/storage/#https://<ref-destino>.supabase.co/storage/#g' base/restaurar.sql
```

En un ensayo, el destino es la base local:

```
sed -i 's#https://<ref-origen>.supabase.co/storage/#http://127.0.0.1:54321/storage/#g' base/restaurar.sql
```

### 6. Cargar los datos

En una sola transacción: si algo falla, no se aplica nada.

- Restauración real:

  ```
  docker cp certificados/supabase-ca.crt supabase_db_voleibol-app:/tmp/supabase-ca.crt
  docker exec -i -e PGSSLMODE=verify-full -e PGSSLROOTCERT=/tmp/supabase-ca.crt supabase_db_voleibol-app psql "<DATABASE_URL del club nuevo>" --single-transaction -v ON_ERROR_STOP=1 -f - < base/restaurar.sql
  ```

  La primera línea, desde la carpeta del proyecto: el `psql` del contenedor
  necesita la CA de Supabase para verificar la conexión (`docs/CI.md`
  §«Conexión TLS a Postgres»).
- Ensayo:

  ```
  docker exec -i supabase_db_voleibol-app psql -U postgres -d postgres --single-transaction -v ON_ERROR_STOP=1 -f - < base/restaurar.sql
  ```

Salen muchas líneas `SET`, `TRUNCATE TABLE`, `COPY <número>` y `setval`.
Si sale un `ERROR:`, no se ha cargado nada: no repetir sin entender antes
el error.

### 7. Subir Storage

Con una clave S3 del destino:

- Restauración real: §10 «Copia de seguridad», punto 2, en el proyecto nuevo. El
  endpoint es `https://<ref-destino>.supabase.co/storage/v1/s3` y la
  región, la del pooler de su `DATABASE_URL` (`aws-1-<region>.pooler…`).
- Ensayo: `npx supabase status` en el repositorio, líneas «S3 Access Key» y
  «S3 Secret Key». El endpoint es `http://127.0.0.1:54321/storage/v1/s3` y
  la región, `local`.

En la carpeta de trabajo, con los valores entre las comillas (no escribir
`<id>` tal cual: Bash lee `<` como «leer del fichero `id`»):

```
export AWS_ACCESS_KEY_ID='…'
export AWS_SECRET_ACCESS_KEY='…'
ENDPOINT=<endpoint>
REGION=<región>
for b in $(ls storage | grep -v ref.txt); do
  aws s3 sync storage/$b s3://$b --endpoint-url $ENDPOINT --region $REGION
done
```

Cada fichero da una línea `upload: …`. Los buckets los crean las
migraciones; si alguno da `NoSuchBucket`, el esquema no está en la
migración de `version.txt`.

### 8. Supresiones posteriores a la copia (solo restauración real)

Si entre la fecha de la copia y la restauración se suprimió a alguna
persona, la copia la trae de vuelta. Repetir esas supresiones (Personas →
«Suprimir datos») antes de abrir el club: constan en la auditoría de
datos personales del proyecto dañado (operación `SUPRIMIR`).

### 9. Comprobar

En el repositorio (`cd /c/Oiane/AppRober/voleibol-app`; `npm` no
funciona en la carpeta de trabajo, no hay `package.json`):
`npm run dev:club -- <club-nuevo>` (en un ensayo, `desa`). Entrar con un
**administrador del club restaurado** y su contraseña real: la copia trae
sus usuarios, y los de prueba de `desa` no funcionan hasta reponerla.
Revisar:

- los datos más recientes (entrenamientos, partidos, incidencias);
- las imágenes: escudo y logotipo del club, escudos de los rivales y
  alguna foto de incidencia. Si salen rotas, revisar los pasos 5 y 7;
- que Operaciones carga sin errores.

Restauración real, después: `migrate:club` hasta `main` si se montó desde
un commit anterior, la copia de seguridad (§10) y, si tiene, la web
pública (§9). Al desplegar, cambiar las variables del club en Vercel
por las del proyecto nuevo.

### 10. Reponer `desa` (solo ensayo)

Parar la app (`Ctrl+C` en su ventana): una conexión a medias deja el
`TRUNCATE` esperando. En la carpeta de trabajo:

```
head -8 desa-antes.sql | cut -c1-120
docker exec -i supabase_db_voleibol-app psql -U postgres -d postgres --single-transaction -v ON_ERROR_STOP=1 -f - < desa-antes.sql
docker exec supabase_db_voleibol-app psql -U postgres -d postgres -c "select nombre from clubes"
docker exec supabase_db_voleibol-app psql -U postgres -d postgres -c "select name from pgmigrations order by run_on desc, id desc limit 1"
```

Las dos últimas líneas de `head` deben ser `SET session_replication_role
= replica;` y `TRUNCATE TABLE public.…`. Al final, `clubes` debe mostrar el
club local (no el restaurado) y `pgmigrations`, la última migración. Si la
carga da un `ERROR:`, `desa` se queda con los datos del club restaurado:
no repetir sin entender antes el error. Comprobar arrancando la app y
entrando con un usuario de prueba.

Los ficheros subidos al Storage local en el paso 7 se quedan, sin filas
que apunten a ellos: no molestan.

### 11. Borrar la carpeta de trabajo

Tiene los datos descifrados y la clave privada. Desde fuera de ella:

```
cd /c
rm -rf /c/restauracion
```

Si da `Device or resource busy`, alguna ventana sigue dentro: hacer `cd /c`
en cada Git Bash (o `cd C:\` en PowerShell), cerrar el Explorador de
archivos si la muestra y repetir. Comprobar con `ls /c/restauracion` que
no queda nada; si sigue bloqueada, reiniciar y borrarla después.

---

## Lista de comprobación final

- [ ] `npm run migrate:club -- <club> --dry-run` no muestra nada pendiente.
- [ ] Login con el administrador y cambio de contraseña hechos.
- [ ] La cabecera muestra el nombre (y el escudo) del club nuevo.
- [ ] `/privacidad` muestra la política del club, con su razón social y CIF.
- [ ] Ninguna referencia a Collado Villalba: cabecera, login, pestaña del
      navegador («<club> · Rotamos»), política y Ajustes.
- [ ] Ajustes › Identidad, «Versión de la aplicación»: la versión es la de
      `main` (la migración ya la comprueba el `--dry-run` del primer punto).
- [ ] Storage del proyecto: existen los buckets `club`, `escudos` e
      `incidencias`.
- [ ] Data API desactivada.
- [ ] «Enforce SSL on incoming connections» activado y la CA del proyecto
      en `certificados/supabase-ca.crt`.
- [ ] Cuentas y seguridad (§15): lista «Para cada club» revisada (Spend
      Management y regla del Firewall de Vercel, claves y contraseñas de
      Supabase).
- [ ] Temporada activa con los organizadores del club marcados y sin
      «Faltan datos».
- [ ] Si tiene web pública: `npm run web-publica:clubes` en verde para
      todos los clubes y `https://rotamos.github.io/<slug>/` con sus datos.
- [ ] `npm run copias:clubes` en verde para todos los clubes y la primera
      copia del club (base y Storage) en el bucket de B2.
- [ ] Si está publicado en Vercel: `https://<club>.rotamos.es/manifest.webmanifest`
      responde 200 sin sesión con el nombre y los iconos del club, y el móvil
      ofrece instalar la aplicación (Android: «Instalar aplicación»; iPhone:
      «Añadir a pantalla de inicio»). Sin escudo en Ajustes › Identidad no
      hay iconos y no se ofrece.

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
| El botón de Google no funciona | Sin credenciales (Google responde «Missing required parameter: client_id»), o redirección no autorizada (`redirect_uri_mismatch`) | Opcional en local; en Producción, §14 (variables en Vercel y redespliegue) |
