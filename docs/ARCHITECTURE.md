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
│   └── erroresSupabase.ts     # Traduce el error 23503 (FK) a un mensaje legible
├── app/
│   ├── layout.tsx             # Layout raíz: fuentes Oswald/Inter, <html lang="es">
│   ├── page.tsx                # "/" — redirige según rol: admin → /admin, resto → /entrenador
│   ├── login/page.tsx           # Tras signInWithPassword, comprueba perfiles.activo del propio perfil; si es false, cierra sesión y muestra el mismo error que unas credenciales incorrectas (issue #8)
│   ├── recuperar-contrasena/page.tsx # Antes de resetPasswordForEmail, llama a /api/auth/comprobar-acceso; si el email pertenece a un perfil inactivo, no se envía el correo pero el mensaje de éxito en pantalla no cambia (issue #8)
│   ├── restablecer-contrasena/page.tsx # Antes de updateUser, comprueba activo del propio perfil (sesión temporal del enlace); si es false, no permite fijar la contraseña (issue #8)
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
│   │   ├── auth/comprobar-acceso/route.ts # POST — sin autenticación; consulta perfiles por email con service role y decide si /recuperar-contrasena debe llamar a resetPasswordForEmail; registra el intento en historial_intentos_acceso_bloqueado si el perfil existe e inactivo (issue #8)
│   │   ├── auth/registrar-intento-login-bloqueado/route.ts # POST — usuario ya autenticado (aunque inactivo); registra en historial_intentos_acceso_bloqueado el intento de login, llamada desde app/login/page.tsx antes de cerrar la sesión (issue #8)
│   │   ├── entrenadores/route.ts        # POST — invita un entrenador (admin only, usa service role)
│   │   ├── exportar-horarios/route.ts   # GET — exporta la plantilla semanal a CSV (admin only)
│   │   ├── importar-horarios/route.ts   # POST — importa horarios recurrentes desde CSV (admin only)
│   │   ├── notificar-incidencia/route.ts# POST — envía email a los admins al crear una incidencia
│   │   ├── notificar-conflicto-resuelto/route.ts# POST — envía email a los admins cuando un conflicto de horario avisado deja de existir
│   │   ├── notificar-cambio-entrenador-sesion/route.ts# POST — envía email al entrenador saliente cuando el admin cambia el entrenador habitual y decide que afecte también a la sesión de hoy (issue #79, admin only)
│   │   ├── notificar-hueco-liberado/route.ts# POST — envía email a los demás entrenadores activos cuando se cancela un entrenamiento
│   │   └── notificar-hueco-ocupado/route.ts# POST — envía email a los demás entrenadores activos cuando se deshace una cancelación
│   ├── globals.css              # Paleta de marca (variables CSS) + restos del scaffold de create-next-app
│   ├── favicon.ico / icon.png
├── public/
│   └── escudo.png                # Escudo real del club (el resto son SVG de ejemplo de create-next-app)
├── tests/
│   ├── rpc/, api/, seed.test.ts   # Proyecto "integracion" (Supabase local real) — ver sección "Tests"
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
  este proyecto.
