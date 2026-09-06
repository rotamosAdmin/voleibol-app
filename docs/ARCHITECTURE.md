# Arquitectura del proyecto

> Reconstruida por inspección directa del código. Fuente de verdad: el propio
> repositorio. No se documenta nada que no exista en el código.

## Árbol comentado

```
voleibol-app/
├── proxy.ts                   # Guarda de sesión + rutas públicas (convención "proxy", antes "middleware")
├── lib/
│   ├── supabaseClient.ts      # Cliente Supabase para Client Components ('use client')
│   ├── supabaseServer.ts      # Cliente Supabase para Server Components (cookies de servidor)
│   ├── supabaseAdmin.ts       # Cliente con service role key — SOLO rutas API (se salta RLS)
│   ├── generarSesiones.ts     # asegurarSesionesDeHoy(): genera sesiones del día desde horarios recurrentes, copiando duracion_minutos del horario a la sesión (bug corregido: antes se dejaba NULL, y coalesce(duracion_minutos, 90) en las comprobaciones de conflicto trataba cualquier planificado como si durara 90 min, dando falsos positivos de solape con el siguiente horario de la misma cancha) (si la ocurrencia de hoy tenía un override en horarios_ocurrencias_canceladas, nace ya cancelada); si el trigger de conflicto marca alguna, dispara notificarIncidencia() directamente (server-side, sin fetch); filtra las canceladas cuyo hueco ya ha sido ocupado (sesion_sigue_en_conflicto)
│   ├── notificarIncidencia.ts # Envío de emails (nodemailer + Gmail SMTP): notificarIncidencia() (nueva incidencia), notificarConflictoResuelto() (conflicto ya resuelto), notificarHuecoLiberado() (aviso a los demás entrenadores al cancelar un entrenamiento), notificarHuecoOcupado() (aviso simétrico al deshacer una cancelación) y notificarCambioEntrenadorSesion() (aviso al entrenador que pierde la sesión de hoy cuando el admin cambia el entrenador habitual y decide que afecte también a hoy, issue #79)
│   ├── zonaHoraria.ts         # Fecha/hora del club en Europe/Madrid, independiente del huso del servidor
│   ├── clasificacionEquipos.ts# Catálogos (tipo de liga, categoría, género) y tipoBalonDeEquipo()
│   ├── motivosCancelacion.ts  # Catálogo de motivos de cancelación de un entrenamiento (lista fija de 6)
│   ├── motivosDeshacerCancelacion.ts # Catálogo de motivos al deshacer una cancelación (lista fija de 2: ya no aplica el motivo / se canceló por error)
│   ├── diasSemana.ts          # Catálogo de días de la semana (orden de visualización lunes→domingo)
│   ├── ordenarCanchas.ts      # ordenarCanchas()/ordenarPabellonesConCanchas(): orden natural numérico por nombre de cancha (localeCompare 'es' con numeric:true — "Pista 2" antes que "Pista 10", nunca comparación de texto carácter a carácter), aplicado tras cada consulta de pabellones+canchas en vez de en el esquema (la tabla `canchas` no tiene columna de orden ni ninguna función la ordena — issue #86, "Pista 2" aparecía antes que "Pista 1" en los selectores por venir en orden de creación en base de datos)
│   ├── rolEntrenador.ts       # rolEntrenadorEquipo(): calcula el rol de un entrenador respecto a un equipo (Entrenador principal / Segundo entrenador / Entrenador temporal / Sin asignar) — usado por ambos cuadrantes (admin y entrenador) para mostrar quién lleva de verdad cada entrada, en vez de siempre el principal del equipo (issue #71)
│   ├── sincronizarEntrenadorHorario.ts # useDecisionCambioEntrenador(): hook de estado — ANTES de guardar un cambio de entrenador_habitual_id, pedirDecision() comprueba (RPC comprobar_reasignacion_sesion_planificada_hoy) si la sesión de HOY ya materializada y sin arrancar (pendiente/en_curso) está reasignada a un tercero distinto del candidato; si lo está, expone `conflicto` para que el componente muestre ModalConflictoEntrenadorHabitual (tres opciones: cambiar también hoy / solo futuros entrenamientos / cancelar toda la operación sin guardar nada) y decidir() resuelve la promesa pendiente con la elección del admin, en vez de guardar primero y preguntar después (bug #71, ampliada en la feature #79, con un modal propio tras probar que dos confirm() encadenados eran demasiado trabajo). sincronizarEntrenadorSesionDeHoy(): tras guardar, aplica la decisión (RPC sincronizar_entrenador_sesion_planificada_hoy) y, si de verdad sustituye a un entrenador ya reasignado, dispara el email de aviso al saliente (notificarCambioEntrenadorSesion)
│   ├── erroresSupabase.ts     # Traduce el error 23503 (FK) a un mensaje legible
│   ├── auth/accesoBloqueado.ts # Lógica de bloqueo de perfiles inactivos (issue #8), extraída de las antiguas rutas /api/auth/* al migrarlas a Server Actions (techdebt #118): comprobarBloqueoTrasLogin() y perfilEstaBloqueado() reciben un SupabaseClient ya autenticado (sesión propia); comprobarAccesoBloqueadoPorEmail() usa la service role key (sin sesión todavía). Las tres leen/escriben `historial_intentos_acceso_bloqueado` (ver docs/DATABASE.md)
│   └── actions/auth.ts        # Primeros Server Actions ('use server') del repo (techdebt #118): cerrarSesion(), iniciarSesion(), solicitarRecuperacion(), restablecerContrasena() — usan crearClienteSupabaseServidor() y las funciones de lib/auth/accesoBloqueado.ts; sustituyen las llamadas directas al SDK de Supabase que antes hacían login/recuperar-contrasena/restablecer-contrasena/BotonCerrarSesion(Admin)
├── app/
│   ├── layout.tsx             # Layout raíz: fuentes Oswald/Inter, <html lang="es">
│   ├── page.tsx                # "/" — redirige según rol: admin → /admin, resto → /entrenador
│   ├── login/page.tsx           # Llama al Server Action iniciarSesion() (lib/actions/auth.ts, techdebt #118); un perfil desactivado recibe el mismo error que unas credenciales incorrectas (issue #8)
│   ├── recuperar-contrasena/page.tsx # Llama al Server Action solicitarRecuperacion() (lib/actions/auth.ts); si el email pertenece a un perfil inactivo, no se envía el correo pero el mensaje de éxito en pantalla no cambia (issue #8)
│   ├── restablecer-contrasena/page.tsx # Llama al Server Action restablecerContrasena() (lib/actions/auth.ts); un perfil desactivado (sesión temporal del enlace) no puede fijar contraseña nueva (issue #8)
│   ├── admin/                  # Sección de administración (protegida: rol === 'admin')
│   │   ├── layout.tsx          # Comprueba rol; cabecera + navegación lateral
│   │   ├── page.tsx             # Resumen (contadores)
│   │   ├── equipos/             # CRUD equipos + ficha de equipo (horarios, entrenadores, borrado de puntuales)
│   │   ├── pabellones/          # CRUD pabellones y canchas (balones V4000/V5000)
│   │   ├── horarios/            # CRUD horarios recurrentes (vista plana, alternativa a la ficha de equipo)
│   │   ├── entrenadores/        # Invitar, activar/desactivar, restablecer contraseña
│   │   ├── cuadrante/           # Cuadrante semanal editable en origen + importar/exportar CSV + borrado de puntuales; muestra las ocurrencias canceladas con etiqueta "Cancelado" (no las oculta, a diferencia del cuadrante del entrenador). Cada entrada muestra el entrenador real (sesión materializada) o habitual (horario sin sesión aún) con su rol correcto, mismo mecanismo que el cuadrante de entrenador (lib/rolEntrenador.ts + nombres_perfiles(), issue #71)
│   │   ├── reasignaciones/      # Historial y ranking de reasignaciones
│   │   ├── estadisticas/        # Balones perdidos, cumplimiento, comparativa por liga
│   │   └── incidencias/         # Listado, filtros, resolución, visor de fotos
│   ├── entrenador/              # Sección de entrenador (protegida: rol !== 'admin')
│   │   ├── layout.tsx           # Comprueba rol (redirige a /admin si es admin); cabecera con saludo persistente ("Hola, [nombre]") + accesos a cuadrante/puntual/incidencia
│   │   ├── page.tsx              # Sesiones de hoy (propias y, opcionalmente, como segundo entrenador), con indicador de tipo (Planificado/Puntual) y rol (Principal/Segundo/Temporal, con color propio) por sesión; cada tarjeta no cancelada/finalizada tiene su propio botón "Cancelar" (sin necesidad de entrar en la sesión); las canceladas de hoy se siguen mostrando (con motivo y botón Deshacer) mientras el hueco no lo haya ocupado otro entrenamiento
│   │   ├── BotonDeshacerCancelacion.tsx # Cliente: deshace la cancelación de una sesión ya materializada (RPC deshacer_cancelacion_entrenamiento, con motivo obligatorio), usado desde page.tsx; PantallaSesion.tsx tiene su propio flujo equivalente inline. Ambos disparan notificarHuecoOcupado() tras deshacer.
│   │   ├── sesion/[id]/          # Pantalla de sesión: contadores de balones, reasignar, cancelar (con motivo obligatorio, permiso ampliado a principal/secundario del equipo), deshacer cancelación, finalizar
│   │   ├── puntual/              # Crear entrenamiento puntual
│   │   ├── incidencia/nueva/     # Reportar incidencia (de sesión, de partido, o general)
│   │   └── cuadrante/            # Cuadrante semanal de solo lectura, con botón "Cancelar" por sesión (entrenador principal/secundario del equipo, o quien de verdad la lleve aunque sea un tercero — "Entrenador temporal", issue #80: puedeActuar compara usuarioId también contra el entrenadorId ya calculado para el rol de la entrada, no solo contra el principal/secundario), incluidas ocurrencias futuras de un horario planificado aún sin sesión generada (RPC cancelar_ocurrencia_horario, vía horarios_ocurrencias_canceladas — no crea ninguna sesión; esa RPC y deshacer_cancelacion_ocurrencia aceptan también horarios_recurrentes.entrenador_habitual_id = auth.uid(), issue #80). Las ocurrencias ya canceladas NO se ocultan (a diferencia del diseño original de issue #4): se muestran con etiqueta "Cancelado" + motivo, y con botón "Deshacer" mientras el hueco siga libre ("Hueco ocupado" si no). Cada entrada muestra el entrenador que de verdad la lleva (entrenador_real_id de la sesión materializada, o entrenador_habitual_id del horario si aún no hay sesión — nunca solo el principal del equipo) con su rol correcto (lib/rolEntrenador.ts); los nombres se resuelven de una vez con la RPC nombres_perfiles() (issue #71 — antes un join embebido a perfiles devolvía "Sin asignar" para cualquier entrenador que no fuera el propio principal, por el RLS de perfiles)
│   │       ├── BotonCancelarCuadrante.tsx # Cliente: selector de motivo + llamada a cancelar_entrenamiento o cancelar_ocurrencia_horario según si la ocurrencia ya tiene sesión generada; tras cancelar, dispara los emails de "conflicto resuelto" (si aplica) y "hueco liberado" — se reutiliza también desde app/entrenador/page.tsx (import fuera de su carpeta) para el botón de la lista de hoy
│   │       └── BotonDeshacerCuadrante.tsx # Cliente: selector de motivo (2 valores) + llamada a deshacer_cancelacion_entrenamiento o deshacer_cancelacion_ocurrencia; tras deshacer, dispara el email de "hueco ocupado"
│   ├── api/                     # Route Handlers (lógica que necesita more permisos que el RLS del cliente)
│   │   ├── entrenadores/route.ts        # POST — invita un entrenador (admin only, usa service role)
│   │   ├── exportar-horarios/route.ts   # GET — exporta la plantilla semanal a CSV (admin only)
│   │   └── importar-horarios/route.ts   # POST — importa horarios recurrentes desde CSV (admin only)
│   ├── globals.css              # Paleta de marca (variables CSS) + restos del scaffold de create-next-app
│   ├── favicon.ico / icon.png
├── public/
│   └── escudo.png                # Escudo real del club (el resto son SVG de ejemplo de create-next-app)
├── tests/
│   ├── rpc/, api/, lib/, seed.test.ts # Proyecto "integracion" (Supabase local real) — ver sección "Tests"
│   ├── components/                # Proyecto "componentes" (jsdom + Supabase mockeado, techdebt #68)
│   └── setup/                     # globalSetup/mockNextHeaders (solo "integracion") y seedUsuarios/clienteComo
├── docs/
│   ├── schema.sql                 # Volcado del esquema de Supabase — fuente de verdad de la base de datos
│   ├── ARCHITECTURE.md            # Este documento
│   ├── DATABASE.md                # Esquema de base de datos, RLS, triggers y funciones
│   ├── CURRENT_STATE.md           # Estado actual del desarrollo
│   ├── TODO.md                    # Backlog pendiente
│   ├── PROJECT_HISTORY.md         # Contexto funcional e histórico (no técnico)
│   ├── historico/                 # Versiones completas anteriores de docs reestructurados (ignorado por git, techdebt #129)
│   └── HANDOFF_PROMPT.md          # Prompt de esta auditoría (excluido de la documentación del proyecto, ver CLAUDE.md)
├── .github/
│   └── workflows/
│       └── tests.yml               # CI: en cada push/PR a main, levanta Supabase local y corre `npm run test` (issue #66)
└── supabase/.temp/                # Metadatos locales de la CLI de Supabase (no versionar cambios de negocio aquí)
```

