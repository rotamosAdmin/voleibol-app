# Estado actual del proyecto

> Generado por auditoría automática del repositorio (código + `docs/schema.sql`).
> No reutiliza documentación anterior. Fuente: inspección directa del código el
> día indicado abajo.

**Fecha de la auditoría:** 2026-08-31
**Versión:** `package.json` → `0.1.0` · último commit: `5def603` (2026-08-31)
**Stack confirmado en código:** Next.js 16.3.3 (App Router) · React 19.2.8 ·
TypeScript · Tailwind CSS v4 (`@tailwindcss/postcss`, `@import "tailwindcss"`,
sin `tailwind.config`) · Supabase (`@supabase/ssr` 0.12.5, `@supabase/supabase-js`
2.112.4) · `nodemailer` 9.0.6 para email.

## Objetivo

Gestión de balones, entrenamientos e incidencias del Club de Voleibol Collado
Villalba: dar trazabilidad a los balones repartidos por cancha, permitir a los
entrenadores registrar balones recibidos/perdidos con fricción mínima, y dar
al administrador (gestor de material) control sobre equipos, pabellones,
horarios, entrenadores, incidencias y estadísticas.

## Funcionalidades operativas

- Autenticación completa: login, cierre de sesión, recuperación y
  restablecimiento de contraseña (`app/login`, `app/recuperar-contrasena`,
  `app/restablecer-contrasena`, `proxy.ts`).
- Generación automática de sesiones diarias a partir de horarios recurrentes,
  con cálculo de balones disponibles y tipo de balón al vuelo
  (`lib/generarSesiones.ts`).
- Registro de balones recibidos/perdidos por sesión, con auditoría de cambios
  (manual/automático) vía trigger `al_cambiar_balones`
  (`app/entrenador/sesion/[id]`).
- Entrenamiento puntual, con detección de conflicto de horario por
  solapamiento real (`app/entrenador/puntual`, RPC `crear_entrenamiento_puntual`
  + `comprobar_conflicto_horario`).
- Borrado de entrenamientos puntuales por el admin, desde la ficha del
  equipo (`app/admin/equipos/[id]`) y desde el cuadrante semanal
  (`app/admin/cuadrante`), vía RPC `borrar_entrenamiento_puntual` — con
  aviso reforzado en el `confirm()` si la sesión ya tiene balones perdidos
  o incidencias registradas (se pierden al borrarla), y resolución
  automática de conflictos huérfanos igual que al cancelar o borrar un
  horario recurrente.
- Fecha y autor de cierre en `incidencias` (`resuelta_en`, `resuelta_por`):
  `/admin/incidencias` y el email de "conflicto resuelto" muestran cuándo
  se abrió y cuándo se resolvió cada incidencia, distinguiendo cierre
  automático (efecto colateral de cancelar/borrar un entrenamiento u
  horario) de cierre manual desde el propio panel (con el nombre del
  admin).
- Cancelación de entrenamiento y nota de hora real distinta a la habitual.
- Segundo entrenador por equipo, con visibilidad propia de sesiones.
- Reasignación de sesiones entre entrenadores, con histórico
  (`historial_reasignaciones`) y ranking en `/admin/reasignaciones`.
- Incidencias con foto (Red/Poste/Material/Otra), subida a Storage
  (bucket `incidencias`) y notificación por email HTML a los admins
  (`app/api/notificar-incidencia`).
- Panel de administración completo: CRUD de equipos, pabellones, canchas,
  horarios recurrentes; invitación de entrenadores por email
  (`app/api/entrenadores`); activar/desactivar cuenta; envío de enlace de
  restablecimiento.
- Clasificación de equipos (tipo de liga, categoría, género) con filtros.
- Cuadrante semanal para admin (editable en origen) y para entrenador
  (solo lectura, vía RPC `cuadrante_entrenamientos_puntuales`), con filtro
  por pabellón/cancha y navegación entre semanas.
- Exportación (`/api/exportar-horarios`) e importación masiva
  (`/api/importar-horarios`) de la plantilla semanal en CSV español.
- Dos tipos de balón (V4000/V5000) con inventario independiente por cancha,
  asignado automáticamente según el tipo de liga del equipo.
- Estadísticas de admin: balones perdidos, cumplimiento de registro,
  reasignaciones, comparativa Federado/ADS (RPC `estadisticas_entrenadores`).
- Identidad visual de marca (paleta del escudo, tipografías Oswald/Inter)
  aplicada en todas las pantallas revisadas.
- Saludo personalizado ("Hola, [nombre]") en la cabecera de `app/entrenador/layout.tsx`,
  visible de forma persistente en todas las pantallas de la sección de
  entrenador (inicio, sesión, cuadrante, puntual, incidencia). La cabecera
  apila marca y navegación en columna por debajo de `sm:` (`flex-col
  sm:flex-row`) para que el nombre del club y el saludo nunca queden ocultos
  ni aplastados por los botones en móvil — ver restricción de responsive
  estricto en vista de entrenador en `docs/PROJECT_HISTORY.md`, sección 7.