- **`componentes`** (`environment: 'jsdom'`, `tests/components/**/*.test.tsx`,
  techdebt #68): tests funcionales de Client Components con React Testing
  Library. Aquí el cliente de Supabase se **mockea** siempre
  (`tests/components/mocks/crearSupabaseMock.ts`, cola de respuestas por
  orden de llamada a `.from()`/`.rpc()`; también expone
  `auth.signInWithPassword`/`signOut`/`resetPasswordForEmail`/`updateUser`
  como `vi.fn()` con valor de éxito por defecto, sobreescribibles por test,
  añadidos en la issue #121 para las pantallas de autenticación; el builder
  de `.from()` expone también `.maybeSingle()` — mismo comportamiento que
  `.single()`, consume la siguiente respuesta encolada —, añadido en la
  issue #123) — el
  objetivo es la lógica de estado/UI del componente (qué payload arma, qué
  RPC llama, cómo reacciona a un error o a una decisión del usuario), no la
  base de datos, que ya cubre el proyecto `integracion`.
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
  perdidos o incidencias abiertas, aviso por email
  `/api/notificar-conflicto-resuelto` por cada incidencia que la RPC
  `borrar_entrenamiento_puntual` deja resuelta); y (issue #125, rama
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
  `borrar_entrenamiento_puntual`, aviso por email
  `/api/notificar-conflicto-resuelto` por cada incidencia resuelta, y error
  de la RPC. Con esto, los 30 Client Components del repositorio tienen test
  funcional propio — fase 2 de la techdebt #68 cerrada.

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
  tipo `FilaEquipo.tsx`, `FormularioX.tsx`): manejan formularios, estado
  local y llamadas directas a Supabase desde el navegador
  (`crearClienteSupabase()`), típicamente seguidas de `router.refresh()`.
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
| `/api/auth/comprobar-acceso` | POST | ninguna (pública) | Consulta `perfiles` por email con `SUPABASE_SERVICE_ROLE_KEY` y decide si `/recuperar-contrasena` debe llamar a `resetPasswordForEmail`; registra el intento en `historial_intentos_acceso_bloqueado` si el perfil existe pero está inactivo (issue #8). |
| `/api/auth/registrar-intento-login-bloqueado` | POST | usuario autenticado (aunque inactivo) | Registra en `historial_intentos_acceso_bloqueado` un intento de login sobre un perfil inactivo. Llamada desde `app/login/page.tsx` justo tras autenticarse y detectar `activo = false`, antes de cerrar la sesión (issue #8). |
| `/api/entrenadores` | POST | admin | Invita un entrenador por email (`auth.admin.inviteUserByEmail`), comprobando antes que el nombre no esté repetido. |
| `/api/exportar-horarios` | GET | admin | Genera un CSV (formato español, `;`, BOM UTF-8) con la plantilla semanal recurrente vigente. |
| `/api/importar-horarios` | POST | admin | Parsea un CSV subido, resuelve nombres → IDs, valida conflictos de horario fila a fila, inserta `horarios_recurrentes`. |
| `/api/notificar-incidencia` | POST | usuario autenticado | Delgada: valida auth y delega en `lib/notificarIncidencia.ts`, que envía un email HTML (con foto incrustada si la hay) a todos los `perfiles` con `rol='admin'`, vía Gmail SMTP + `nodemailer`. También se dispara sin pasar por esta ruta, directamente desde `lib/generarSesiones.ts` (server-side), cuando la generación perezosa de una sesión recurrente detecta un conflicto de horario. |
| `/api/notificar-conflicto-resuelto` | POST | usuario autenticado | Delgada: valida auth y delega en `notificarConflictoResuelto()` (`lib/notificarIncidencia.ts`), que envía un email de "conflicto resuelto" a los admins. Se llama desde `PantallaSesion.tsx` tras `cancelar_entrenamiento()`, una vez por cada incidencia que la RPC devuelve como resuelta. |
| `/api/notificar-cambio-entrenador-sesion` | POST | admin | Delgada: valida auth y rol admin, delega en `notificarCambioEntrenadorSesion()` (`lib/notificarIncidencia.ts`), que envía un email al entrenador saliente cuando pierde la sesión de hoy por un cambio de entrenador habitual (issue #79, caso B). Se llama desde `lib/sincronizarEntrenadorHorario.ts` por cada fila que devuelve `sincronizar_entrenador_sesion_planificada_hoy()`. |
| `/api/notificar-hueco-liberado` | POST | usuario autenticado | Delgada: valida auth y delega en `notificarHuecoLiberado()` (`lib/notificarIncidencia.ts`), que avisa a los demás entrenadores activos de que un hueco ha quedado libre; `canceladoPorId` lo pone la ruta a partir de `user.id` de la sesión, no del cuerpo de la petición. |
| `/api/notificar-hueco-ocupado` | POST | usuario autenticado | Delgada: valida auth y delega en `notificarHuecoOcupado()` (`lib/notificarIncidencia.ts`), que avisa a los demás entrenadores activos de que un hueco ya no está disponible; `deshechoPorId` lo pone la ruta a partir de `user.id` de la sesión, no del cuerpo de la petición. |

**Server Actions:** No encontrado — el proyecto no usa `'use server'` en
ningún fichero; toda la escritura desde el cliente pasa por el SDK de
Supabase (sujeta a RLS) o por estas rutas API.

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
issue #8 en producción (ver `docs/TODO.md`): `/api/auth/comprobar-acceso` se
llama sin sesión y por eso está en `RUTAS_PUBLICAS` (si no lo estuviera, el
proxy la redirigiría a `/login` antes de ejecutarse, devolviendo HTML donde
el cliente espera JSON); `/api/auth/registrar-intento-login-bloqueado`
necesita la sesión todavía viva de un perfil ya inactivo para poder
auditar su propio bloqueo, así que está en una lista aparte,
`RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO` (sigue exigiendo sesión — solo se salta
el cierre automático de `activo`, para no cortar la petición antes de que
la ruta inserte el registro). Cualquier ruta API nueva bajo `/api/auth/`
debe revisar si necesita entrar en una de las dos listas.

## Autenticación

Supabase Auth con email + contraseña. Alta de entrenadores por invitación
(`inviteUserByEmail`, admin-only). Recuperación de contraseña vía
`resetPasswordForEmail` + página `/restablecer-contrasena` que usa la sesión
temporal que el propio enlace de Supabase concede. El perfil de aplicación
(`perfiles`, con `rol` y `activo`) es una tabla separada de `auth.users`,
enlazada 1:1 por `id` (FK con `ON DELETE CASCADE`).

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