## Tecnologías y dependencias (de `package.json`)

| Paquete | Versión | Uso |
|---|---|---|
| `next` | 16.3.3 | Framework (App Router) |
| `react` / `react-dom` | 19.2.8 | UI |
| `@supabase/ssr` | ^0.12.5 | Cliente Supabase con cookies (servidor y navegador) |
| `@supabase/supabase-js` | ^2.112.4 | Cliente Supabase base (usado también con service role) |
| `nodemailer` | ^9.0.6 | Envío de email (invitaciones vía Supabase Auth; incidencias vía SMTP propio) |
| `tailwindcss` + `@tailwindcss/postcss` | ^4 | Estilos (Tailwind v4 confirmado — sin `tailwind.config`) |
| `typescript`, `eslint`, `eslint-config-next` | — | Desarrollo |
| `vitest` | ^5.0.0 | Test runner (dos proyectos, ver sección "Tests") |
| `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` | ^16 / ^14 / ^7 / — | Tests funcionales de componentes (techdebt #68) |

No hay `sharp` instalado — por eso el proyecto usa `<img>` nativo en vez de
`next/image` en todas las imágenes (escudo, fotos de incidencias).

## Tests

`vitest.config.mts` declara dos **proyectos** (`test.projects`, forma nativa
de Vitest 5 — un config raíz que declara `projects` se convierte en un
contenedor: no ejecuta tests por sí mismo, cada entrada es autónoma con su
propio `plugins`/`environment`), en vez de una única configuración, porque
tienen necesidades de entorno incompatibles entre sí:

- **`integracion`** (`environment: 'node'`, `tests/**/*.test.ts`): los tests
  ya existentes antes de la techdebt #68 — `tests/rpc/*` (funciones
  `SECURITY DEFINER`), `tests/api/*` (Route Handlers) y `tests/seed.test.ts`
  — hablan por red con un Supabase **local real** (Docker), nunca mockeado;
  verifican RLS, triggers y lógica SQL tal cual corre en Producción.
  `tests/setup/globalSetup.ts`/`mockNextHeaders.ts` siguen aplicando solo a
  este proyecto. `tests/lib/` (techdebt #118) sigue el mismo principio para
  las funciones puras de `lib/auth/accesoBloqueado.ts`: como reciben el
  `SupabaseClient` ya autenticado como parámetro en vez de leerlo de
  `cookies()`, se prueban directamente contra Supabase local sin necesitar
  el mock de `next/headers` que sí hace falta para invocar un Route Handler
  fuera del pipeline real de Next.js.
- **`componentes`** (`environment: 'jsdom'`, `tests/components/**/*.test.tsx`,
  techdebt #68): tests funcionales de Client Components con React Testing
  Library. Los Client Components que aún llaman al SDK de Supabase
  directamente (ver "Server Actions" más abajo, sección de rutas API) usan
  el cliente **mockeado** de siempre
  (`tests/components/mocks/crearSupabaseMock.ts`, cola de respuestas por
  orden de llamada a `.from()`/`.rpc()`; expone también
  `auth.getUser`/`resetPasswordForEmail` — los únicos métodos de auth que
  quedan en uso tras la techdebt #118, ver comentario en el propio fichero
  —, y el builder de `.from()` expone `.maybeSingle()` — mismo
  comportamiento que `.single()`, consume la siguiente respuesta encolada,
  añadido en la issue #123); el objetivo es la lógica de estado/UI del
  componente (qué payload arma, qué RPC llama, cómo reacciona a un error o a
  una decisión del usuario), no la base de datos, que ya cubre el proyecto
  `integracion`. Los Client Components ya migrados a Server Actions
  (techdebt #118 — módulo auth: `PaginaLogin`, `PaginaRecuperarContrasena`,
  `PaginaRestablecerContrasena`, `BotonCerrarSesion`,
  `BotonCerrarSesionAdmin`; módulo pabellones: `FormularioPabellon`,
  `FilaPabellon`, `FilaCancha`, `FormularioCancha`; módulo equipos:
  `FilaEquipo`, `FormularioEquipo`, `EditarEntrenadoresEquipo`,
  `FilaEntrenamientoPuntual`, `FilaHorarioEquipo`, `FormularioHorarioEquipo`;
  módulo horarios: `FilaHorario`, `FormularioHorario`; módulo entrenadores:
  `FilaEntrenador`; módulo incidencias: `FilaIncidencia`,
  `FormularioIncidencia` (parcial — solo la carga de contexto y el envío,
  no la subida de foto); módulo cuadrante: `BotonBorrarPuntual`,
  `BotonCancelarCuadrante`, `BotonDeshacerCuadrante`,
  `BotonDeshacerCancelacion`; módulo sesión: `PantallaSesion`; módulo
  puntual: `PaginaEntrenamientoPuntual` — con esto, los 26 de los 26 Client
  Components identificados en el alcance de la #118 están migrados) no usan
  ese mock para la parte migrada — mockean directamente el módulo de
  acciones correspondiente (`lib/actions/auth.ts`,
  `app/admin/pabellones/actions.ts`, `app/admin/equipos/actions.ts`,
  `app/admin/equipos/[id]/actions.ts`, `app/admin/horarios/actions.ts`,
  `app/admin/entrenadores/actions.ts`, `app/admin/incidencias/actions.ts`,
  `app/entrenador/incidencia/nueva/actions.ts`,
  `app/entrenador/cuadrante/actions.ts`,
  `app/entrenador/sesion/[id]/actions.ts` o
  `app/entrenador/puntual/actions.ts`; el hook compartido
  `useDecisionCambioEntrenador()` mockea además `lib/actions/horarios.ts`)
  con `vi.mock(...)`, y aseveran que el componente llama a la Server Action
  esperada con los argumentos correctos y reacciona bien a
  `{ ok: true }`/`{ ok: false, error }`. `FormularioIncidencia.test.tsx`
  mockea ambos a la vez: las acciones (carga/envío) y el cliente de
  Supabase (por si el componente lo instancia para la excepción de
  Storage, no ejercida en ninguno de sus casos de prueba). La lógica de
  negocio no trivial que extrae el módulo auth (bloqueo de perfiles
  inactivos, issue #8) la cubre `tests/lib/accesoBloqueado.test.ts` contra
  Supabase local real; el resto de cada Server Action (llamadas a
  `supabase.auth.*`/`.from()`/`.rpc()`, incluida la construcción de la
  `redirectTo` de `resetPasswordForEmail` a partir de `headers()`, y las
  llamadas a `lib/notificarIncidencia.ts` que sustituyeron a las 5 rutas de
  notificación retiradas — ver sección "Server Actions") no tiene test
  automatizado propio: la #118 no cambia SQL, así que no exige un test de
  RPC nuevo (mismo criterio que fija la propia issue) — es una brecha de
  cobertura pequeña y deliberada, dado lo mecánico del cambio, que se apoya
  en la verificación manual de cada pantalla. Las 5 rutas de notificación
  retiradas SÍ tenían test de integración propio
  (`tests/api/notificar*.test.ts`, probaban el control de acceso de cada
  ruta — quién puede disparar el aviso, y que `canceladoPorId`/
  `deshechoPorId` salga de la sesión, nunca del cuerpo de la petición) que
  se borró junto con la ruta; esa propiedad de seguridad la conserva cada
  Server Action resolviendo su propio `user.id` con
  `crearClienteSupabaseServidor()` en vez de confiar en el cliente (mismo
  patrón que antes), y `sincronizarEntrenadorSesionPlanificadaHoy()`
  (`lib/actions/horarios.ts`) replica explícitamente el chequeo de admin
  que antes hacía `/api/notificar-cambio-entrenador-sesion` — pero ninguna
  de las dos propiedades tiene ya un test de integración dedicado.
  `tests/components/setup/setupTests.ts` añade `@testing-library/jest-dom`,
  limpia el DOM entre tests (`cleanup()`, necesario en Vitest sin
  `globals: true`) y stubea `fetch` global (varios componentes disparan
  notificaciones "sin bloquear", `fetch(...).catch(() => {})`).
  `tests/components/helpers/porEtiqueta.ts` resuelve un
  `<select>`/`<input>` por el texto de su `<label>` vecino — los formularios
  de esta app no asocian `<label>` con `<select>`/`<input>` vía
  `htmlFor`/`id`, así que `getByLabelText` de Testing Library no sirve aquí.
  Cubre, de los 30 Client Components existentes (de 48 ficheros `.tsx` en
  total; los otros 18 son Server Components sin `'use client'`, fuera de
  alcance de esta capa de tests), los 7 de mayor historial de
  bugs/complejidad de estado (fase 1, issue #68):
  `FormularioHorarioEquipo`/`FilaHorarioEquipo` (regresión #84),
  `ModalConflictoEntrenadorHabitual` + `lib/sincronizarEntrenadorHorario.ts`
  (issues #71/#79 — sin `confirm()` dobles), `BotonCancelarCuadrante`/
  `BotonDeshacerCuadrante` (issue #80), `FormularioIncidencia` y
  `BotonDeshacerCancelacion`; y, de la fase 2, las 3 pantallas de
  autenticación (issue #121): `PaginaLogin` (`app/login/page.tsx`),
  `PaginaRecuperarContrasena` (`app/recuperar-contrasena/page.tsx`) y
  `PaginaRestablecerContrasena` (`app/restablecer-contrasena/page.tsx`) —
  centradas en el bloqueo de perfiles inactivos (issue #8): el mensaje debe
  ser indistinguible del de una cuenta inexistente/credenciales incorrectas
  en las tres pantallas; y `PantallaSesion.tsx` (issue #122,
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`) — contadores de balones
  recibidos/perdidos (con la transición automática `pendiente` → `en_curso`
  al primer cambio), reasignación (incluido el caso en que quien reasigna
  deja de tener acceso a la sesión y se le redirige a `/entrenador`),
  deshacer reasignación, nota de hora real, cancelar/deshacer cancelación
  con motivo obligatorio y sus avisos por email, y finalizar; y (issue #123,
  rama `techdebt/123-test-entreno-puntual`) `PaginaEntrenamientoPuntual`
  (`app/entrenador/puntual/page.tsx`) — auto-selección de cancha con un
  único resultado, cálculo/ajuste de la hora fin por defecto (+90 min),
  las validaciones antes de llamar a ninguna RPC (campos incompletos,
  duración inválida, más de 3 horas, fecha/hora ya pasada), el camino feliz
  con el payload exacto a `crear_entrenamiento_puntual` (tipo de balón según
  la liga del equipo, también eligiendo "Otro equipo del club…"), el
  conflicto de horario con `confirm()` del navegador (aceptado y rechazado)
  y el aviso por email al gestor de material cuando la RPC deja creada la
  incidencia de conflicto, y el error de ambas RPC (`comprobar_conflicto_horario`,
  `crear_entrenamiento_puntual`). Este componente no envuelve cada
  label+control en su propio contenedor para "Equipo"/"Pabellón"/"Cancha"
  (a diferencia del resto de formularios de la app), así que su test no usa
  `selectJuntoAEtiqueta` para esos tres campos — localiza el `<select>` a
  partir del texto de una de sus `<option>`, único por campo con los datos
  de prueba usados; y (issue #124, rama `techdebt/124-test-crud-equipos`)
  los 4 Client Components del CRUD de equipos: `FormularioEquipo` y
  `FilaEquipo` (`app/admin/equipos/`) — alta, edición inline (con recorte
  de espacios en el nombre) y borrado de un equipo, incluidos los errores
  `23505` (nombre duplicado) y `23503` (FK, vía `lib/erroresSupabase.ts`)
  —, y `EditarEntrenadoresEquipo` y `FilaEntrenamientoPuntual`
  (`app/admin/equipos/[id]/`) — asignación de entrenador principal/segundo
  (guarda `null` al dejar "Sin asignar") y borrado de un entrenamiento
  puntual del equipo (mensaje de confirmación reforzado si tiene balones
  perdidos o incidencias abiertas, aviso por email — en su momento
  `/api/notificar-conflicto-resuelto`, hoy `notificarConflictoResuelto()`
  llamada directamente desde la Server Action, techdebt #118 — por cada
  incidencia que la RPC `borrar_entrenamiento_puntual` deja resuelta); y
  (issue #125, rama
  `techdebt/125-test-crud-pabellones`) los 4 Client Components del CRUD de
  pabellones y canchas (`app/admin/pabellones/`): `FormularioPabellon` —
  alta de un pabellón con 1 o 2 canchas (los campos de balones cambian de
  etiqueta y aparecen/desaparecen según el número de canchas elegido), sin
  continuar el insert de `canchas` si falla antes el de `pabellones`, y
  mensaje específico si el pabellón se crea pero fallan las canchas;
  `FilaPabellon` — edición inline (con `direccion: null` si queda vacía
  tras recortar espacios) y borrado del pabellón (error `23503` vía
  `lib/erroresSupabase.ts`); `FilaCancha` — edición (valores no numéricos
  tratados como 0), cancelar revierte a los valores originales de la prop,
  y el bloque de disponibilidad V5000 solo se muestra si tiene balones
  V5000 asignados; y `FormularioCancha` — alta de una cancha adicional
  sobre un pabellón ya existente. `FormularioCancha.tsx` no usa `<label>`
  en sus campos (solo `placeholder`), a diferencia del resto de
  formularios de esta capa — su test localiza los campos por
  `getByPlaceholderText`, no por `porEtiqueta`; y (issue #126, rama
  `techdebt/126-test-horarios-planificados`) los componentes de "horarios
  planificados" en vista plana e importación CSV: `SelectoresHorario`
  (`app/admin/horarios/`) — bloque de selects compartido por
  `FormularioHorario`/`FilaHorario` (auto-selección de cancha única,
  ocultar el select de cancha si solo hay una, reset de cancha al cambiar
  de pabellón, preselección del pabellón correcto al editar un horario ya
  guardado — reimplementación paralela de la misma lógica que
  `FormularioHorarioEquipo`/`FilaHorarioEquipo` para la ficha de equipo, sin
  compartir código entre ambas, anotado como deuda menor en
  `docs/TODO.md`); `FormularioHorario` — alta de un horario planificado
  (validación de campos, payload de `.insert()`, reset del formulario y
  error de Supabase); `FilaHorario` — edición inline y borrado (RPC
  `borrar_horario_recurrente`, con aviso de "conflicto resuelto" por cada
  incidencia devuelta), y el mismo mecanismo de cambio de entrenador
  habitual que `FilaHorarioEquipo` (`useDecisionCambioEntrenador` +
  `ModalConflictoEntrenadorHabitual`, issues #71/#79) — a diferencia de
  `FilaHorarioEquipo`, aquí `guardar()` no hace ninguna comprobación de
  solapamiento de horario en cliente antes del `.update()`, asimetría
  vigente entre ambas versiones que el test fija tal cual está hoy; y
  `PaginaImportarHorarios` (`app/admin/cuadrante/importar/page.tsx`) —
  estado del botón "Importar" según haya o no archivo elegido, payload
  exacto a `/api/importar-horarios` (el parseo/validación de CSV en sí ya
  lo cubre `tests/api/importarHorarios.test.ts` contra Supabase local
  real), render del resumen de resultados, error de la API, y la descarga
  de la plantilla de ejemplo (Blob + `URL.createObjectURL`, mockeados en el
  propio test — jsdom no los implementa de forma utilizable); y (issue #127,
  rama `techdebt/127-ultimos-test-funcionales`) los últimos Client Components
  pendientes: `FilaEntrenador`/`FormularioEntrenador`
  (`app/admin/entrenadores/`) — edición inline del nombre (`23505` incluido),
  "Restablecer contraseña" (`auth.resetPasswordForEmail`) con su aviso
  temporal, alternar activo/inactivo, y alta de un entrenador vía
  `POST /api/entrenadores` (campos incompletos, error de la API con y sin
  mensaje propio, camino feliz); `FilaIncidencia`
  (`app/admin/incidencias/`) — alternar `abierta`/`resuelta`, miniatura de
  foto con vista ampliada solo si hay `fotoUrl`, y aviso de foto no llegada
  (`fotoError`); `BotonCerrarSesionAdmin`/`BotonCerrarSesion`
  (`app/admin/` y `app/entrenador/`, mismo test adaptado a cada uno) —
  `auth.signOut()` seguido de `router.push('/login')` y `router.refresh()`;
  y `BotonBorrarPuntual` (`app/admin/cuadrante/`) — no listado en el alcance
  original de la issue #127 en GitHub pese a ser el único Client Component
  sin cubrir de los 30, añadido igualmente en la misma rama para cerrar de
  verdad el 30/30 (ver `docs/TODO.md`, deuda técnica): mensaje de `confirm()`
  reforzado si hay balones perdidos o incidencias abiertas, RPC
  `borrar_entrenamiento_puntual`, aviso por email (en su momento
  `/api/notificar-conflicto-resuelto`, hoy llamada directa, techdebt #118)
  por cada incidencia resuelta, y error de la RPC. Con esto, los 30 Client
  Components del repositorio tienen test funcional propio — fase 2 de la
  techdebt #68 cerrada.

`npm run test` (`vitest run`, sin argumentos) ejecuta ambos proyectos en la
misma pasada — así lo corre también `.github/workflows/tests.yml` y la
comprobación final antes de cada commit (`CLAUDE.md`), siempre completa, sin
excepción. Para ejecutar uno solo durante el desarrollo — más rápido, pero
no sustituye la comprobación final — `npm run test:db` (alias de `vitest
run --project integracion`) o `npm run test:ui` (`--project componentes`);
ver `CLAUDE.md`, sección "Ejecutar tests durante el desarrollo", para el
criterio de cuándo usar cada uno.

## Integración continua (CI)

`.github/workflows/tests.yml` (issue #66) ejecuta en GitHub Actions, en cada
`push` y `pull_request` contra `main`: descarga el código
(`actions/checkout@v7`), instala **Node 24** (`actions/setup-node@v7`
— imprescindible: con Node 20 o inferior, `createClient()` de
`@supabase/supabase-js` falla con "Node.js detected but native WebSocket not
found" al inicializar el `RealtimeClient`, que exige el `WebSocket` nativo
de Node 22+; ningún test llega a ejecutarse), instala dependencias
(`npm ci`), instala la CLI de Supabase (`supabase/setup-cli@v3`, versión
fijada a `2.116.0` — la misma que `devDependencies` en `package.json` —
en vez de dejar que la action la resuelva sola (por defecto usa "latest" o
la detecta del lockfile; se fijó originalmente porque la versión de la
action entonces vigente, `v1`, sí dependía para eso de la API de GitHub,
sujeta a un límite de peticiones sin autenticar — issue #66, crónica
completa en `docs/historico/TODO.md`, no versionado), levanta
Supabase local (`npx supabase start`) y corre la suite completa
(`npm run test`, alias de `vitest run`). Necesita los secrets de repositorio
`SUPABASE_LOCAL_ANON_KEY` y `SUPABASE_LOCAL_SERVICE_ROLE_KEY`, que
`tests/setup/config.ts` exige por variable de entorno (mismas variables que
se usan en local al ejecutar `npx vitest run` a mano). Es el primer y único
workflow de CI/CD del repositorio — el despliegue en Vercel no está
automatizado desde aquí (ver `docs/TODO.md`).

Versiones de las 3 acciones actualizadas en la deuda técnica #132: GitHub
dejó de soportar Node 20 en los runners y forzaba `actions/checkout@v4`/
`actions/setup-node@v4`/`supabase/setup-cli@v1` (que declaraban ese runtime
en su `action.yml`) a ejecutarse igualmente sobre Node 24, con un aviso de
que esas versiones estaban anticuadas — sin ningún test en rojo, era solo
cuestión de tiempo antes de que dejaran de forzarse. Las tres versiones
nuevas ya declaran `node24` (`supabase/setup-cli@v3` pasó además a
`using: composite`, sin runtime Node propio para la propia acción).

El check en rojo/verde se ve en la pestaña Actions y en la propia PR, pero
todavía no bloquea la fusión: eso requiere activar "Require status checks
to pass before merging" en la protección de la rama `main`, y GitHub exige
plan Pro/Team para configurar branch protection en un repositorio privado
(confirmado contra la API: `GET /repos/.../branches/main/protection` → 403).
Ver `docs/TODO.md`, sección "Deuda técnica", para el detalle y las opciones.

## Flujo de navegación

```
                         ┌───────────────┐
                         │   middleware   │  ── no autenticado + ruta no pública ──► /login
                         └───────┬───────┘
                                 │ autenticado
                                 ▼
                         ┌───────────────┐
                         │   "/" (app/page.tsx) │
                         └───────┬───────┘
                    rol='admin'  │  rol≠'admin'
              ┌──────────────────┴──────────────────┐
              ▼                                      ▼
     /admin (layout re-comprueba rol)        /entrenador (layout re-comprueba rol)
       ├─ /admin                              ├─ /entrenador            (sesiones de hoy)
       ├─ /admin/equipos[/:id]                ├─ /entrenador/sesion/:id (contadores de balones)
       ├─ /admin/pabellones                   ├─ /entrenador/puntual    (crear entrenamiento suelto)
       ├─ /admin/horarios                     ├─ /entrenador/incidencia/nueva
       ├─ /admin/entrenadores                 └─ /entrenador/cuadrante  (solo lectura)
       ├─ /admin/cuadrante[/importar]
       ├─ /admin/reasignaciones
       ├─ /admin/estadisticas
       └─ /admin/incidencias
```

## Componentes principales

- **Server Components** (páginas `page.tsx` bajo `app/`): hacen la carga de
  datos inicial vía `crearClienteSupabaseServidor()` y pasan props a
  Client Components.
- **Client Components** (`'use client'`, ficheros con nombre en mayúscula
  tipo `FilaEquipo.tsx`, `FormularioX.tsx`): manejan formularios y estado
  local, llamando a la Server Action de su módulo (`./actions.ts`, ver
  sección "Server Actions") para leer/escribir, típicamente seguidos de
  `router.refresh()`. Desde la techdebt #118, ya no llaman al SDK de
  Supabase (`crearClienteSupabase()`) directamente salvo dos excepciones
  puntuales y documentadas (`FormularioIncidencia.tsx` para la subida de
  foto a Storage, `app/restablecer-contrasena/page.tsx` para procesar el
  enlace de recuperación).
- Patrón repetido: cada entidad administrable tiene un par
  `FormularioX.tsx` (alta) + `FilaX.tsx` (edición/borrado inline), listado
  por la página `page.tsx` correspondiente.
- `PantallaSesion.tsx` concentra toda la lógica de la pantalla del
  entrenador: contadores de balones, reasignación, nota de horario,
  cancelación y finalización.

## APIs (Route Handlers)

Todas viven en `app/api/*/route.ts`, corren en el servidor y usan
`crearClienteSupabaseServidor()` para identificar al usuario y, cuando hace
falta saltarse el RLS, `crearClienteSupabaseAdmin()` (service role key).

| Ruta | Método | Auth | Qué hace |
|---|---|---|---|
| `/api/entrenadores` | POST | admin | Invita un entrenador por email (`auth.admin.inviteUserByEmail`), comprobando antes que el nombre no esté repetido. |
| `/api/exportar-horarios` | GET | admin | Genera un CSV (formato español, `;`, BOM UTF-8) con la plantilla semanal recurrente vigente. |
| `/api/importar-horarios` | POST | admin | Parsea un CSV subido, resuelve nombres → IDs, valida conflictos de horario fila a fila, inserta `horarios_recurrentes`. |

**Server Actions:** `lib/actions/auth.ts` (`'use server'`, techdebt #118,
primer fichero del repo con este patrón) — `cerrarSesion()`,
`iniciarSesion()`, `solicitarRecuperacion()`, `restablecerContrasena()`.
Sustituyen las llamadas directas al SDK de Supabase que antes hacían las 3
páginas de autenticación y los 2 botones de cerrar sesión; usan
`crearClienteSupabaseServidor()` (cookies de servidor, misma sesión que ya
usan los Server Components) en vez de una ruta API nueva.

**Excepción en `app/restablecer-contrasena/page.tsx`** (detectada probando a
mano tras la migración): sigue instanciando `crearClienteSupabase()` en un
`useEffect`, sin usarla para ninguna llamada — el enlace de recuperación de
Supabase lleva la sesión temporal en el fragmento de la URL (después de
`#`), que por diseño de los navegadores nunca llega al servidor; solo el SDK
del navegador puede leerlo (`detectSessionInUrl`) y, con `@supabase/ssr`,
sincronizarlo a la cookie que luego lee `crearClienteSupabaseServidor()`
dentro del Server Action. Sin esa instancia no hay ninguna sesión que
`restablecerContrasena()` pueda ver y `updateUser()` falla siempre (mensaje
de "enlace caducado" incluso con un enlace recién usado). A diferencia de la
excepción de `FormularioIncidencia.tsx` (issue #70, solo Storage — ver más
abajo, módulo incidencias), esta es inherente al propio flujo de enlace de
recuperación, no un alcance pendiente de otra historia — no se cierra con
ninguna tarea futura.

**Módulo pabellones completado** (mismo branch de la #118):
`app/admin/pabellones/actions.ts` — `crearPabellon()`, `actualizarPabellon()`,
`borrarPabellon()`, `actualizarCancha()`, `borrarCancha()`, `crearCancha()`.
Sustituyen las llamadas directas al SDK de `FormularioPabellon.tsx`,
`FilaPabellon.tsx`, `FilaCancha.tsx` y `FormularioCancha.tsx`. La traducción
de errores de FK al borrar (`mensajeErrorBorrado()`, `lib/erroresSupabase.ts`)
se resuelve ahora dentro de la propia Server Action — el componente solo
muestra el mensaje ya traducido que le llega en `resultado.error`, no llama
él mismo a `mensajeErrorBorrado()`.

**Módulo equipos completado** (mismo branch de la #118):
`app/admin/equipos/actions.ts` — `crearEquipo()`, `actualizarEquipo()`,
`borrarEquipo()` (`FilaEquipo.tsx`/`FormularioEquipo.tsx`); y
`app/admin/equipos/[id]/actions.ts` — `actualizarEntrenadoresEquipo()`
(`EditarEntrenadoresEquipo.tsx`), `borrarEntrenamientoPuntual()`
(`FilaEntrenamientoPuntual.tsx`), `comprobarSolapamientoHorarios()`,
`crearHorarioEquipo()`, `guardarHorarioEquipo()`, `borrarHorarioEquipo()`
(`FilaHorarioEquipo.tsx`/`FormularioHorarioEquipo.tsx` — la comprobación de
solapamiento sigue devolviendo las filas en bruto; el filtrado en JS
(`seSolapanHorarios()`) se queda en el componente, sin cambios). Dos
consecuencias compartidas con el módulo horarios (vista plana, todavía sin
migrar del todo):
- `lib/actions/horarios.ts` (nuevo) —
  `comprobarReasignacionSesionPlanificadaHoy()` y
  `sincronizarEntrenadorSesionPlanificadaHoy()` — sustituyen las llamadas a
  `.rpc()` que antes hacía directamente el hook compartido
  `useDecisionCambioEntrenador()`/`sincronizarEntrenadorSesionDeHoy()`
  (`lib/sincronizarEntrenadorHorario.ts`, issues #71/#79), que ya no recibe
  el `SupabaseClient` del navegador como parámetro. Como este hook también
  lo usa `FilaHorario.tsx` (`app/admin/horarios/`, módulo aún sin migrar),
  sus dos puntos de llamada se han ajustado a la nueva firma aunque el
  resto de ese componente siga sin tocar.
- El aviso por email de "cambio de entrenador para hoy"
  (`notificarCambioEntrenadorSesion()`) que antes disparaba
  `sincronizarEntrenadorSesionDeHoy()` con un `fetch()` a
  `/api/notificar-cambio-entrenador-sesion` ahora, al correr ya en el
  servidor, llama directamente a esa función de
  `lib/notificarIncidencia.ts` — replicando ahí mismo el chequeo de rol
  admin que antes hacía esa ruta. Lo mismo para `borrarEntrenamientoPuntual()`/
  `borrarHorarioEquipo()` y el aviso de "conflicto resuelto"
  (`notificarConflictoResuelto()`), antes vía `/api/notificar-conflicto-resuelto`
  (en aquel momento la ruta seguía viva para los módulos todavía sin
  migrar — ver más abajo, al cerrarse la #118 del todo, las 5 rutas de
  notificación quedaron sin ningún llamador y se retiraron).

**Módulo horarios (vista plana) completado** (mismo branch de la #118):
`app/admin/horarios/actions.ts` — `crearHorario()`, `guardarHorario()`,
`borrarHorario()`. Sustituyen las llamadas directas de
`FormularioHorario.tsx`/`FilaHorario.tsx`; este último ya usaba, desde el
módulo equipos, el hook compartido `useDecisionCambioEntrenador()` ya
migrado a `lib/actions/horarios.ts` — con esto, `FilaHorario.tsx` queda sin
ninguna llamada directa al SDK, no solo la parte compartida con
`FilaHorarioEquipo.tsx`. `borrarHorario()` sigue el mismo patrón que
`borrarHorarioEquipo()`: llama directamente a `notificarConflictoResuelto()`
en vez de hacer `fetch()` a `/api/notificar-conflicto-resuelto`.

**Módulo entrenadores completado** (mismo branch de la #118):
`app/admin/entrenadores/actions.ts` — `actualizarNombreEntrenador()`,
`alternarActivoEntrenador()`, `enviarEnlaceRestablecerContrasena()`.
Sustituyen las llamadas directas de `FilaEntrenador.tsx`
(`FormularioEntrenador.tsx` ya estaba fuera de alcance — usa `fetch()` a
`/api/entrenadores`, nunca el SDK). `enviarEnlaceRestablecerContrasena()`
usa `lib/origenPeticion.ts` (`origenActual()`, extraída de
`lib/actions/auth.ts` para reutilizarla también aquí) para construir la
`redirectTo` de `resetPasswordForEmail` a partir de `headers()`, igual que
`solicitarRecuperacion()`.

**Módulo incidencias completado** (mismo branch de la #118):
`app/admin/incidencias/actions.ts` — `actualizarEstadoIncidencia()`.
Sustituye la única llamada directa de `FilaIncidencia.tsx` (alternar
abierta/resuelta). `app/entrenador/incidencia/nueva/actions.ts` —
`cargarContextoIncidencia()`, `crearIncidencia()` — sustituyen en
`FormularioIncidencia.tsx` la carga de contexto (sesión/partido/pabellones)
y el `insert()` en `incidencias` (detectado más tarde, al repasar el árbol
completo antes de cerrar la #118: al principio se había dejado el fichero
entero sin tocar por error, cuando el acuerdo con Oiane — issue #70 — solo
pedía dejar como excepción la parte de Storage). `crearIncidencia()` llama
directamente a `notificarIncidencia()` (`lib/notificarIncidencia.ts`) en vez
de hacer `fetch()` a `/api/notificar-incidencia`. La subida de la foto en sí
(`supabase.storage`) y el `auth.getUser()` que arma su ruta siguen en el
componente — única llamada directa al SDK que queda en toda la app, excepción
documentada de la issue #70.

**Módulo cuadrante completado** (mismo branch de la #118): nuevo
`app/entrenador/cuadrante/actions.ts` — `cancelarCuadrante()`,
`deshacerCancelacionCuadrante()`. Sustituyen las llamadas directas de
`BotonCancelarCuadrante.tsx`/`BotonDeshacerCuadrante.tsx` (ambos
reutilizados también desde `app/entrenador/page.tsx`, fuera de su propia
carpeta). `BotonBorrarPuntual.tsx` (`app/admin/cuadrante/`) no tiene action
propia: importa directamente `borrarEntrenamientoPuntual()` de
`app/admin/equipos/[id]/actions.ts` — es la misma operación exacta
(`borrar_entrenamiento_puntual` por `sesionId`) que ya usa
`FilaEntrenamientoPuntual.tsx`, así que se reutiliza en vez de duplicar la
Server Action. `notificarHuecoLiberado()`/`notificarHuecoOcupado()` ya no
pasan por `fetch()` a `/api/notificar-hueco-liberado`/
`/api/notificar-hueco-ocupado` — se llaman directamente desde
`cancelarCuadrante()`/`deshacerCancelacionCuadrante()`, mismo patrón que el
resto de módulos.

**Módulos sesión y puntual completados** (mismo branch de la #118) — con
ellos, **la #118 queda cerrada del todo**:
`app/entrenador/sesion/[id]/actions.ts` — `actualizarBalonesRecibidos()`,
`actualizarBalonesPerdidos()`, `reasignarSesion()`, `guardarNotaHorario()`,
`cancelarEntrenamientoSesion()`, `deshacerCancelacionSesion()`,
`finalizarSesion()` — sustituyen las 8 llamadas directas de
`PantallaSesion.tsx`; `app/entrenador/puntual/actions.ts` —
`cargarDatosEntrenamientoPuntual()`, `comprobarConflictoHorarioPuntual()`,
`crearEntrenamientoPuntual()` — sustituyen las 7 de
`app/entrenador/puntual/page.tsx`, incluida la carga inicial (antes en un
`useEffect` con 3 consultas en paralelo, ahora una sola llamada a la
Server Action) y el orden de `pabellones` (`ordenarPabellonesConCanchas()`,
antes aplicado en el cliente tras recibir los datos, ahora dentro de la
propia acción). Al revisar el árbol completo de Client Components para
confirmar que no quedaba ninguno suelto, apareció uno que no encajaba en
ningún módulo previo: `app/entrenador/BotonDeshacerCancelacion.tsx` (usado
desde `app/entrenador/page.tsx`, lógica equivalente pero separada de la de
`PantallaSesion.tsx`) — reutiliza directamente `deshacerCancelacionCuadrante()`
del módulo cuadrante (`modo: 'sesion'`) en vez de duplicar la Server Action.

De los 26 Client Components que llamaban al SDK de Supabase directamente al
empezar esta historia, los 26 usan ya Server Actions — quedan únicamente las
dos excepciones documentadas más arriba, ambas deliberadas y acotadas a una
sola llamada cada una: `FormularioIncidencia.tsx` (issue #70, solo la subida
de foto a Storage) y `app/restablecer-contrasena/page.tsx` (inherente al
flujo de enlace de recuperación).

**Rutas API de notificación retiradas**: al completarse la migración de
todos los módulos, `/api/notificar-incidencia`, `/api/notificar-conflicto-resuelto`,
`/api/notificar-cambio-entrenador-sesion`, `/api/notificar-hueco-liberado` y
`/api/notificar-hueco-ocupado` se quedaron sin ningún llamador — todo el
código que antes les hacía `fetch()` desde el navegador ahora llama
directamente a la función correspondiente de `lib/notificarIncidencia.ts`
desde su propia Server Action. Las 5 rutas se borraron (con sus tests de
integración en `tests/api/`, que probaban el control de acceso de cada
ruta — ver "Tests" más abajo, brecha de cobertura conocida). Fuera de eso,
la escritura desde el cliente sigue pasando por el SDK de Supabase (sujeta
a RLS) o por las rutas API de la tabla anterior.

## Proxy

`proxy.ts` (convención "proxy" de Next.js 16 — antes "middleware", renombrado
solo de fichero y de función exportada, misma lógica) corre en casi todas
las rutas (`matcher` excluye `_next/static`, `_next/image`, `favicon.ico` y,
por extensión de archivo, cualquier estático servido desde `public/` o
`app/` — `.png`, `.jpg`, `.jpeg`, `.svg`, `.ico`, `.webp`, `.gif` — para que
imágenes como `escudo.png` o `icon.png` no se redirijan a `/login` cuando
las pide un usuario sin sesión; ver bug "no se ve el escudo en login" en
`docs/TODO.md`). Refresca la sesión de
Supabase en cada petición y aplica dos reglas:

- No autenticado + ruta no pública (`/login`, `/recuperar-contrasena`,
  `/restablecer-contrasena`) → redirige a `/login`.
- Autenticado intentando entrar en `/login` → redirige a `/`.

No comprueba **rol** — eso lo hace cada layout por su cuenta
(`admin/layout.tsx` redirige a `/` si no es admin; `entrenador/layout.tsx`
redirige a `/admin` si sí lo es).

Desde el issue #8, además comprueba `perfiles.activo` en cada petición a una
ruta protegida (no en las públicas — cada una de `/login`,
`/recuperar-contrasena` y `/restablecer-contrasena` hace su propia
comprobación con su propio mensaje, y cerrar la sesión ya desde `proxy.ts`
les rompería ese flujo, en particular la sesión temporal de
`/restablecer-contrasena`): si el usuario autenticado tiene `activo = false`,
cierra su sesión y redirige a `/login` exactamente igual que a un no
autenticado, sin ningún indicio del motivo.

**`proxy.ts` intercepta también las rutas API** (el `matcher` solo excluye
estáticos), no solo las páginas — esto rompió en la práctica al probar el
issue #8 en producción (ver `docs/TODO.md`), cuando la comprobación de
`activo` todavía se resolvía desde el navegador contra dos rutas propias
bajo `/api/auth/*` (una pública, sin sesión; otra que necesitaba la sesión
todavía viva de un perfil ya inactivo, exenta solo del cierre automático de
`activo` vía `RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO`). La techdebt #118 movió esa
lógica a Server Actions (`lib/actions/auth.ts`, sobre las funciones de
`lib/auth/accesoBloqueado.ts`) que corren en el servidor sin pasar por
ninguna URL — las dos rutas y `RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO` se
retiraron por quedar sin ningún llamador, y `RUTAS_PUBLICAS` solo necesita
ya las tres páginas (`/login`, `/recuperar-contrasena`,
`/restablecer-contrasena`).

## Autenticación

Supabase Auth con email + contraseña. Alta de entrenadores por invitación
(`inviteUserByEmail`, admin-only). Recuperación de contraseña vía
`resetPasswordForEmail` + página `/restablecer-contrasena` que usa la sesión
temporal que el propio enlace de Supabase concede. El perfil de aplicación
(`perfiles`, con `rol` y `activo`) es una tabla separada de `auth.users`,
enlazada 1:1 por `id` (FK con `ON DELETE CASCADE`). Desde la techdebt #118,
login/recuperación/restablecimiento/cierre de sesión se ejecutan vía Server
Actions (`lib/actions/auth.ts`) en vez de con el SDK de Supabase llamado
directamente desde el navegador — ver sección "Server Actions" más arriba.

**Bloqueo de perfiles inactivos (issue #8):** un perfil con `activo = false`
no puede entrar por ningún camino — login, `proxy.ts` en cada petición,
recuperación ni restablecimiento de contraseña —, y el bloqueo es
indistinguible desde fuera de una cuenta inexistente (mismo mensaje que
credenciales incorrectas en login; mismo mensaje de éxito genérico en
recuperación, sin enviar el correo). Cada intento bloqueado en login o
recuperación queda auditado en `historial_intentos_acceso_bloqueado` — ver
`docs/DATABASE.md`.

## Variables de entorno (solo nombres, tal como aparecen en `.env.local`)

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SMTP_USER`
- `SMTP_PASSWORD`

No existe `.env.example` en el repositorio — No encontrado.