- Cada sesión de la lista de inicio (`app/entrenador/page.tsx`,
  `tarjetaSesion()`) muestra, bajo el nombre del equipo, el rol del
  entrenador que la ve — siempre una de tres, con color propio tomado de la
  paleta de marca: **Entrenador principal** (verde oscuro), **Segundo
  entrenador** (dorado) o **Entrenador temporal** (tinta, cuando la sesión no
  corresponde ni al principal ni al segundo oficial del equipo según su
  ficha — típico en puntuales creados para un equipo ajeno, o en horarios
  recurrentes asignados a un tercero) — sin fondo, solo texto de color. Bajo
  el estado de la sesión (píldora con fondo) se muestra el tipo
  (Planificado/Puntual), en gris. El estado "En curso" usa una píldora sólida
  en verde oscuro con texto blanco (a diferencia de "Pendiente", que usa
  fondo verde claro) y parpadea (`animate-pulse`, píldora completa) para que
  se note de un vistazo qué entrenamiento está activo ahora mismo. Todo esto
  es adicional a las etiquetas ya existentes de reasignación ("Reasignado
  a...", "Sustituyes a...", "Lleva:...").
- Terminología "planificado" en vez de "recurrente" en todo el texto visible
  del front (admin y entrenador): encabezados, botones, confirmaciones de
  borrado, badges de tipo de entrenamiento (cuadrantes y lista de sesiones del
  entrenador), nombre del CSV exportado y el email de "conflicto resuelto".
  Cambio puramente de UI — el modelo de datos sigue usando "recurrente"
  (tabla `horarios_recurrentes`, columna `sesiones.horario_recurrente_id`,
  RPC `borrar_horario_recurrente`) — ver nota de divergencia en
  `docs/DATABASE.md` y la deuda técnica correspondiente en `docs/TODO.md`.

## Funcionalidades en desarrollo / parciales

- **Partidos**: modelo de datos completo en `docs/schema.sql` (tabla
  `partidos`, RLS, campo `tipo_balon`), pero **no existe ninguna pantalla**
  para crearlos ni gestionarlos. `FormularioIncidencia.tsx` sabe leer contexto
  de un `partidoId` por query param, pero ningún componente del repo genera
  ese enlace — es código alcanzable solo manualmente.
- **Notificación al gestor de material**: solo por email (Gmail SMTP). No hay
  integración de Telegram en el código.

## Bugs conocidos / riesgos técnicos

- `docs/schema.sql` contiene **3 versiones superpuestas** (overloads) de
  `crear_entrenamiento_puntual`, 2 de `balones_disponibles_cancha` y 2 de
  `comprobar_conflicto_horario`. El código activo usa siempre la versión más
  completa, pero las versiones antiguas siguen existiendo en la base de datos.
- `es_admin()` es la única función `SECURITY DEFINER` del esquema **sin**
  `SET "search_path" TO 'public'` — inconsistente con el resto y una práctica
  de seguridad recomendada en Postgres para funciones `SECURITY DEFINER`.
- El trigger que debería enlazar `gestionar_nuevo_usuario()` a
  `auth.users` (alta automática de `perfiles` al crear un usuario) **no
  aparece en `docs/schema.sql`** — probablemente vive fuera del volcado de
  `public` incluido aquí. No se puede confirmar su existencia solo con este
  archivo.
- Existe un `page.tsx` duplicado en la raíz del repo, idéntico a
  `app/page.tsx`. Fuera de `app/`, Next.js no lo sirve, pero es código muerto
  que puede confundir a quien navegue el repo.
- `app/globals.css` conserva variables de color del scaffold de
  `create-next-app` (`--background`, `--foreground`) sin usar, y un
  comentario residual de copia/pegado (`AÑADE ESTO AL FINAL DE TU...`).
- `app/entrenador/layout.tsx` no comprueba el rol del usuario (solo lo hace
  `proxy.ts` a nivel de autenticación). Un usuario con rol `admin` puede
  navegar directamente a `/entrenador/*` sin ser redirigido — riesgo bajo,
  pero asimétrico respecto a `admin/layout.tsx`, que sí bloquea a los no-admin.
- Ver `docs/DATABASE.md` para el detalle de riesgos en las políticas RLS
  (en particular: UPDATE de `sesiones` sin restricción de columnas, e
  INSERT de `incidencias` sin comprobar que la sesión pertenece a quien
  reporta).

## Próxima prioridad

Según el propio backlog heredado (`docs/PROJECT_HISTORY.md`) y lo confirmado
en código: la interfaz de **partidos** es la pieza de mayor alcance que falta
del MVP original, y el **despliegue en Vercel** no es verificable desde este
repositorio (no hay `vercel.json` ni workflows de CI/CD). Ver
`docs/TODO.md` para el backlog completo con dificultad e impacto.
