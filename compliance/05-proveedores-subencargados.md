# Proveedores y subencargados

> Estado a 2026-10-21, tras la techdebt #903 (copias de seguridad en
> Backblaze, cifradas en un runner de GitHub). Orientativo.

Cuando se incorpora o se sustituye un subencargado, hay que:

- avisar a cada club con 15 días de antelación (cláusula 4.2 del
  [contrato de encargo](04-plantilla-contrato-encargo.md));
- actualizar esta tabla y el Anexo II del contrato.

## Resumen

| Proveedor | Papel | Finalidad | Datos | Región de los datos | DPA | Transferencia internacional | Estado |
|-----------|-------|-----------|-------|---------------------|-----|-----------------------------|--------|
| **Supabase Inc.** | Subencargado | Base de datos PostgreSQL y almacenamiento de archivos (bucket privado `incidencias`) | Todos los de la app | UE: `eu-west-1` (Irlanda) en Collado y `eu-central-1` (Fráncfort) en Dragons | DPA de Supabase (Organization settings → Legal documents) | Posible acceso de soporte desde EE. UU.: Marco de Privacidad de Datos UE-EE. UU. (DPF) y/o cláusulas contractuales tipo del DPA | Región correcta. **DPA: aceptación manual pendiente** (ver Pendiente) |
| **Vercel Inc.** | Subencargado | Alojamiento y ejecución de la app; registros técnicos (IP, user agent, rutas) | Los que pasan por cada petición; registros técnicos | Funciones en la UE, `dub1` (Dublín), fijada en `vercel.json` (#586), para todos los clubes; las bases están en `eu-west-1` (Collado) y `eu-central-1` (Dragons), también en la UE. La red perimetral (CDN) es global y los registros técnicos quedan donde los guarde Vercel | DPA de Vercel: solo en los planes **Pro y Enterprise**, no en Hobby; incluye cláusulas contractuales tipo (SCC) | EE. UU.: SCC del DPA (y DPF) | Plan **Pro** contratado (#571), un proyecto por club, desplegados. Condición del DPA: no admite datos de categorías especiales (p. ej. salud) y Rotamos no guarda ninguno. **Guardar la copia del DPA** (ver Pendiente) |
| **Backblaze, Inc.** | Subencargado | Almacenamiento de las copias de seguridad (bucket privado de B2, #903) | Copia de la base de datos y de los archivos de Storage de cada club, **cifrada con `age` antes de subirla**: Backblaze no tiene la clave | UE, región `eu-central` (Ámsterdam), fijada al crear la cuenta | DPA de Backblaze (Account → Data Processing Addendum) | Posible acceso de soporte desde EE. UU., solo a ficheros cifrados: DPF y/o cláusulas contractuales tipo | Cuenta y bucket con retención de 30 días: creados. **DPA: pendiente** (ver Pendiente) |
| **GitHub, Inc.** | Subencargado (solo la copia de seguridad) | El workflow de copia (`copia-seguridad.yml`) lee la base y Storage de cada club y los cifra en un runner de GitHub Actions; sin cifrar solo existen en el runner, que se destruye al acabar | Todos los de la app, de forma transitoria (minutos) | Runners de GitHub (EE. UU. u otras regiones de Azure) | DPA de GitHub (incluido en sus condiciones para clientes) | EE. UU.: DPF y/o cláusulas contractuales tipo | **DPA: revisar y guardar copia** (ver Pendiente) |
| **Brevo (Sendinblue SAS, Francia)** | Subencargado | Envío de invitaciones, recuperación de contraseña, confirmación de cambio de email y avisos de incidencias por SMTP (`smtp-relay.brevo.com`, `lib/email/transportador.ts`, variables `SMTP_*`) | Email, nombre y contenido del mensaje | UE | DPA de Brevo (incluido en sus condiciones de servicio) | No, en principio: empresa y servidores en la UE | Sustituye al Gmail personal sin DPA (#586). **Cuenta y remitente verificado: pendiente de crear** (ver Pendiente) |
| **Google LLC / Google Ireland Ltd.** | **Responsable independiente** | Inicio de sesión con Google (OAuth, ámbitos `openid email profile`) | Email e identificador de Google (`usuarios.google_id`) | La de Google | No aplica: no trata por cuenta del club | La de Google | Opcional para el usuario. Se informa en la política de privacidad |
| **Google (Maps)** | Tercero; responsable independiente de lo que recoja | Mapa embebido y enlace "Cómo llegar" a los pabellones (`lib/mapas/enlaceComoLlegar.ts`) | La app solo le pasa la dirección del pabellón, no datos personales. Al cargar el iframe, Google recibe la IP y el navegador de quien lo ve | La de Google | No aplica | La de Google | Se informa en la política. Ver el riesgo R6 en [06](06-analisis-riesgos-eipd.md) |

## Fuera de la lista (no tratan datos personales de la app)

- **GitHub**, salvo la copia de seguridad (arriba): aloja el código y la
  integración continua. Los tests de CI usan una base de datos efímera con
  datos ficticios. Los workflows de cron (`actualizar-competiciones.yml`,
  `purgar-datos-vencidos.yml`) solo llaman a la app con un secreto y no reciben datos personales. La **web pública de partidos** (feature #728,
  GitHub Pages, `rotamos.github.io`) tampoco: el workflow
  `publicar-web-publica.yml` lee solo las vistas `web_publica_*` (equipos,
  rivales, fechas, pabellones, resultados y clasificaciones, ya públicos en
  la federación), sin nombres de personas, y la web no tiene cuentas,
  formularios ni cookies. Cuenta visitas (feature #774) sin datos personales: al
  abrirse, cada página avisa a la app del club (Vercel) solo con su nombre, y la
  app suma un recuento agregado por día, sin guardar IP, user agent ni
  identificadores; Vercel registra técnicamente esa petición, como cualquier
  otra. La elección de equipos se guarda solo en el
  navegador de quien la visita (`localStorage`) y no se envía a ningún
  sitio. GitHub, como cualquier alojamiento web, registra técnicamente las
  visitas (IP) por su cuenta; el club no recibe esos registros.
- **Proveedor de competiciones (federación u otro organizador)**: la app
  solo **lee** los calendarios, resultados y clasificaciones de equipos
  (`lib/competiciones/`). No se le envían datos personales. De ADS Sierra
  (Clupik) la app no pide nada: el admin guarda sus páginas públicas desde
  el navegador y las sube al Storage del club.
- **Marcador en directo** (`marcador.rotamos.es`, feature #1109), solo en los
  clubes que lo activan: al pulsar «Anotar», el servidor le envía el nombre de
  los dos equipos, el color del club, la dirección pública del escudo de cada
  equipo que lo tenga (el marcador descarga la imagen) y el número de sets, y
  después le pregunta
  cómo va el partido y guarda su resultado y sus puntos. No se le envía ningún dato de personas, tampoco quién
  anota. Los enlaces se abren en el navegador de la persona, así que el
  marcador recibe su IP como cualquier web.
- **Have I Been Pwned** (servicio de contraseñas filtradas, techdebt
  #1042): al fijar una contraseña elegida por la persona, el servidor
  consulta `api.pwnedpasswords.com` con *k-anonymity*. Solo envía los 5
  primeros caracteres del SHA-1 de la contraseña, que comparten cientos de
  contraseñas distintas, sin la contraseña, sin la cuenta ni ningún dato de
  la persona; la comparación se hace en la app. La petición sale del
  servidor (Vercel), no del navegador. Si el servicio no responde, la
  contraseña se acepta.
- **Google Fonts**: `next/font/google` descarga las fuentes al compilar y
  las sirve desde la propia app, así que el navegador del usuario no llama
  a Google.

## Pendiente

Pasos manuales de la encargada (no se pueden hacer desde el código):

- [ ] Aceptar el DPA de Supabase (Organization settings → Legal documents)
  y guardar la copia fuera del repo (`compliance/firmados/`).
- [ ] Guardar la copia del DPA de Vercel (plan Pro contratado en #571;
  el DPA solo cubre Pro y Enterprise). La región `dub1` ya está en
  `vercel.json`. Correo a `privacy@vercel.com` ya dado de alta para los
  avisos de subencargados.
- [ ] Crear la cuenta de Brevo, verificar el remitente (`SMTP_FROM`),
  autenticar su dominio (SPF, DKIM y DMARC, `docs/INSTALACION_CLUB.md`
  §16) y guardar su DPA. Configurar `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASSWORD` y `SMTP_FROM` en `.env.local` y en Vercel.
- [ ] Probar los tres tipos de email (invitación, recuperación e
  incidencia) con Brevo.
- [x] Crear la cuenta de Backblaze en la región EU Central, el bucket con
  su regla de 30 días y la clave de solo escritura (`docs/CI.md`
  §"Copias de seguridad").
- [ ] Aceptar el DPA de Backblaze y guardar la copia.
- [ ] Revisar el DPA de GitHub (cubre los runners de la copia de
  seguridad) y guardar la copia.
- [ ] Avisar a cada club con contrato firmado de los dos subencargados
  nuevos (cláusula 4.2). La política de privacidad ya los nombra desde la
  versión 4 (#903).

Hecho en #586: proveedor de email elegido, región de Vercel fijada, y esta
tabla, el Anexo II del contrato y el §5 de la política actualizados.
