# Proveedores y subencargados

> Estado a 2026-10-02, tras la techdebt #586 (email por Brevo, región de
> Vercel fijada en la UE). Orientativo.

Cuando se incorpora o se sustituye un subencargado, hay que:

- avisar a cada club con 15 días de antelación (cláusula 4.2 del
  [contrato de encargo](04-plantilla-contrato-encargo.md));
- actualizar esta tabla y el Anexo II del contrato.

## Resumen

| Proveedor | Papel | Finalidad | Datos | Región de los datos | DPA | Transferencia internacional | Estado |
|-----------|-------|-----------|-------|---------------------|-----|-----------------------------|--------|
| **Supabase Inc.** | Subencargado | Base de datos PostgreSQL y almacenamiento de archivos (bucket privado `incidencias`) | Todos los de la app | UE, `eu-west-1` (Irlanda) | DPA de Supabase (Organization settings → Legal documents) | Posible acceso de soporte desde EE. UU.: Marco de Privacidad de Datos UE-EE. UU. (DPF) y/o cláusulas contractuales tipo del DPA | Región correcta. **DPA: aceptación manual pendiente** (ver Pendiente) |
| **Vercel Inc.** | Subencargado | Alojamiento y ejecución de la app; registros técnicos (IP, user agent, rutas) | Los que pasan por cada petición; registros técnicos | Funciones en la UE, `dub1` (Dublín), fijada en `vercel.json` (#586), junto a la base de datos. La red perimetral (CDN) es global y los registros técnicos quedan donde los guarde Vercel | DPA de Vercel (en sus condiciones de servicio) | EE. UU.: DPF y/o cláusulas contractuales tipo | Región fijada. **App aún sin desplegar (#571); DPA: aceptación manual pendiente** |
| **Brevo (Sendinblue SAS, Francia)** | Subencargado | Envío de invitaciones, recuperación de contraseña, confirmación de cambio de email y avisos de incidencias por SMTP (`smtp-relay.brevo.com`, `lib/email/transportador.ts`, variables `SMTP_*`) | Email, nombre y contenido del mensaje | UE | DPA de Brevo (incluido en sus condiciones de servicio) | No, en principio: empresa y servidores en la UE | Sustituye al Gmail personal sin DPA (#586). **Cuenta y remitente verificado: pendiente de crear** (ver Pendiente) |
| **Google LLC / Google Ireland Ltd.** | **Responsable independiente** | Inicio de sesión con Google (OAuth, ámbitos `openid email profile`) | Email e identificador de Google (`usuarios.google_id`) | La de Google | No aplica: no trata por cuenta del club | La de Google | Opcional para el usuario. Se informa en la política de privacidad |
| **Google (Maps)** | Tercero; responsable independiente de lo que recoja | Mapa embebido y enlace "Cómo llegar" a los pabellones (`lib/mapas/enlaceComoLlegar.ts`) | La app solo le pasa la dirección del pabellón, no datos personales. Al cargar el iframe, Google recibe la IP y el navegador de quien lo ve | La de Google | No aplica | La de Google | Se informa en la política. Ver el riesgo R6 en [06](06-analisis-riesgos-eipd.md) |

## Fuera de la lista (no tratan datos personales de la app)

- **GitHub**: aloja el código y la integración continua. Los tests de CI
  usan una base de datos efímera con datos ficticios. Los workflows de cron
  (`.github/workflows/*.yml`) solo llaman a la app con un secreto y no
  reciben datos personales. La **web pública de partidos** (feature #728,
  GitHub Pages, `rotamos.github.io`) tampoco: el workflow
  `publicar-web-publica.yml` lee solo las vistas `web_publica_*` (equipos,
  rivales, fechas, pabellones, resultados y clasificaciones, ya públicos en
  la federación), sin nombres de personas, y la web no tiene cuentas,
  formularios ni cookies. La elección de equipos se guarda solo en el
  navegador de quien la visita (`localStorage`) y no se envía a ningún
  sitio. GitHub, como cualquier alojamiento web, registra técnicamente las
  visitas (IP) por su cuenta; el club no recibe esos registros.
- **Proveedor de competiciones (federación)**: la app solo **lee** los
  calendarios, resultados y clasificaciones de equipos
  (`lib/competiciones/`). No se le envían datos personales.
- **Google Fonts**: `next/font/google` descarga las fuentes al compilar y
  las sirve desde la propia app, así que el navegador del usuario no llama
  a Google.

## Pendiente

Pasos manuales de la encargada (no se pueden hacer desde el código):

- [ ] Aceptar el DPA de Supabase (Organization settings → Legal documents)
  y guardar la copia fuera del repo (`compliance/firmados/`).
- [ ] Aceptar el DPA de Vercel al crear el proyecto (#571) y guardar la
  copia. La región `dub1` ya está en `vercel.json`.
- [ ] Crear la cuenta de Brevo, verificar el remitente (`SMTP_FROM`) y
  guardar su DPA. Configurar `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASSWORD` y `SMTP_FROM` en `.env.local` y en Vercel.
- [ ] Probar los tres tipos de email (invitación, recuperación e
  incidencia) con Brevo.

Hecho en #586: proveedor de email elegido, región de Vercel fijada, y esta
tabla, el Anexo II del contrato y el §5 de la política actualizados.
