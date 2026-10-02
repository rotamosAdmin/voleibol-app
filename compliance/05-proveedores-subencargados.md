# Proveedores y subencargados

> Estado a 2026-10-02. Lo cierra y actualiza la techdebt #586, que es la
> que acepta los DPA y cambia el proveedor de email. Orientativo.

Cuando se incorpora o se sustituye un subencargado, hay que:

- avisar a cada club con 15 días de antelación (cláusula 4.2 del
  [contrato de encargo](04-plantilla-contrato-encargo.md));
- actualizar esta tabla y el Anexo II del contrato.

## Resumen

| Proveedor | Papel | Finalidad | Datos | Región de los datos | DPA | Transferencia internacional | Estado |
|-----------|-------|-----------|-------|---------------------|-----|-----------------------------|--------|
| **Supabase Inc.** | Subencargado | Base de datos PostgreSQL y almacenamiento de archivos (bucket `incidencias`) | Todos los de la app | UE, `eu-west-1` (Irlanda) | DPA de Supabase (Organization settings → Legal documents) | Posible acceso de soporte desde EE. UU.: Marco de Privacidad de Datos UE-EE. UU. (DPF) y/o cláusulas contractuales tipo del DPA | Región correcta. **DPA pendiente de aceptar (#586)** |
| **Vercel Inc.** | Subencargado | Alojamiento y ejecución de la app; registros técnicos (IP, user agent, rutas) | Los que pasan por cada petición; registros técnicos | `{{region_vercel}}`: hay que fijar la región de las funciones en la UE (#586, #571) | DPA de Vercel (en sus condiciones de servicio) | EE. UU.: DPF y/o cláusulas contractuales tipo | **App aún sin desplegar; DPA y región pendientes (#586)** |
| **Proveedor de email** | Subencargado | Envío de invitaciones, recuperación de contraseña y avisos de incidencias (`lib/email/transportador.ts`) | Email, nombre y contenido del mensaje | `{{region_email}}`: preferiblemente UE | Debe tener DPA | Según el proveedor | **Hoy es un Gmail personal (`smtp.gmail.com`) sin DPA: no apto para datos reales. Sustituir en #586** |
| **Google LLC / Google Ireland Ltd.** | **Responsable independiente** | Inicio de sesión con Google (OAuth, ámbitos `openid email profile`) | Email e identificador de Google (`usuarios.google_id`) | La de Google | No aplica: no trata por cuenta del club | La de Google | Opcional para el usuario. Se informa en la política de privacidad |
| **Google (Maps)** | Tercero; responsable independiente de lo que recoja | Mapa embebido y enlace "Cómo llegar" a los pabellones (`lib/mapas/enlaceComoLlegar.ts`) | La app solo le pasa la dirección del pabellón, no datos personales. Al cargar el iframe, Google recibe la IP y el navegador de quien lo ve | La de Google | No aplica | La de Google | Se informa en la política. Ver el riesgo R6 en [06](06-analisis-riesgos-eipd.md) |

## Fuera de la lista (no tratan datos personales de la app)

- **GitHub**: aloja el código y la integración continua. Los tests de CI
  usan una base de datos efímera con datos ficticios. Los workflows de cron
  (`.github/workflows/*.yml`) solo llaman a la app con un secreto y no
  reciben datos personales.
- **Proveedor de competiciones (federación)**: la app solo **lee** los
  calendarios, resultados y clasificaciones de equipos
  (`lib/competiciones/`). No se le envían datos personales.
- **Google Fonts**: `next/font/google` descarga las fuentes al compilar y
  las sirve desde la propia app, así que el navegador del usuario no llama
  a Google.

## Pendiente

- [ ] Aceptar el DPA de Supabase y guardar la copia fuera del repo (#586).
- [ ] Aceptar el DPA de Vercel y fijar la región de las funciones en la UE (#586, #571).
- [ ] Sustituir Gmail por un proveedor con DPA, gratuito y preferiblemente de la UE (#586).
- [ ] Actualizar esta tabla, el Anexo II del contrato y el §5 de la política de privacidad con el resultado.
