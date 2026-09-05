# Backlog

> Generado por auditoría del código y `docs/schema.sql` el 2026-08-31.
> Solo incluye tareas pendientes — nada que ya esté implementado aparece aquí.

## Prioridad alta

- **Construir la interfaz de partidos.**
  Descripción: la tabla `partidos` existe con RLS y `tipo_balon` ya
  preparado, pero no hay ninguna pantalla de alta/edición/listado. Es la
  única funcionalidad del MVP original completamente sin construir.
  Archivos afectados: nuevo `app/admin/partidos/*`, posiblemente
  `app/entrenador/partido/*`; reutiliza patrones de `sesiones` (contadores
  de balones, incidencias) y las RPC `balones_disponibles_cancha`.
  Dificultad: 4/5. Impacto: alto (cierra el alcance original del MVP).

- **Confirmar el despliegue en producción.**
  Descripción: no se encuentra `vercel.json` ni ninguna referencia de
  despliegue en el repositorio (la issue #66 añadió CI de tests,
  `.github/workflows/tests.yml`, pero no despliega nada). No se puede
  verificar desde aquí si la app está publicada. Si no lo está, es el único
  paso que falta para que sea usable fuera de desarrollo local.
  Archivos afectados: ninguno en el repo — configuración externa (variables
  de entorno en el proveedor de hosting, apuntando al mismo proyecto de
  Supabase que `.env.local`).
  Dificultad: 2/5. Impacto: alto.

## Prioridad media

- **Crear RPC para las transiciones de `estado` pendiente→en_curso y
  →finalizada, y retirar `estado` del `GRANT UPDATE` de columnas de `sesiones`.**
  Descripción: la deuda técnica #50 acotó el `UPDATE` directo de `sesiones`
  (para `anon`/`authenticated`) a nivel de columna, pero dejó `estado` dentro
  de las columnas permitidas porque esas dos transiciones (abrir sesión,
  finalizar entrenamiento) no tenían RPC propia — a diferencia de
  cancelar/deshacer/reasignar, que sí la tienen. Riesgo residual menor: un
  `entrenador_real_id` podría en teoría poner `estado` en un valor inesperado
  sin pasar por `cancelar_entrenamiento()` (sin motivo ni histórico). Cerrarlo
  del todo requiere dos RPC `SECURITY DEFINER` nuevas (mismo patrón que las
  existentes) y migrar los 3 puntos que hoy hacen `.update({estado})` directo.
  Archivos afectados: `docs/schema.sql` (nuevas RPC + `GRANT UPDATE` sin
  `estado`), `app/entrenador/sesion/[id]/page.tsx`,
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`.
  Dificultad: 3/5. Impacto: bajo (refuerzo defensivo adicional, no hay
  explotación conocida desde la UI actual).

- **Separar "gestor de material" de "gestor de entrenamientos".**
  Descripción: hoy el rol `admin` concentra todo el control. Si estas
  responsabilidades acaban en manos distintas, hará falta un segundo rol con
  permisos más acotados.
  Archivos afectados: `perfiles.rol` (nuevo valor de check), la mayoría de
  las policies de `docs/schema.sql`, `admin/layout.tsx`.
  Dificultad: 4/5. Impacto: medio (no bloquea nada hoy).

- **Notificación por Telegram al gestor de material.**
  Descripción: alternativa más inmediata que el email. No hay ninguna
  integración de Telegram en el código actual.
  Archivos afectados: `app/api/notificar-incidencia/route.ts` (añadir envío),
  nueva variable de entorno para el token del bot y el `chat_id`.
  Dificultad: 2/5. Impacto: medio.

- **Aviso proactivo de sesiones no registradas.**
  Descripción: no hay ningún job/cron ni ruta que revise sesiones sin
  registrar y avise por email o Telegram — depende hoy de que el admin entre
  a mirar `/admin/estadisticas`.
  Archivos afectados: nueva ruta API + tarea programada (el proyecto no
  tiene ningún mecanismo de cron configurado en el repo).
  Dificultad: 3/5. Impacto: medio.

- **Emails con remitente propio del club.**
  Descripción: el envío de incidencias sigue usando Gmail SMTP personal
  (`smtp.gmail.com` hardcodeado en `app/api/notificar-incidencia/route.ts`),
  no un dominio propio del club.
  Archivos afectados: `app/api/notificar-incidencia/route.ts`. Depende de que
  el club consiga un dominio propio (restricción externa, no técnica).
  Dificultad: 2/5. Impacto: bajo/medio (cosmético, no funcional).

## Prioridad baja

- **Que una ocurrencia cancelada solo se vea, en el cuadrante del
  entrenador, para quien la canceló (no para todos).**
  Descripción: desde la corrección de "deshacer desde el propio cuadrante",
  cualquier entrenador con permiso sobre el equipo (principal o secundario)
  ve la etiqueta "Cancelado" y el botón "Deshacer"/"Hueco ocupado" de una
  ocurrencia cancelada, no solo quien la canceló. El usuario pidió
  explícitamente dejarlo así por ahora y anotar como mejora futura que solo
  la vea (o pueda deshacerla) quien la canceló.
  Archivos afectados: `app/entrenador/cuadrante/page.tsx` (tendría que
  filtrar por `actor_id` de la última fila `cancelada` en
  `historial_cancelaciones` para esa sesión/ocurrencia, o guardar
  `cancelado_por` directamente en `sesiones`/`horarios_ocurrencias_canceladas`
  para no depender de una consulta extra al histórico).
  Dificultad: 2/5. Impacto: bajo (cosmético/de alcance, no hay ningún fallo
  de seguridad: el permiso para deshacer lo sigue exigiendo la RPC).

- **Automatizar "tomar el hueco" desde un enlace en el email de cancelación.**
  Descripción: hoy `notificarHuecoLiberado()` es puramente informativo — quien
  quiera aprovechar un hueco liberado tiene que crear su propio entrenamiento
  puntual a mano desde la app. Se planteó (feature #4) un enlace en el propio
  email que creara el puntual automáticamente, y se descartó explícitamente
  por el usuario para esta primera versión: con dos entrenadores pulsando el
  enlace casi a la vez, ambos podrían "reclamar" el mismo hueco sin que
  ninguno lo detectara — el flujo completamente manual evita esa condición de
  carrera sin necesitar ningún candado nuevo en `sesiones`.
  Archivos afectados: `lib/notificarIncidencia.ts` (`notificarHuecoLiberado`),
  `app/api/notificar-hueco-liberado/route.ts`, probablemente una nueva ruta
  que reutilice `crear_entrenamiento_puntual()` tras verificar el hueco.
  Dificultad: 3/5 (la lógica de creación ya existe; lo difícil es la
  concurrencia). Impacto: bajo (mejora de comodidad, no bloqueante).

- **Franja horaria total cedida por pabellón, con aviso si un horario se
  sale de ella.**
  Descripción: no existe ningún campo de franja horaria en `pabellones`; hoy
  la única validación es la detección de solapamientos entre horarios.
  Archivos afectados: `pabellones` (nuevas columnas), `admin/pabellones/*`,
  validaciones en `FormularioHorarioEquipo.tsx` / `FilaHorarioEquipo.tsx` /
  `app/api/importar-horarios`.
  Dificultad: 3/5. Impacto: bajo (mejora de validación, no bloqueante).

- **Verificar el comportamiento de estadísticas con sesiones canceladas.**
  Descripción: el backlog heredado describe un problema (cancelar sigue
  contando como "esperada sin registrar") que no se reproduce leyendo el SQL
  actual de `estadisticas_entrenadores()` — las sesiones canceladas sí
  cuentan como "registradas". Confirmar con datos reales si el problema
  persiste antes de tocar la función.
  Archivos afectados: `docs/schema.sql` (función `estadisticas_entrenadores`)
  si finalmente hace falta un cambio.
  Dificultad: 2/5. Impacto: bajo (a falta de confirmar que el problema
  exista de verdad).

## Deuda técnica

- **[Implementado en `techdebt/68-test-funcionales-componentes-ui`] Tests
  funcionales de componentes UI ([Tech Debt], issue #68).** Hasta esta
  historia, `vitest.config.mts` solo cubría tests de integración
  (`tests/rpc`, `tests/api`) contra Supabase local real, con
  `environment: 'node'` — ninguno de los 30 Client Components de `app/`
  (de 48 ficheros `.tsx` en total; los otros 18 son Server Components —
  `page.tsx`/`layout.tsx` de solo carga de datos — fuera del alcance de esta
  capa de tests) tenía test funcional propio, pese a que varios concentran
  lógica de estado no trivial ya responsable de bugs reales detectados solo
  a mano:
  bug #84 (reselección de pabellón sin refrescar la cancha), issues #71/#79
  (sincronización del entrenador de la sesión de hoy, con un modal de tres
  decisiones que sustituyó a dos `confirm()` encadenados) e issue #80
  (permiso de cancelar/deshacer para un "entrenador temporal" en el
  cuadrante). El propio bug #84 ya se había verificado en su día con "un
  arnés de test temporal (Vitest + React Testing Library)" que detectó el
  fallo y confirmó el fix, pero se descartó tras el commit — quedó fuera del
  repositorio, sin infraestructura reutilizable. Añadido un segundo
  **proyecto** de Vitest 5 (`test.projects`, un config raíz que declara
  `projects` se convierte en contenedor — no ejecuta tests por sí mismo),
  `componentes` (`environment: 'jsdom'`, `tests/components/**/*.test.tsx`),
  junto al ya existente `integracion` (`environment: 'node'`,
  `tests/**/*.test.ts`, sin cambios) — no se pudo usar una única
  configuración porque necesitan entornos incompatibles (DOM simulado vs.
  red real a Supabase local). Nuevas devDependencies:
  `@testing-library/react`, `@testing-library/user-event`,
  `@testing-library/jest-dom`, `jsdom`. El cliente de Supabase se mockea
  siempre en este proyecto nuevo (`tests/components/mocks/crearSupabaseMock.ts`,
  cola de respuestas consumida en el orden de llamada a `.from()`/`.rpc()`,
  sin importar tabla ni método intermedio) — el objetivo es la lógica de
  UI/estado, no RLS/triggers/funciones SQL, que ya cubre `tests/rpc`.
  `tests/components/helpers/porEtiqueta.ts` resuelve un campo por el texto
  de su `<label>` vecino porque los formularios de la app no asocian
  `<label>` con `<select>`/`<input>` vía `htmlFor`/`id` (`getByLabelText` no
  sirve aquí) — deuda de accesibilidad menor detectada de rebote al escribir
  estos tests, sin corregir en esta rama por quedar fuera de su alcance.
  Cubiertos, de los 30 Client Components existentes, los 7 de mayor
  historial de bugs/complejidad de estado (31 tests):
  `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx` y
  `FilaHorarioEquipo.tsx` (incluida una regresión explícita del bug #84 y
  del guardado-antes-de-preguntar de la primera versión del mecanismo de
  #71/#79 — verificado que el test falla si se rompe la comprobación,
  restaurada después), `app/admin/horarios/ModalConflictoEntrenadorHabitual.tsx`,
  `app/entrenador/cuadrante/BotonCancelarCuadrante.tsx` y
  `BotonDeshacerCuadrante.tsx`, `app/entrenador/incidencia/nueva/FormularioIncidencia.tsx`
  y `app/entrenador/BotonDeshacerCancelacion.tsx` — este último añadido tras
  la comprobación final de la propia historia, al detectar que era uno de
  los criterios de aceptación literales de la issue #68 (que la fase 1
  inicial había cubierto solo con su componente hermano
  `BotonDeshacerCuadrante.tsx`, sin llegar a este). Nota sobre ese criterio:
  la issue #68, redactada sin acceso al repositorio, describía un
  comportamiento de "hueco libre"/"hueco ocupado" dentro del propio botón —
  esa decisión la toma en realidad el Server Component padre
  (`app/entrenador/page.tsx`, fuera del alcance de esta capa de tests), así
  que el test cubre el comportamiento real del componente (motivo
  obligatorio, RPC, notificación) en vez del descrito literalmente.
  Verificado con `npx tsc --noEmit` (sin errores) y `npm run lint` (mismos
  153 problemas preexistentes en esta rama — 142 errores, 11 warnings —,
  ninguno nuevo) y con la suite completa (`npx vitest run`, ambos proyectos)
  en verde. Sin cambios en `docs/schema.sql` ni en ningún script de
  `supabase/` — historia puramente de infraestructura de tests, no toca
  base de datos. Archivos: `vitest.config.mts`, `package.json`,
  `tests/components/*` (nuevo), `docs/ARCHITECTURE.md`,
  `docs/CURRENT_STATE.md`.

  **Fase 2, fuera de esta rama (alcance decidido explícitamente por Oiane al
  no ser viable cubrir los 30 componentes de una sola vez):** los 23
  Client Components restantes, repartidos en 7 sub-historias ya creadas
  como sub-issues de la #68 y en la columna "Ready" del proyecto "Voleibol
  App" — issues #121 (autenticación: login/recuperación/restablecimiento),
  #122 (`PantallaSesion.tsx`, 607 líneas, sola por su tamaño), #123
  (entrenamiento puntual: crear y borrar), #124 (CRUD de equipos), #125
  (CRUD de pabellones y canchas), #126 (horarios en vista plana +
  importación CSV) y #127 (entrenadores, incidencias y botones de cierre de
  sesión). Impacto bajo/medio: ningún bug conocido sin cubrir hoy en esos
  23 componentes, el valor es reducir la dependencia de la verificación
  manual en navegador para la próxima vez que se toque uno de ellos.

- **[Implementado en `techdebt/67-revisar-documentado`] Documentar el flujo de
  tests como paso obligatorio antes de desplegar ([Tech Debt] 8, issue #67).**
  Cierra el 4º y último criterio de aceptación de la issue #59 (los otros
  tres ya cumplidos por las subtareas #60-#65, sin entrada propia en este
  documento, y por la entrada de la issue #66 justo debajo): la ejecución de
  tests ya era
  obligatoria en la práctica (histórico de bugs #105, #80, #86, #8...), pero
  el procedimiento solo estaba escrito en `CLAUDE.md` (instrucciones para
  Claude Code), no en la documentación de dominio del proyecto. Añadida la
  sección "Antes de desplegar un cambio de esquema" al principio de
  `docs/DATABASE.md`, con el procedimiento **real** ya seguido (sincronizar
  con `npm run db:sync`, escribir el SQL como script suelto en `supabase/`,
  probar en local con `npx vitest run`, PR con CI, aplicar a mano en el SQL
  Editor de Producción tras fusionar, actualizar `docs/schema.sql` a mano) —
  no el texto que proponía el propio issue #67 (`supabase migration new` +
  `supabase db push`), que no coincide con cómo se despliega realmente en
  este repositorio (una única migración `remote_schema` en
  `supabase/migrations/`, nunca una migración por cambio). Sin
  `CONTRIBUTING.md` en el repositorio — el issue no pedía crearlo solo para
  esto. **La issue #59 queda con sus 4 criterios de aceptación cumplidos.**
  Sin cambios en base de datos ni en el código de la aplicación. Archivos:
  `docs/DATABASE.md`.

- **[Implementado en `techdebt/66-ci-github-actions`] Integración continua con
  GitHub Actions ([Tech Debt] 7, issue #66).** El repositorio no tenía ningún
  workflow de CI: la suite de tests (`npx vitest run`) solo se ejecutaba a
  mano en local contra Supabase local, sin ninguna comprobación automática al
  hacer push o abrir una PR contra `main` — el cuarto criterio de aceptación
  de la issue #59 dependía de que alguien se acordara de correr los tests.
  Añadido `.github/workflows/tests.yml`: en cada `push`/`pull_request` a
  `main`, instala dependencias (`npm ci`), instala la CLI de Supabase
  (`supabase/setup-cli@v1`), levanta Supabase local (`npx supabase start`,
  que aplica migraciones y seed automáticamente sobre un volumen Docker
  nuevo) y corre `npm run test`, usando los secrets de repositorio
  `SUPABASE_LOCAL_ANON_KEY`/`SUPABASE_LOCAL_SERVICE_ROLE_KEY` que
  `tests/setup/config.ts` ya exigía por variable de entorno. De paso, se
  añadió `snippets` a `supabase/.gitignore`: Supabase Studio guarda ahí de
  forma automática cada consulta suelta ejecutada en su SQL Editor
  ("Untitled query ...sql"), sin relación con el esquema versionado en
  `docs/schema.sql` ni con las migraciones. Sin cambios en base de datos ni
  en el código de la aplicación.

  **Corrección tras la PR de verificación (`techdebt/66-verificar-workflow-automatico`):
  el workflow se disparaba solo, pero el job terminaba en rojo siempre,
  para cualquier PR.** Causa: `node-version: '20'` en `tests.yml` (tal cual
  la plantilla original de la issue #66) no cumple el mínimo que exige la
  versión instalada de `@supabase/supabase-js`/`@supabase/realtime-js` —
  cualquier `createClient()` (usado por `tests/setup/seedUsuarios.ts`, entre
  otros) inicializa un `RealtimeClient` que necesita el `WebSocket` nativo
  de Node, disponible solo desde **Node 22+**; en Node 20 lanza `Error:
  Node.js detected but native WebSocket not found`, sin llegar a ejecutar
  ningún test (en local no se detectaba porque la máquina de Oiane ya usa
  Node v24). Corregido subiendo `node-version` a `'24'` (misma versión que
  el entorno de desarrollo local, para minimizar cualquier otra diferencia
  de entorno además de esta). Archivos:
  `.github/workflows/tests.yml`.

  **Segundo fallo intermitente detectado al probar el flujo manualmente
  (a petición de Oiane, antes de fusionar): "Failed to resolve latest
  Supabase CLI release: rate limit exceeded" en el paso "Instalar la CLI de
  Supabase".** `supabase/setup-cli@v1` con `version: latest` resuelve la
  última versión contra la API de GitHub, sujeta al límite de 60
  peticiones/hora sin autenticar — límite que en runners de GitHub Actions
  se comparte por IP entre jobs de muchos repositorios ajenos, así que puede
  saltar sin que este repositorio haya hecho un uso excesivo. (Revisando el
  código fuente de la action: la rama `main` de `supabase/setup-cli` ya
  resuelve la versión contra el registro de **npm** en vez de la API de
  GitHub, precisamente para evitar este problema, pero ese cambio todavía no
  se ha publicado bajo el tag `v1` que usamos.) Un reintento del mismo run
  (`gh run rerun`) pasó en verde sin tocar nada, confirmando que era
  puntual. Corregido de raíz fijando `version: '2.116.0'` (la misma que
  `devDependencies` de `package.json`) en vez de `latest`: con una versión
  concreta la action no necesita resolver "la última", evitando el punto de
  fallo por completo y dejando además CI y local con la misma versión de
  CLI. Archivos: `.github/workflows/tests.yml`.

  **Pendiente, fuera de esta rama:** la issue #66 pedía además activar la
  protección de la rama `main` en GitHub ("Require status checks to pass
  before merging") para que un test en rojo bloquee la fusión de verdad —
  hoy el check solo se ve en rojo/verde en la pestaña Actions/PR, pero nada
  impide fusionar igualmente desde la interfaz. Comprobado directamente
  contra la API de GitHub: `oianer/voleibol-app` es un repositorio
  **privado**, y GitHub exige plan **Pro/Team** para poder configurar
  branch protection en un repo privado (`GET
  /repos/.../branches/main/protection` devuelve 403 "Upgrade to GitHub Pro
  or make this repository public"). La única vía gratuita sería pasar el
  repositorio a público, lo cual no encaja con el requisito del proyecto de
  usar solo recursos gratuitos sin exponer datos/lógica del club — queda
  pendiente de decisión de Oiane, no es un olvido de esta historia. Archivos:
  `.github/workflows/tests.yml` (nuevo), `supabase/.gitignore`.

- **Renombrar `horarios_recurrentes` / `horario_recurrente_id` a "planificado"
  en el modelo de datos.**
  Descripción: la feature #18 cambió la terminología visible en el front de
  "recurrente" a "planificado" (admin y entrenador), pero deliberadamente no
  tocó el modelo de datos — así lo pedía el propio criterio de aceptación de
  esa feature. Queda una divergencia consciente entre lo que ve el usuario
  ("planificado") y el nombre real en base de datos (`recurrente`), que debe
  cerrarse en una tarea propia para no confundir a quien lea el esquema en el
  futuro.
  Por qué se pospuso: el radio de impacto es mucho mayor que un cambio de
  texto — toca prácticamente todas las funciones SQL del esquema (no una
  tabla aislada), y el despliegue en Supabase es manual (pegar script en el
  SQL Editor, sin rollback automático). Conviene aislarlo en su propia
  rama/PR, probarlo a fondo, y poder revertirlo sin arrastrar cambios de UI
  no relacionados.
  Objetos a renombrar: tabla `horarios_recurrentes` → `horarios_planificados`;
  columna `sesiones.horario_recurrente_id` → `horario_planificado_id`; función
  `borrar_horario_recurrente()` → `borrar_horario_planificado()`; revisar tras
  el rename si la restricción única `(horario_recurrente_id, fecha_hora)` de
  `sesiones` conserva un nombre autogenerado con el nombre antiguo.
  Funciones SQL que referencian el nombre actual y deben recrearse en el
  mismo script (el `ALTER TABLE/COLUMN RENAME` de Postgres actualiza las
  políticas RLS y triggers automáticamente, pero no el texto SQL dentro de
  los cuerpos de función, que hay que tocar a mano):
  `crear_entrenamiento_puntual` (todas las versiones activas),
  `comprobar_conflicto_horario`, `comprobar_conflicto_al_generar_sesion()`
  (función de trigger, incluida su condición `WHEN`),
  `sesion_sigue_en_conflicto`, `borrar_horario_recurrente` (además de
  renombrarla), `estadisticas_entrenadores` (lee `horarios_recurrentes` para
  calcular "sesiones esperadas").
  Archivos de frontend que referencian el nombre literal de tabla/columna/RPC
  y deben actualizarse en la misma tarea: `lib/generarSesiones.ts`,
  `app/admin/horarios/page.tsx`, `app/admin/horarios/FilaHorario.tsx`,
  `app/admin/horarios/FormularioHorario.tsx`, `app/admin/equipos/[id]/page.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`,
  `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx`,
  `app/admin/cuadrante/page.tsx`, `app/entrenador/cuadrante/page.tsx`,
  `app/entrenador/page.tsx`, `app/entrenador/puntual/page.tsx`,
  `app/api/importar-horarios/route.ts`, `app/api/exportar-horarios/route.ts`.
  Enfoque recomendado: un único script SQL idempotente con
  `ALTER TABLE horarios_recurrentes RENAME TO horarios_planificados`,
  `ALTER TABLE sesiones RENAME COLUMN horario_recurrente_id TO
  horario_planificado_id`, y `ALTER FUNCTION ... RENAME TO ...` para la RPC,
  seguido de `CREATE OR REPLACE FUNCTION` de cada función listada arriba con
  el nuevo nombre de tabla/columna en su cuerpo, y por último una pasada de
  frontend que actualice cada `.from('horarios_recurrentes')`,
  `.select('horario_recurrente_id')`/`.eq('horario_recurrente_id', ...)` y
  `supabase.rpc('borrar_horario_recurrente', ...)` de los archivos listados.
  Archivos afectados: `docs/schema.sql`, nuevo script en `supabase/`, y todos
  los ficheros de frontend listados arriba.
  Dificultad: 4/5 (muchos puntos de contacto, aunque cada uno es mecánico).
  Impacto: bajo/nulo a nivel funcional (cambio de nombre interno, no de
  comportamiento) — el valor es solo consistencia y mantenibilidad del
  esquema.

## Bugs

- **[Corregido en `bugfix/105-guard-permisos-null-auth-uid`] El guard de
  permisos de varias RPC `SECURITY DEFINER` se saltaba cuando
  `entrenador_real_id`/`entrenador_asignado_id`/`entrenador_habitual_id`
  eran `NULL` (issue #105).** Detectado depurando por qué fallaba el test
  `tests/rpc/cancelarEntrenamiento.test.ts` ("un entrenador sin relación con
  el equipo NO puede cancelarla"). Causa: `cancelar_entrenamiento()`,
  `deshacer_cancelacion_entrenamiento()`, `cancelar_ocurrencia_horario()`,
  `deshacer_cancelacion_ocurrencia()`, `actualizar_balones_automatico()` y
  `reasignar_sesion()` comprobaban el permiso con una condición del tipo
  `es_admin() or v_columna = auth.uid() or ... or v_puede_cancelar` dentro
  de un `IF NOT (...) THEN RAISE EXCEPTION`. Cuando `v_columna`
  (`entrenador_real_id`, `entrenador_asignado_id` o
  `entrenador_habitual_id`) era `NULL` — caso habitual de una sesión
  "pendiente" recién creada o de una ocurrencia sin asignación explícita,
  no un caso excepcional — la comparación `NULL = auth.uid()` daba `NULL`
  en vez de `false` (lógica de tres valores de SQL); el `OR` de varios
  términos donde alguno es `NULL` y ninguno es `true` da `NULL`, no `false`,
  y `NOT NULL` sigue siendo `NULL`. PL/pgSQL trata una condición `NULL` en
  un `IF` igual que `false`: el `raise exception` que debía bloquear la
  operación nunca se ejecutaba. Cualquier entrenador autenticado sin
  relación real con el equipo podía cancelar, deshacer la cancelación,
  reasignar o actualizar balones de una sesión/ocurrencia ajena, siempre que
  esta no tuviera aún entrenador real/asignado/habitual — sin quedar
  reflejado ningún intento fallido. `puede_reportar_incidencia()` tenía el
  mismo patrón pero con el efecto contrario (devolvía `NULL` en vez de
  `true`/`false`, lo que el `WITH CHECK` que la usa trata como `false`:
  denegaba de más en vez de conceder de más — no era una brecha de
  seguridad, pero sí el mismo bug de fondo). Corregido envolviendo cada
  comparación potencialmente `NULL` con `auth.uid()` en `coalesce(...,
  false)`, en las 7 funciones — sin cambiar ningún criterio de permiso ya
  concedido (admin, principal/secundario del equipo, entrenador real,
  asignado o habitual, o entrenador del partido siguen teniendo exactamente
  el mismo acceso que antes; solo se corrige el caso en que esas columnas
  son `NULL`). Verificado con la suite completa de tests contra Supabase
  local (`npx vitest run`, 19/19 en verde, incluido el test que reproducía
  el fallo) tras aplicar el fix también a
  `supabase/migrations/20260904183437_remote_schema.sql` y ejecutar
  `supabase db reset`. Archivos: `docs/schema.sql`,
  `supabase/migrations/20260904183437_remote_schema.sql`,
  `supabase/coalesce_permisos_null_auth_uid.sql` (ejecutado en el SQL Editor
  del proyecto real de Supabase).

  **Ampliación de cobertura de regresión, tras revisar `tests/rpc`:** de las
  7 funciones corregidas, solo `cancelar_entrenamiento()` tenía un test que
  de verdad ejercitaba el caso `NULL` (fue el que detectó el bug); el test
  "sin relación" ya existente de `reasignar_sesion()` usaba una sesión con
  `entrenador_asignado_id`/`entrenador_real_id` ya rellenos, así que nunca
  lo habría detectado, y las otras 5 funciones no tenían ningún test.
  Añadidos `tests/rpc/actualizarBalonesAutomatico.test.ts`,
  `tests/rpc/cancelarOcurrenciaHorario.test.ts`,
  `tests/rpc/deshacerCancelacionEntrenamiento.test.ts`,
  `tests/rpc/deshacerCancelacionOcurrencia.test.ts` y
  `tests/rpc/puedeReportarIncidencia.test.ts` (cada uno con su propio caso
  de regresión NULL, además de los caminos de permiso ya concedido y las
  reglas de negocio propias de cada función), y un caso de regresión NULL
  nuevo en `tests/rpc/reasignarSesion.test.ts`. Suite completa verificada
  en verde 4 veces seguidas (43/43, 11 ficheros) para descartar
  inestabilidad por solapamiento de horario entre ficheros que comparten la
  cancha fija de `supabase/seed.sql` — los tests que ejercitan
  `sesion_sigue_en_conflicto()`/`comprobar_conflicto_horario()` usan cancha
  y fecha/hora propias en vez de la cancha fija con "ahora mismo", siguiendo
  el mismo criterio que ya usaban `crearEntrenamientoPuntual.test.ts` y
  `comprobarConflictoHorario.test.ts`.

- **[Implementado en `feature/99-info-emails`] Completar la información de
  horario en los emails de "hueco liberado" y "hueco ocupado" (issue #99).**
  Petición de Oiane: los emails automáticos que avisan de un hueco de
  entrenamiento libre (`notificarHuecoLiberado()`) o de que ya no lo está
  (`notificarHuecoOcupado()`, ambas en `lib/notificarIncidencia.ts`) solo
  mostraban equipo/categoría, pabellón · cancha, fecha y hora de inicio y
  motivo — sin día de la semana, hora de fin ni duración, obligando a abrir
  la app para valorar si interesaba aprovechar el hueco. Corregido con un
  helper nuevo, `formatearFechaHoraCompleta()`
  (`lib/notificarIncidencia.ts`), que a partir de `fechaHora` y una nueva
  `duracionMinutos` calcula el día de la semana (reutilizando
  `fechaHoyEnZonaClub()` de `lib/zonaHoraria.ts`, para no depender de la
  zona horaria del servidor), el rango "hora inicio–hora fin" y el texto de
  duración, sumando minutos reales sobre el `Date` de inicio en vez de
  aritmética de strings "HH:MM" — cruza la medianoche bien sin necesitar la
  función `duracionEnMinutos()` ya duplicada en otros 4 archivos por el bug
  #10. La nueva información sustituye la línea "Fecha y hora" existente en
  texto plano y HTML de ambos emails (con un badge de duración en HTML), sin
  tocar el resto del contenido (equipo, pabellón/cancha, motivo, texto de
  aprovechamiento del hueco) ni los otros 3 emails automáticos de la app.
  La duración (`duracionMinutos`) se enhebra como un campo nuevo del
  "contexto" que cada punto de cancelación/deshacer ya construía antes de
  llamar a `/api/notificar-hueco-liberado` / `/api/notificar-hueco-ocupado`
  (`app/entrenador/page.tsx`, `PantallaSesion.tsx`,
  `app/entrenador/cuadrante/page.tsx` y los botones
  `BotonCancelarCuadrante.tsx`/`BotonDeshacerCuadrante.tsx`/
  `BotonDeshacerCancelacion.tsx`), añadiendo `duracion_minutos` a las
  consultas de `sesiones` que aún no lo pedían
  (`lib/generarSesiones.ts`, `app/entrenador/sesion/[id]/page.tsx`,
  la consulta de "sesiones como segundo entrenador" en
  `app/entrenador/page.tsx`). En `app/entrenador/cuadrante/page.tsx`, cuando
  la ocurrencia ya tiene sesión materializada, la duración para el email usa
  `sesiones.duracion_minutos` (criterio de aceptación explícito — refleja la
  duración real de ese día, que puede diferir de la habitual del horario si
  este se editó después, patrón de snapshot ya usado en el resto de la
  app); si aún no hay sesión generada, usa
  `horarios_recurrentes.duracion_minutos` — para esto se añadió
  `duracion_minutos` a la consulta de sesiones materializadas de esa página,
  que antes no la pedía. Sin cambios en `docs/schema.sql` ni en ningún
  script de `supabase/` — ambas columnas ya existían. Verificado con `npx
  tsc --noEmit` (sin errores) y `npm run lint` (mismos 150 problemas
  preexistentes — 140 errores, 10 warnings —, ninguno nuevo), y por Oiane en
  el navegador con un entrenamiento real que cruza la medianoche — confirmado
  correcto. Archivos: `lib/notificarIncidencia.ts`,
  `app/api/notificar-hueco-liberado/route.ts`,
  `app/api/notificar-hueco-ocupado/route.ts`,
  `app/entrenador/cuadrante/BotonCancelarCuadrante.tsx`,
  `app/entrenador/cuadrante/BotonDeshacerCuadrante.tsx`,
  `app/entrenador/BotonDeshacerCancelacion.tsx`,
  `app/entrenador/cuadrante/page.tsx`, `app/entrenador/page.tsx`,
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`,
  `app/entrenador/sesion/[id]/page.tsx`, `lib/generarSesiones.ts`.

- **[Implementado en `feature/8-bloqueo-entrenador-inactivo`] Bloquear el
  acceso de un entrenador inactivo — login y restablecimiento de contraseña
  indistinguibles de una cuenta inexistente (issue #8).** Petición de Oiane: hasta esta historia,
  `perfiles.activo` no afectaba en nada al acceso — un entrenador dado de
  baja (`activo = false`) conservaba todos sus permisos mientras tuviera
  sesión abierta, y podía volver a entrar con su contraseña sin ninguna
  restricción; su único efecto real era quedar fuera de
  `entrenadores_activos()` y de dos de los emails automáticos. Corregido
  bloqueando el acceso por los cuatro caminos posibles, de forma
  indistinguible desde fuera de un email que nunca ha existido (para que
  nadie pueda usar la dirección de un entrenador desactivado para atacarle o
  para deducir que ya no trabaja en el club):
  - **Login** (`app/login/page.tsx`): tras `signInWithPassword` correcto, se
    comprueba `activo` del propio perfil (permitido por la policy RLS
    `id = auth.uid()`); si es `false`, se cierra la sesión y se muestra
    exactamente el mismo mensaje que ante una contraseña incorrecta
    ("Email o contraseña incorrectos.").
  - **`proxy.ts`**: además de refrescar la sesión, comprueba `activo` en
    cada petición a una ruta **protegida** (deliberadamente no en las
    públicas — `/login`, `/recuperar-contrasena` y `/restablecer-contrasena`
    ya hacen su propia comprobación con su propio mensaje; cerrar la sesión
    ya desde el proxy les rompería el flujo, en particular la sesión
    temporal que usa `/restablecer-contrasena`); si el usuario autenticado
    está inactivo, cierra sesión y redirige a `/login` exactamente igual que
    a un no autenticado.
  - **Recuperar contraseña** (`app/recuperar-contrasena/page.tsx`): antes de
    llamar a `resetPasswordForEmail`, se llama a la nueva ruta
    `/api/auth/comprobar-acceso`; si el email pertenece a un perfil inactivo
    no se envía el correo, pero la pantalla muestra el mismo mensaje de
    éxito genérico que para cualquier otro email (incluido uno que no existe
    — ese caso no cambia).
  - **Restablecer contraseña** (`app/restablecer-contrasena/page.tsx`): antes
    de `updateUser`, se comprueba `activo` del propio perfil con la sesión
    temporal que concede el enlace (igual mecanismo que login); si está
    inactivo, se cierra la sesión y se reutiliza el mismo mensaje de error ya
    existente ("el enlace puede haber caducado…"), sin permitir fijar la
    contraseña.

  **Auditoría:** cada intento bloqueado en login o en recuperación de
  contraseña queda registrado en la tabla nueva
  `historial_intentos_acceso_bloqueado` (email, `perfil_id`, `tipo` —
  `login`|`recuperacion_contrasena` —, fecha/hora). Fuera de alcance
  explícito de la propia issue: no hay pantalla de admin para consultarla
  (tabla de solo escritura desde la app, igual que `historial_balones` — se
  consulta directamente en Supabase), no hay límite de intentos ni bloqueo
  temporal por IP (rate limiting), y no cambia el toggle activar/desactivar
  ya existente en `admin/entrenadores`.

  **Decisión de mecanismo, explícita en el issue y confirmada con Oiane
  antes de implementar:** la comprobación por email sin sesión (necesaria en
  recuperación, donde la RLS de `perfiles` no deja consultar el perfil de
  otra persona) se resuelve con una ruta API propia usando
  `SUPABASE_SERVICE_ROLE_KEY` (`app/api/auth/comprobar-acceso`, mismo patrón
  que ya usa `app/api/entrenadores` para invitar), **no** con una función SQL
  `SECURITY DEFINER` nueva — de cara a la intención de Oiane de reducir a
  futuro el acoplamiento a RLS/Postgres. Por coherencia, el insert de
  auditoría del intento de login (que si necesita sesión ya abierta, aunque
  sea de un perfil inactivo, para saber quién es) se resolvió con el mismo
  mecanismo — una segunda ruta API con service role
  (`app/api/auth/registrar-intento-login-bloqueado`) — en vez de mezclarlo
  con una función `SECURITY DEFINER` sueltas para ese único caso; así toda
  la tabla nueva se escribe por un único mecanismo (rutas API), sin policy
  de INSERT para el cliente.

  Script `supabase/historial_intentos_acceso_bloqueado.sql` ya ejecutado por
  Oiane en el proyecto real de Supabase.

  **Corrección tras probar en producción: el botón de "Resetear contraseña"
  se quedaba colgado en "Enviando…" para cualquier email (no solo el
  inactivo), y el intento de login bloqueado no llegaba a auditarse.**
  Oiane probó con un usuario real desactivado: el login se bloqueó bien
  (mismo mensaje genérico), pero pedir un enlace de recuperación dejaba el
  botón colgado indefinidamente. Causa: `proxy.ts` intercepta toda petición
  sin sesión que no esté en `RUTAS_PUBLICAS`, **incluidas las rutas API** —
  y `/api/auth/comprobar-acceso` no estaba en esa lista. Como quien pide
  recuperar contraseña nunca tiene sesión, el `fetch()` de
  `recuperar-contrasena/page.tsx` a esa ruta era redirigido a `/login` antes
  de ejecutarse, devolviendo HTML donde el cliente esperaba JSON;
  `await respuesta.json()` lanzaba una excepción sin capturar y el código
  nunca llegaba a `setEnviando(false)`. Afectaba a cualquier email (activo,
  inactivo o inexistente), no solo al desactivado — probablemente
  invisible hasta esta prueba porque solo se había probado con la cuenta
  inactiva. Además, precisamente por tratarse de un perfil inactivo, el
  propio chequeo de `activo` del proxy interceptaba también la petición a
  `/api/auth/registrar-intento-login-bloqueado` (con sesión todavía viva en
  ese instante) y la redirigía a `/login` con `signOut()` antes de que la
  ruta llegara a insertar el registro — el login se bloqueaba
  correctamente, pero el intento nunca quedaba auditado en
  `historial_intentos_acceso_bloqueado`, incumpliendo ese criterio de
  aceptación sin que se notara en la UI. Corregido añadiendo
  `/api/auth/comprobar-acceso` a `RUTAS_PUBLICAS` (necesita responder sin
  sesión) y eximiendo `/api/auth/registrar-intento-login-bloqueado` del
  chequeo de `activo` del proxy con una lista nueva,
  `RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO` (sigue exigiendo sesión — solo se salta
  el cierre automático — para que la ruta pueda insertar el registro antes
  de que el propio cliente cierre sesión). De camino, se envolvió el
  `fetch` de `recuperar-contrasena/page.tsx` en `try/catch/finally`: si la
  comprobación falla por cualquier motivo (red, futuro cambio en la ruta),
  se trata como "no bloqueado" y se sigue con el envío normal, sin colgar
  nunca el botón ni cambiar el mensaje — la propia `/restablecer-contrasena`
  vuelve a comprobar `activo` antes de fijar la contraseña, así que la
  indistinguibilidad no depende solo de este paso. Verificado con
  `npx tsc --noEmit` (sin errores) y `npm run lint` (mismos 150 problemas
  preexistentes, ninguno nuevo), y por Oiane en el navegador contra el
  proyecto real con el usuario ya desactivado (login, recuperación y
  restablecimiento) — confirmado correcto. Archivos: `docs/schema.sql`,
  `supabase/historial_intentos_acceso_bloqueado.sql` (nuevo, ya ejecutado),
  `app/login/page.tsx`, `app/recuperar-contrasena/page.tsx`,
  `app/restablecer-contrasena/page.tsx`, `proxy.ts`,
  `app/api/auth/comprobar-acceso/route.ts` (nuevo),
  `app/api/auth/registrar-intento-login-bloqueado/route.ts` (nuevo).

- **[Implementado en `feature/92-direcciones-cco`] Enviar en copia oculta
  (CCO) los correos con más de un destinatario (issue #92).** Petición de
  Oiane: cuando un correo automático del club se envía a varias personas a
  la vez, ninguna dirección debe quedar visible para el resto — protege la
  privacidad del email de entrenadores y admins. Verificado contra el código
  real de `lib/notificarIncidencia.ts` (la issue se redactó sin acceso al
  repositorio): las 5 funciones de envío (`notificarIncidencia()`,
  `notificarConflictoResuelto()`, `notificarCambioEntrenadorSesion()`,
  `notificarHuecoLiberado()`, `notificarHuecoOcupado()`) construían el campo
  `to` de `sendMail()` siempre con `destinatarios.join(',')` (o una única
  dirección), sin usar nunca `cc` ni `bcc`. Corregido con un helper nuevo,
  `destinatariosParaEnvio(direcciones)`: con 1 destinatario devuelve `{ to:
  direccion }` (igual que antes); con 2 o más, `{ bcc: direcciones.join(',')
  }` y el campo `to` queda vacío — decisión confirmada por Oiane, un correo
  con "Para" vacío y solo CCO es válido (mismo comportamiento que permite
  Gmail). Aplicado sin excepción a las 5 funciones, incluida
  `notificarCambioEntrenadorSesion()` aunque hoy nunca tenga más de un
  destinatario (alcance explícito de la issue, por si su lógica de
  destinatarios cambia en el futuro). Ninguna función que ya cortaba antes
  de enviar por no tener destinatarios ("no hay administradores/entrenadores
  a los que avisar") cambia ese comportamiento. Sin cambios de contenido,
  asunto ni remitente de ningún correo, ni en `docs/schema.sql` ni en ningún
  script de `supabase/` — cambio acotado a `lib/notificarIncidencia.ts`, las
  rutas API (`app/api/notificar-*/route.ts`) siguen delegando todo en ese
  módulo sin tocarlo. Verificado con `npx tsc --noEmit` (sin errores) y
  `npm run lint` (mismos 150 problemas preexistentes — 140 errores, 10
  warnings —, ninguno nuevo). Archivos: `lib/notificarIncidencia.ts`.

- **[Implementado en `feature/82-renombrar-app`] Renombrar la aplicación de
  "Gestión de balones" a "Gestión Club" en todo el texto visible (issue
  #82).** Motivo (Oiane): la app ya no gestiona solo balones, sino el club
  en su conjunto, y el nombre anterior transmitía un alcance más reducido
  del real. Búsqueda case-insensitive de "gestión de balones" y variantes
  en todo el repositorio (código + documentación) para localizar cada
  aparición, siguiendo el mismo criterio ya usado en el cambio de
  terminología "recurrente"→"planificado" (deuda técnica de más abajo en
  este mismo documento): cambio exclusivamente de texto, sin tocar
  `schema.sql`, `package.json`, nombre de repositorio, rutas de archivo ni
  nombres de componente. Cambiado en: cabecera de administrador
  (`app/admin/layout.tsx`), título de pestaña/metadata (`app/layout.tsx`), y
  los títulos de `README.md`, `docs/PROJECT_HISTORY.md` y
  `docs/CURRENT_STATE.md`. El remitente de los 5 emails automáticos
  (`lib/notificarIncidencia.ts`) usa en cambio "**Gestión CV Collado
  Villalba**" en vez de "Gestión Club" — a petición explícita de Oiane, tras
  probar el primer cambio, para que coincida con el nombre de remitente que
  ya muestra la interfaz web de Gmail al enviar desde esa cuenta. En la
  pantalla de login (`app/login/page.tsx`) el subtítulo con el nombre de la
  app ("Gestión Club — accede con tu email y contraseña") se **retiró
  directamente** en vez de renombrarse, también a petición explícita de
  Oiane tras probar el primer cambio: quien llega al login ya sabe para qué
  es la aplicación, y sobra ese texto. No se tocó ningún
  texto relativo al inventario de balones como funcionalidad ("balones
  perdidos/recibidos", "V4000"/"V5000", "Gestión de pabellones"), ni el
  nombre del CSV exportado desde `/admin/horarios`
  (`horarios_planificados_<fecha>.csv`), que ya no contenía "Gestión de
  balones". **Desviación consciente de un criterio de aceptación de la
  propia issue**, decidida explícitamente por Oiane: la cabecera de
  `/entrenador` (`app/entrenador/layout.tsx`) no muestra ni ha mostrado
  nunca el nombre de la aplicación (solo "Club Voleibol · Collado
  Villalba"), a diferencia de la de admin ("Gestión Club · Admin") — la
  issue, redactada sin acceso al repositorio, asumía que ya aparecía ahí
  para poder sustituirlo. Se dejó tal cual en vez de añadir un elemento
  nuevo a una cabecera sujeta a la norma de responsive estricto de
  `app/entrenador/*` (ver `docs/PROJECT_HISTORY.md`, sección 7). Queda
  anotado aquí como posible mejora futura si se quiere igualar visualmente
  con la cabecera de admin. Verificado con `npx tsc --noEmit` (sin errores)
  y `npm run lint` (mismos 150 problemas preexistentes — 140 errores, 10
  warnings —, ninguno nuevo en los archivos tocados). Archivos:
  `app/login/page.tsx`, `app/admin/layout.tsx`, `app/layout.tsx`,
  `lib/notificarIncidencia.ts`, `README.md`, `docs/PROJECT_HISTORY.md`,
  `docs/CURRENT_STATE.md`.

- **[Corregido en `bugfix/80-cancelar-entreno-cuadrante`] El entrenador
  temporal no veía el botón "Cancelar"/"Deshacer" de su propia entrada en
  `/entrenador/cuadrante` (issue #80).** Reportado por el usuario: un
  entrenador que aparece en el cuadrante como "Entrenador temporal" de una
  entrada — `sesiones.entrenador_real_id` (sesión ya materializada, incluido
  un puntual que él mismo creó para un equipo ajeno) o
  `horarios_recurrentes.entrenador_habitual_id` (ocurrencia futura sin
  sesión aún) distinto del principal/secundario oficial del equipo — veía su
  etiqueta de rol correcta pero ningún botón de acción sobre esa entrada, a
  diferencia de si entraba a la misma sesión desde "Tus entrenamientos de
  hoy" o `/entrenador/sesion/[id]`. Causa con dos caras: (1)
  `app/entrenador/cuadrante/page.tsx` calculaba `puedeActuar` comparando
  `usuarioId` solo contra `equipo.entrenador_principal_id`/
  `entrenador_secundario_id`, nunca contra el entrenador real de la entrada
  (el mismo id ya usado para calcular `entrenadorRol` vía
  `lib/rolEntrenador.ts`) — puramente de frontend para una sesión ya
  materializada, cuyas RPC (`cancelar_entrenamiento()`,
  `deshacer_cancelacion_entrenamiento()`) ya incluían
  `entrenador_real_id`/`entrenador_asignado_id = auth.uid()` desde la
  feature #4; (2) para una ocurrencia futura de un horario planificado sin
  sesión generada todavía, el fallo era más profundo — `cancelar_ocurrencia_horario()`
  y `deshacer_cancelacion_ocurrencia()` solo comprobaban `es_admin()` o
  principal/secundario del equipo, sin contemplar
  `horarios_recurrentes.entrenador_habitual_id`, así que ni ampliando el
  frontend se habría resuelto ese caso. Corregido añadiendo `entrenadorId`
  (el mismo valor que resuelve `entrenadorRol`) a cada entrada del
  cuadrante y comparándolo también en `puedeActuar`, y ampliando ambas RPC
  para aceptar también `entrenador_habitual_id = auth.uid()` — mismo
  criterio combinado que ya usan `cancelar_entrenamiento()`/
  `deshacer_cancelacion_entrenamiento()` para sesión materializada. El
  principal y el secundario del equipo conservan exactamente el mismo
  permiso que ya tenían. Un puntual creado por un tercero para un equipo
  ajeno no necesitó cambio de RPC: `crear_entrenamiento_puntual()` ya pone
  `entrenador_real_id = auth.uid()` al crearlo, así que
  `cancelar_entrenamiento()` ya lo aceptaba — solo le faltaba el botón.
  Verificado con `npx tsc --noEmit` (sin errores), `npm run lint` (mismo
  baseline preexistente de 150 problemas, ninguno nuevo) y una sesión de
  Playwright contra el proyecto real de Supabase (usuario de prueba
  `oruizmo+entrendani@gmail.com`): el botón "Deshacer" aparece
  correctamente sobre un puntual ajeno cancelado por ese entrenador, y no
  aparece sobre entradas que lleva un "Entrenador temporal" distinto — el
  permiso queda bien acotado, sin sobre-conceder acceso. No se encontró en
  los datos de prueba actuales una ocurrencia futura de horario planificado
  con `entrenador_habitual_id` de un tercero para ejercitar en vivo esa
  rama concreta de `cancelar_ocurrencia_horario()`/
  `deshacer_cancelacion_ocurrencia()`; esa parte se validó por revisión de
  código contra el mismo patrón ya probado en `cancelar_entrenamiento()`,
  y el usuario la probó manualmente antes de pedir el commit. Archivos:
  `app/entrenador/cuadrante/page.tsx`, `docs/schema.sql`,
  `supabase/permiso_entrenador_temporal_ocurrencia.sql` (nuevo — ya
  ejecutado en el proyecto real de Supabase).

- **[Corregido en `bugfix/86-orden-nombres-pista`] El selector de cancha no
  respetaba el orden alfabético/numérico de los nombres (issue #86).**
  Reportado por el usuario: en el pabellón "Benlliure", "Pista 2" aparecía
  antes que "Pista 1" en el selector "Cancha" al crear un horario
  planificado desde la ficha de equipo. Causa: la tabla `canchas`
  (`docs/schema.sql`) no tiene ninguna columna de orden explícito, y ninguna
  consulta ni función la ordena — todas las pantallas que embeben
  `canchas(id, nombre)` dentro de `pabellones` los devuelven en orden de
  creación en base de datos. El mismo patrón se repetía en todos los
  selectores de pabellón/cancha de la app, más dos agrupaciones visuales de
  cuadrante que ya ordenaban en cliente pero con `localeCompare` sin
  `numeric: true` (comparación de texto carácter a carácter, que pondría
  "Pista 10" antes que "Pista 2"). Corregido con un helper nuevo,
  `lib/ordenarCanchas.ts` (`ordenarCanchas()` / `ordenarPabellonesConCanchas()`,
  orden natural numérico vía `localeCompare('es', { numeric: true,
  sensitivity: 'base' })`), aplicado sin tocar `docs/schema.sql` ni RLS —
  varias pantallas hacen `.select()` directo del cliente, así que el
  criterio se aplica de forma consistente en cada punto de fetch en vez de
  en el esquema. Cubre los siete puntos de la checklist original de la
  issue (`app/admin/equipos/[id]/page.tsx`, `app/admin/horarios/page.tsx`,
  `app/admin/cuadrante/page.tsx` — selector/filtro y agrupación visual —,
  `app/entrenador/puntual/page.tsx`,
  `app/entrenador/incidencia/nueva/FormularioIncidencia.tsx`,
  `app/admin/pabellones/page.tsx`) más, a petición explícita del usuario
  fuera del alcance original de la issue, el mismo patrón en
  `app/entrenador/cuadrante/page.tsx` (selector/filtro y agrupación
  visual), que comparte exactamente la misma causa aunque no estaba en la
  checklist. Verificado con `npx tsc --noEmit` (sin errores) y `npm run
  lint` (mismos 150 problemas preexistentes — 140 errores, 10 warnings —,
  ninguno nuevo en los archivos tocados). Archivos: `lib/ordenarCanchas.ts`
  (nuevo), `app/admin/equipos/[id]/page.tsx`, `app/admin/horarios/page.tsx`,
  `app/admin/cuadrante/page.tsx`, `app/entrenador/cuadrante/page.tsx`,
  `app/entrenador/puntual/page.tsx`,
  `app/entrenador/incidencia/nueva/FormularioIncidencia.tsx`,
  `app/admin/pabellones/page.tsx`. Sin cambios en `docs/schema.sql` ni en
  ningún script de `supabase/`.

- **[Corregido en `bugfix/84-selector-cancha`] El selector de cancha no se
  rellenaba si se reseleccionaba el mismo pabellón (issue #84).** En los
  formularios de alta y edición de horario planificado de la ficha de
  equipo (`FormularioHorarioEquipo.tsx`, `FilaHorarioEquipo.tsx`), cuando el
  pabellón elegido tiene una sola cancha, esta se asigna automáticamente y
  el desplegable de cancha se oculta. Causa: el `onChange` del pabellón
  vaciaba `canchaId` incondicionalmente (`setCanchaId('')`), y el relleno
  automático dependía de un `useEffect` que solo se dispara cuando
  `pabellonId` cambia de valor — si el usuario reseleccionaba
  explícitamente el mismo pabellón ya elegido, React no detectaba cambio en
  la dependencia, el efecto no se re-ejecutaba, y `canchaId` quedaba vacío
  de forma invisible (el selector de cancha seguía oculto). Al intentar
  guardar, el formulario rechazaba el envío con el mensaje genérico
  "Completa día, hora de inicio, hora de fin, pabellón/cancha y
  entrenador."/"Completa todos los campos.", sin indicar que el problema
  era la cancha. Corregido resolviendo la cancha directamente en el
  `onChange` del pabellón (a partir de la lista de canchas del pabellón
  recién seleccionado) en vez de vaciar y depender del efecto — deja
  `canchaId` correcto en el mismo tick tanto si se reselecciona el mismo
  pabellón como si se cambia a otro. El `useEffect` se mantiene como red de
  seguridad adicional. Verificado con un arnés de test temporal (Vitest +
  React Testing Library, ver commit) que renderiza ambos componentes reales
  con Supabase mockeado: 3/3 tests en verde con el fix, y confirmado que
  fallan exactamente con el síntoma del issue si se revierte el fix
  (regresión real, no vacía). Sin cambios en `docs/schema.sql` ni en ningún
  script de `supabase/` — cambio puramente de estado en cliente. Archivos:
  `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`.

- **[Implementado en `feature/12-igualar-formato-horas`] Igualar la
  información de hora de fin y duración entre entrenamientos puntuales y
  planificados en los cuadrantes (issue #12).** Un entrenamiento puntual no
  mostraba la misma información de horario que uno planificado: en
  `/admin/cuadrante` y `/entrenador/cuadrante`, el planificado mostraba el
  rango completo "hora inicio–hora fin" mientras que el puntual solo
  mostraba la hora de inicio; además la duración en minutos ("X min") solo
  se mostraba en `/admin/cuadrante`, y únicamente para los planificados —
  `/entrenador/cuadrante` no la mostraba para ningún tipo. Causa en
  `/entrenador/cuadrante`: los puntuales se leen de la RPC
  `cuadrante_entrenamientos_puntuales()`, que no exponía
  `sesiones.duracion_minutos` — imprescindible para poder calcular tanto la
  hora de fin como la duración (recreada con `DROP FUNCTION` + `CREATE OR
  REPLACE` al cambiar el conjunto de columnas devuelto, mismo patrón que la
  ampliación de `entrenador_real_id` en el bug #71). En `/admin/cuadrante`
  los puntuales se leen directamente de `sesiones`, que sí tiene la columna,
  pero la consulta no la pedía. Corregido calculando `hora` (rango
  inicio–fin) y `duracionMin` para los puntuales exactamente igual que para
  los planificados en ambos cuadrantes, y añadiendo en
  `/entrenador/cuadrante` el badge "X min" bajo la hora (con el mismo estilo
  que ya usaba `/admin/cuadrante`) para ambos tipos, ya que no existía ahí
  para ninguno. De forma relacionada, en `FilaEntrenamientoPuntual.tsx`
  (ficha de equipo, `app/admin/equipos/[id]`) la duración de un puntual, que
  ya se mostraba pero entre paréntesis junto a la hora, pasa a mostrarse
  debajo del horario con el mismo estilo de badge — cambio puramente de
  presentación, el dato ya estaba disponible ahí. Verificado con `npx tsc
  --noEmit` (sin errores) y verificación visual del propio usuario en el
  navegador (incluida la vista móvil de `/entrenador/cuadrante`, sujeta a la
  norma de responsive estricto). Archivos: `docs/schema.sql`,
  `supabase/duracion_puntuales_cuadrante_entrenador.sql` (nuevo — ya
  ejecutado en el proyecto real de Supabase), `app/admin/cuadrante/page.tsx`,
  `app/entrenador/cuadrante/page.tsx`, `app/admin/equipos/[id]/page.tsx`,
  `app/admin/equipos/[id]/FilaEntrenamientoPuntual.tsx`.

  **Ampliación pedida por el usuario, fuera de los criterios de aceptación
  originales de la issue: coherencia visual también para los entrenamientos
  planificados en la ficha de equipo.** La duración de un horario
  planificado en `FilaHorarioEquipo.tsx`
  (`app/admin/equipos/[id]`) se mostraba, igual que le pasaba al puntual
  antes de esta feature, entre paréntesis junto a la hora
  (`{duracionMin} min`). Corregido con el mismo tratamiento ya aplicado a
  `FilaEntrenamientoPuntual.tsx`: la duración pasa a mostrarse en un badge
  debajo del horario, idéntico visualmente al que ya usan tanto los
  puntuales de la ficha de equipo como ambos cuadrantes. Cambio puramente de
  presentación, sin tocar `docs/schema.sql` ni ningún script de `supabase/`.
  Verificado con `npx tsc --noEmit` (sin errores). Archivos:
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`.

- **[Implementado en `bugfix/10-midnight-trainings`] Entrenamientos que
  cruzan la medianoche no se podían registrar (issue #10).** Reportado por
  el usuario: el club tiene entrenamientos, tanto planificados como
  puntuales, que empiezan tarde y terminan pasada la medianoche (p. ej.
  23:30–00:30), y la aplicación rechazaba el guardado con "la hora de fin
  debe ser posterior a la de inicio". Causa: en los cuatro sitios donde se
  introducen hora de inicio y hora de fin de un entrenamiento
  (`app/entrenador/puntual/page.tsx`,
  `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`,
  `app/api/importar-horarios/route.ts`), la duración se calculaba restando
  minutos-del-día en bruto (`aMinutos(horaFin) - aMinutos(horaInicio)`); si
  el entrenamiento cruza la medianoche esa resta sale negativa y se
  rechazaba como rango inválido. Corregido con `duracionEnMinutos()` (misma
  función duplicada en los cuatro archivos, mismo patrón que ya seguían
  `aMinutos`/`minutosAHora`): cuando la resta sale ≤ 0 se suman 24h en vez
  de rechazar, aritmética pura sobre las horas `HH:MM` introducidas por el
  usuario/CSV, sin depender en ningún momento de la hora ni la zona horaria
  del servidor. De paso, y por indicación explícita del usuario, se añadió
  un límite de duración de **3 horas** para un entrenamiento (con mensaje
  de error propio, distinto del de "hora de fin igual a la de inicio", que
  se sigue rechazando) — los partidos, sin interfaz construida todavía, no
  comparten este límite si en el futuro se implementan.

  **Criterio de aceptación de la propia issue, no solo permitir guardar:
  corregir también la detección de conflictos de horario en la misma
  cancha para que no deje pasar solapamientos reales una vez se permiten
  estos entrenamientos.** Revisando `docs/schema.sql` se confirmó que tres
  funciones `SECURITY DEFINER` (`comprobar_conflicto_horario()`,
  `crear_entrenamiento_puntual()`, `sesion_sigue_en_conflicto()`)
  contrastaban un horario recurrente contra una fecha comprobada exigiendo
  que su `dia_semana` coincidiera exactamente con el de esa fecha — un
  horario "lunes 23:30–00:30" era invisible para el chequeo de un
  entrenamiento puntual del martes a las 00:15, porque el chequeo solo
  miraba horarios con `dia_semana` = martes (falso negativo real, no
  hipotético). El chequeo contra `sesiones` ya materializadas no tenía este
  problema (usa aritmética de `timestamptz` real, que cruza la medianoche
  sin más), así que solo hacía falta corregir el contraste contra
  `horarios_recurrentes` no materializados. Corregido generalizando las tres
  funciones para comparar contra las ocurrencias de ayer, hoy y mañana
  (relativas a la fecha local comprobada) en vez de solo "hoy" — cubre tanto
  un horario tardío del día anterior que todavía no ha terminado como uno
  tempranero del día siguiente que empieza antes de que termine un horario
  tardío de hoy, en ambas direcciones (el que cruza la medianoche puede ser
  el que ya existía o el que se está creando/editando). Mismo problema y
  misma corrección en las comprobaciones de solape del lado cliente/API
  (`FormularioHorarioEquipo.tsx`, `FilaHorarioEquipo.tsx`,
  `importar-horarios/route.ts`, que comparan un horario recurrente nuevo o
  editado contra los ya existentes): se amplió la consulta para traer
  también los horarios del día anterior y del siguiente, y se sustituyó la
  comparación de minutos-del-mismo-día por `seSolapanHorarios()` (misma
  función duplicada en los tres archivos), que desplaza ±24h el horario del
  día adyacente antes de comparar. Verificado con `npx tsc --noEmit` (sin
  errores) y `npm run lint` (mismos 138 errores preexistentes, ninguno
  nuevo en los archivos tocados). Archivos: `docs/schema.sql`,
  `supabase/conflicto_horario_medianoche.sql` (nuevo — hay que ejecutarlo en
  el SQL Editor de Supabase), `app/entrenador/puntual/page.tsx`,
  `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`,
  `app/api/importar-horarios/route.ts`.

- **[Implementado en `feature/79-cambio-entrenador-habitual`] Cambiar el
  entrenador habitual de una planificación respetando una reasignación ya
  hecha para la sesión de hoy (issue #79).** Amplía el mecanismo del bug
  #71 (`comprobar_reasignacion_sesion_planificada_hoy()` /
  `sincronizar_entrenador_sesion_planificada_hoy()`). **Verificación previa
  (criterio bloqueante de la issue), hecha con datos reales contra el
  proyecto de Supabase antes de tocar código:** se confirmó que la versión
  anterior de ambas funciones, restringida a `estado = 'pendiente'`, era
  ciega a una sesión de hoy ya reasignada manualmente y puesta `en_curso`
  (el entrenador abre la pantalla de sesión antes de su hora real) — ni
  preguntaba (`comprobar_reasignacion_sesion_planificada_hoy()` devolvía
  vacío) ni sincronizaba (`sincronizar_entrenador_sesion_planificada_hoy()`
  no tocaba la sesión ni con `p_deshacer_reasignacion = true`), dejándola
  con el entrenador reasignado sin ningún aviso — reproducía exactamente el
  síntoma que había reportado el usuario en una prueba manual. Corregido
  ampliando ambas funciones a `estado IN ('pendiente', 'en_curso')` **y**
  `now() < fecha_hora` (una sesión ya iniciada en cualquier estado, o
  `cancelada`, se deja tal cual, sin aviso ni cambio — criterio explícito de
  la issue, no un descuido). Además, `comprobar_reasignacion_sesion_planificada_hoy()`
  ahora compara también contra el NUEVO `entrenador_habitual_id` que se va a
  guardar: si coincide con quien ya lleva la sesión de hoy (caso A), no
  devuelve fila y el cliente no pregunta — el cambio se aplica sin más. Si
  es un tercero distinto (caso B), sí devuelve fila y el cliente muestra un
  aviso de dos opciones ("solo para las siguientes" / "cambiar también esta
  sesión"). Ninguno de los dos casos escribe en `historial_reasignaciones`
  (decisión administrativa sobre la planificación, no una reasignación
  voluntaria). `sincronizar_entrenador_sesion_planificada_hoy()` cambió su
  tipo de retorno (de `void` a `TABLE`, recreada con `DROP FUNCTION` +
  `CREATE OR REPLACE`): cuando de verdad sustituye a un entrenador ya
  reasignado (caso B, "cambiar también esta sesión"), devuelve el contexto
  necesario para que el cliente dispare un email nuevo al entrenador
  saliente (`lib/notificarIncidencia.ts` → `notificarCambioEntrenadorSesion()`,
  ruta `/api/notificar-cambio-entrenador-sesion`, admin only) — en el caso A
  y en "solo para las siguientes" no se notifica a nadie. Verificado con
  `npx tsc --noEmit` y `npm run lint` (mismos 138 errores preexistentes que
  sin estos cambios, ninguno nuevo en los archivos tocados). Archivos:
  `docs/schema.sql`, `supabase/cambio_entrenador_habitual_sesion_hoy.sql`
  (nuevo — hay que ejecutarlo en el SQL Editor de Supabase),
  `lib/sincronizarEntrenadorHorario.ts`, `lib/notificarIncidencia.ts`,
  `app/api/notificar-cambio-entrenador-sesion/route.ts` (nuevo). Sin cambios
  en `app/admin/horarios/FilaHorario.tsx` ni
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`: ambos ya delegaban en
  `sincronizarEntrenadorSesionDeHoy()`, y el contexto para el email viaja
  entero en la respuesta de la RPC.

  **Corrección tras probar en producción: el aviso de conflicto solo daba
  dos opciones, sin una forma real de cancelar toda la operación.** El
  usuario probó el aviso de caso B (sesión de hoy ya reasignada a un
  tercero) y detectó que el `confirm()` nativo solo ofrecía "Aceptar"
  (cambiar también hoy) / "Cancelar" (solo futuros entrenamientos), sin dar
  opción a cancelar el cambio entero y pensárselo — porque la primera
  versión guardaba `horarios_recurrentes` con el nuevo entrenador **antes**
  de preguntar, así que no había ningún "cancelar" real posible en ese
  punto. Corregido moviendo la comprobación a **antes** de guardar: `comprobar_reasignacion_sesion_planificada_hoy()`
  cambia de firma (añade `p_nuevo_entrenador_habitual_id`, recreada con
  `DROP FUNCTION` + `CREATE OR REPLACE` al ser un cambio de parámetros, no
  solo de cuerpo) para recibir el candidato a nuevo entrenador como
  parámetro explícito en vez de leerlo de la tabla (que en ese momento
  todavía tendría el valor antiguo). En el cliente
  (`lib/sincronizarEntrenadorHorario.ts`), como el navegador no ofrece un
  `confirm()` de tres botones, se encadenan dos: el primero decide si la
  sesión de hoy cambia también; si se cancela, el segundo ofrece "solo
  futuros entrenamientos" o cancelar todo sin guardar nada. Los dos
  componentes que llaman a este flujo
  (`app/admin/horarios/FilaHorario.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`) ahora llaman primero a la
  nueva función `decidirCambioEntrenadorHorario()` y solo guardan el
  horario si la decisión es aplicar el cambio. Verificado con `npx tsc
  --noEmit` (sin errores) y `npm run lint` (mismos errores preexistentes,
  ninguno nuevo introducido en los archivos tocados — confirmado
  comparando contra el estado del branch antes de esta corrección).
  Archivos: `docs/schema.sql`,
  `supabase/cambio_entrenador_habitual_tres_opciones.sql` (nuevo — hay que
  ejecutarlo en el SQL Editor de Supabase, después del script anterior de
  esta misma feature), `lib/sincronizarEntrenadorHorario.ts`,
  `app/admin/horarios/FilaHorario.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`.

  **Corrección de UX tras probarlo en el navegador: sustituidos los dos
  `confirm()` encadenados por un modal propio de tres opciones, y "Cancelar"
  ahora vuelve a la vista normal en vez de dejar la fila en edición.** El
  usuario probó el aviso de caso B y encontró dos problemas: (1) encadenar
  dos `confirm()` nativos del navegador para simular tres opciones era
  "demasiado trabajo y texto" para decidir algo simple; (2) al elegir
  "cancelar" del todo, la fila se quedaba en modo edición (formulario
  abierto) en vez de volver a la vista normal de la ficha del equipo/lista
  de horarios. Corregido con un modal propio,
  `app/admin/horarios/ModalConflictoEntrenadorHabitual.tsx` (reutilizado
  desde `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`, mismo patrón de
  reutilización cruzada de carpetas que ya usa `BotonCancelarCuadrante.tsx`):
  tres botones visibles a la vez ("Cambiar también esta sesión" / "Solo
  futuros entrenamientos" / "Cancelar"), diseño responsive (columna única,
  `max-w-sm`, funciona igual en móvil que en escritorio). `lib/sincronizarEntrenadorHorario.ts`
  cambia de una función async con `confirm()` embebido a un hook de React,
  `useDecisionCambioEntrenador()`, que expone `conflicto` (para renderizar
  el modal) y resuelve una promesa pendiente cuando el admin pulsa un botón
  — la comprobación (`comprobar_reasignacion_sesion_planificada_hoy`) sigue
  llamándose antes de guardar nada, sin cambios en el backend. Cuando la
  decisión es cancelar, ambos componentes llaman a `setEditando(false)`
  además de `setProcesando(false)`, para volver a la vista normal. Sin
  cambios en `docs/schema.sql` ni en ningún script de `supabase/` — es un
  cambio puramente de interfaz. Verificado con `npx tsc --noEmit` (sin
  errores) y `npm run lint` (mismo error preexistente de
  `react-hooks/set-state-in-effect` en `FilaHorarioEquipo.tsx`, ya presente
  antes de esta feature, no relacionado con estos cambios). Archivos:
  `lib/sincronizarEntrenadorHorario.ts`,
  `app/admin/horarios/ModalConflictoEntrenadorHabitual.tsx` (nuevo),
  `app/admin/horarios/FilaHorario.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`.

  Pendiente de volver a probar en la UI real (navegador) antes de dar la
  feature por cerrada del todo.

- **[Corregido en `bugfix/71-cambio-entren-planif`] Cierre completo del
  issue #71: los cuadrantes (admin y entrenador) mostraban siempre el
  entrenador principal DEL EQUIPO, nunca el entrenador real del
  horario/sesión en concreto.** Detectado al repasar el texto completo del
  issue #71 tras dar por cerradas las correcciones anteriores — el propio
  issue ya pedía este comportamiento en su "Comportamiento esperado"
  ("Debe mostrarse con el rol que le corresponda: Entrenador principal si
  coincide con `equipos.entrenador_principal_id`, Entrenador secundario si
  coincide con `equipos.entrenador_secundario_id`, o Entrenador temporal
  en cualquier otro caso"), pero no se había verificado a fondo: la
  corrección anterior de "Entrenador principal: Sin asignar"
  (`nombres_perfiles()`, ver entrada de más abajo) solo arreglaba el
  síntoma visible en la reproducción concreta del reporte, donde el nuevo
  entrenador coincidía además con el entrenador principal del equipo.
  Revisando el código de `app/admin/cuadrante/page.tsx` y
  `app/entrenador/cuadrante/page.tsx` se confirmó que ninguno de los dos
  llegaba a leer nunca `horarios_recurrentes.entrenador_habitual_id` (para
  ocurrencias futuras sin sesión) ni `sesiones.entrenador_real_id` (para
  ocurrencias ya materializadas, incluidos los puntuales) — ambos mostraban
  siempre `equipos.entrenador_principal_id` bajo una etiqueta fija
  "Entrenador principal", sin contemplar "Segundo entrenador" ni
  "Entrenador temporal". Corregido con `lib/rolEntrenador.ts`
  (`rolEntrenadorEquipo()`, mismo criterio de tres roles que ya usa
  `app/entrenador/page.tsx` para "Tus entrenamientos de hoy"): cada
  entrada del cuadrante calcula ahora su entrenador real
  (`sesiones.entrenador_real_id` si ya hay sesión materializada,
  `horarios_recurrentes.entrenador_habitual_id` si no) y su rol frente al
  equipo, en vez de mostrar siempre al principal. La RPC
  `cuadrante_entrenamientos_puntuales()` no exponía `entrenador_real_id`
  de la sesión puntual — imprescindible para poder calcular su rol igual
  que el resto de entradas — así que se añadió esa columna (recreada con
  `DROP FUNCTION` + `CREATE OR REPLACE` porque cambia el conjunto de
  columnas devuelto). Verificado con `npx tsc --noEmit` y `npm run lint`
  (sin errores nuevos en los archivos tocados). Archivos: `docs/schema.sql`,
  `supabase/rol_entrenador_cuadrantes.sql` (nuevo — hay que ejecutarlo),
  `lib/rolEntrenador.ts` (nuevo), `app/admin/cuadrante/page.tsx`,
  `app/entrenador/cuadrante/page.tsx`.

- **[Corregido en `bugfix/71-cambio-entren-planif`] Falsos conflictos de
  horario entre entrenamientos planificados consecutivos, por perder la
  duración real al generar la sesión.** Detectado indirectamente al
  revisar el diagnóstico de coherencia de entrenamientos: dos horarios
  planificados consecutivos y sin solape real (INFA ADS A, martes
  17:00–18:15 · 75 min, y CADETE ADS A, martes 18:15–19:15) aparecían como
  conflictivos. Causa: `asegurarSesionesDeHoy()`
  (`lib/generarSesiones.ts`) nunca seleccionaba ni copiaba
  `duracion_minutos` del horario planificado al crear la fila de
  `sesiones` — la columna se quedaba en `NULL`. Todas las comprobaciones
  de solapamiento de la app (`comprobar_conflicto_horario()`,
  `sesion_sigue_en_conflicto()`, el trigger
  `comprobar_conflicto_al_generar_sesion()`) usan
  `coalesce(duracion_minutos, 90)` como red de seguridad, así que
  cualquier sesión planificada con duración distinta de 90 minutos se
  trataba como si durara 90 en toda comprobación de conflicto — un
  horario de 75 min invadía "de mentira" los 15 minutos siguientes,
  suficiente para chocar con el siguiente horario de la misma cancha
  aunque en la agenda real no hubiera solape. Afecta a cualquier horario
  planificado con duración distinta de 90 minutos, no solo al caso
  detectado. Corregido seleccionando `duracion_minutos` en la consulta de
  `horarios_recurrentes` y copiándolo a ambas ramas del `insert` (sesión
  nacida cancelada por override, y sesión normal). Verificado con
  `npx tsc --noEmit` (sin errores). Archivos:
  `lib/generarSesiones.ts`,
  `supabase/backfill_duracion_sesiones_planificadas.sql` (nuevo — hay que
  ejecutarlo para corregir las sesiones ya materializadas antes de este
  fix, que se quedaron con `duracion_minutos` en `NULL`).

- **[Corregido en `bugfix/71-cambio-entren-planif`] En el cuadrante del
  entrenador, "Entrenador principal" aparece como "Sin asignar" para
  cualquiera que no sea ese propio entrenador.** Detectado por el usuario
  al probar la corrección del bug #71: al reasignar el entrenador de un
  equipo, el entrenador ANTIGUO veía "Entrenador principal: Sin asignar"
  en `/entrenador/cuadrante` (ocurrencias de hoy y futuras), mientras que
  el NUEVO sí veía su propio nombre correctamente, con opción de cancelar.
  Causa (no relacionada con `horarios_recurrentes.entrenador_habitual_id`
  ni con la corrección del #71 en sí): `app/entrenador/cuadrante/page.tsx`
  resolvía el nombre del entrenador principal de cada equipo con un
  `join` embebido de PostgREST directo a `perfiles`
  (`perfiles!equipos_entrenador_principal_id_fkey`), ejecutado con la
  sesión del propio entrenador que mira la pantalla. La policy de SELECT
  de `perfiles` ("Ver el propio perfil o todos si admin":
  `id = auth.uid() OR es_admin()`) solo deja ver la fila propia (o todas
  si es admin), así que ese `join` devolvía `null` — "Sin asignar" — para
  cualquier entrenador que no fuera precisamente el principal del equipo
  consultado. No es exclusivo de la reasignación: le pasaba a cualquier
  entrenador mirando el equipo de otra persona, para cualquier equipo; el
  caso de la reasignación solo lo hizo visible porque quien antes SÍ era
  principal (y veía su propio nombre bien) dejó de serlo. Las páginas de
  admin con el mismo `join` (`app/admin/equipos/*`,
  `app/admin/cuadrante/page.tsx`) no lo sufren porque `es_admin()` ya da
  acceso a toda la tabla en esa policy; el cuadrante de puntuales tampoco,
  porque `cuadrante_entrenamientos_puntuales()` ya es `SECURITY DEFINER`
  y expone el nombre directamente. Corregido con una función nueva,
  `nombres_perfiles(p_ids)` (mismo patrón que `entrenadores_activos()`:
  solo expone `id`+`nombre`, nunca `email`, pero por lista explícita de
  ids — necesaria para poder resolver el nombre aunque el entrenador esté
  desactivado). `app/entrenador/cuadrante/page.tsx` deja de embeber
  `perfiles` en la consulta de `horarios_recurrentes` y resuelve los
  nombres de los entrenadores principales con una única llamada a esta
  función. Verificado con `npx tsc --noEmit` y `npm run lint` (sin
  errores nuevos en el archivo tocado). Archivos: `docs/schema.sql`,
  `supabase/nombres_entrenador_principal_cuadrante.sql` (nuevo — hay que
  ejecutarlo), `app/entrenador/cuadrante/page.tsx`.

- **[Corregido en `bugfix/71-cambio-entren-planif`] Cambiar el entrenador
  de un horario planificado no se reflejaba en la vista de entrenador.**
  Reportado por el usuario. Causa: `asegurarSesionesDeHoy()`
  (`lib/generarSesiones.ts`) materializa la sesión de HOY de un horario
  planificado con un `upsert` `ON CONFLICT (horario_recurrente_id,
  fecha_hora) DO NOTHING` (`ignoreDuplicates: true`). Si esa sesión ya
  existía — porque el entrenador anterior ya había entrado a
  `/entrenador` ese mismo día, antes de que el admin cambiara
  `horarios_recurrentes.entrenador_habitual_id` — el `DO NOTHING` dejaba
  `entrenador_asignado_id`/`entrenador_real_id` congelados con el
  entrenador antiguo para siempre: el nuevo entrenador no veía el
  entrenamiento en "Tus entrenamientos de hoy", y el antiguo lo seguía
  viendo pese a que el admin ya lo había reasignado. Sin este escenario
  (cambio de entrenador antes de que nadie entre ese día) el bug no se
  reproduce, porque la sesión se genera ya con el entrenador correcto.
  Corregido con dos RPC nuevas, restringidas a `es_admin()` (ninguna toca
  el flujo de generación perezosa en sí, que sigue igual):
  `comprobar_reasignacion_sesion_planificada_hoy(p_horario_id)`
  (solo lectura: hay fila si la sesión de hoy sigue `pendiente` y ya fue
  reasignada manualmente vía `reasignar_sesion()`) y
  `sincronizar_entrenador_sesion_planificada_hoy(p_horario_id,
  p_deshacer_reasignacion)` (aplica el cambio: sincroniza siempre si no
  había reasignación manual; si la había, deja la sesión intacta salvo
  que `p_deshacer_reasignacion = true`). Decisión explícita del usuario
  tras plantear el plan: si la sesión de hoy ya había sido reasignada a
  mano, nunca se decide en silencio — el admin recibe un `confirm()`
  (`lib/sincronizarEntrenadorHorario.ts`,
  `sincronizarEntrenadorSesionDeHoy()`) preguntando si quiere deshacer esa
  reasignación o dejarla como está. Solo afecta a sesiones `pendiente` de
  HOY — una ya `en_curso`, `finalizada` o `cancelada` no se toca.
  Verificado con `npx tsc --noEmit` y `npm run lint` (sin errores nuevos
  en los archivos de esta tarea). Archivos: `docs/schema.sql`,
  `supabase/sincronizar_entrenador_horario_planificado.sql` (nuevo — hay
  que ejecutarlo), `lib/sincronizarEntrenadorHorario.ts` (nuevo),
  `app/admin/horarios/FilaHorario.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`.

- **[Implementado en `techdebt/51-puntos-menores-pendientes`] Puntos menores
  de limpieza y consistencia agrupados (issue #51).** Cuatro puntos de bajo
  esfuerzo resueltos en un único lote: (1) `app/entrenador/layout.tsx` ahora
  comprueba `rol` igual que `admin/layout.tsx` y redirige a `/admin` si el
  usuario es admin (antes solo confiaba en `proxy.ts` a nivel de
  autenticación, sin comprobar rol — riesgo de confusión de navegación, no
  de seguridad, ya que un admin ya tenía acceso a todo vía RLS); (2)
  eliminado el `page.tsx` duplicado de la raíz del repositorio (idéntico a
  `app/page.tsx`, código muerto fuera de `app/`); (3) limpiado
  `app/globals.css`: retiradas las variables `--background`/`--foreground`
  y el bloque `@theme inline` de fuentes Geist del scaffold de
  `create-next-app` (sin ningún uso confirmado por grep en `app/`/`lib/`,
  y sin generar utilidades Tailwind `bg-background`/`text-foreground` en
  ningún sitio del código), y el comentario residual de copiar/pegar; (4)
  `README.md` reescrito para describir el dominio real de la aplicación
  (gestión de material del Club de Voleibol Collado Villalba) con enlaces a
  `docs/`, en vez del scaffold genérico de `create-next-app`. Además,
  `CLAUDE.md` gana una sección con enlaces a `docs/ARCHITECTURE.md` y
  `docs/DATABASE.md`, y `AGENTS.md` gana el mismo enlace fuera del bloque
  autogenerado por `next dev` (confirmado con `npm run build` que el
  contenido añadido sobrevive a la regeneración). Verificado con
  `npx tsc --noEmit`, `npm run build` y `npm run lint` (los errores de lint
  preexistentes no tocan ninguno de los archivos de esta tarea). Archivos:
  `app/entrenador/layout.tsx`, `app/globals.css`, `README.md`, `CLAUDE.md`,
  `AGENTS.md`; `page.tsx` (raíz) eliminado.

- **[Implementado en `techdebt/48-politica-rls-invalida`] Política RLS de
  `INSERT` en `incidencias` no valida pertenencia del origen.** La policy
  `Cualquier autenticado puede reportar una incidencia` solo exigía
  `auth.role() = 'authenticated'`, sin comprobar que `sesion_id`/`partido_id`
  perteneciera a quien reporta ni que `reportado_por` fuera quien de verdad
  hacía el INSERT — confirmado explotable desde `FormularioIncidencia.tsx`,
  que toma `sesionId`/`partidoId` de un query param de la URL sin validación
  de servidor. Corregido con una nueva función
  `puede_reportar_incidencia(p_sesion_id, p_partido_id)` (mismo criterio de
  pertenencia que ya usan `cancelar_entrenamiento()` y funciones similares:
  admin, entrenador asignado/real de la sesión, entrenador del partido, o
  principal/secundario del equipo correspondiente; `true` sin restricción
  si ambos parámetros son `NULL`, caso de una incidencia general de
  pabellón/cancha sin sesión ni partido), y añadiendo a la `WITH CHECK` de
  la policy tanto esa función como `reportado_por = auth.uid()` (esto
  último no estaba en los criterios de aceptación originales de la issue
  #48, incluido a petición del usuario para no dejar la misma clase de
  problema abierta en otra historia). No afecta a las incidencias que se
  crean automáticamente desde `comprobar_conflicto_al_generar_sesion()` ni
  `crear_entrenamiento_puntual()`: ambas son `SECURITY DEFINER` propiedad de
  `postgres`, que en Supabase tiene `BYPASSRLS`, así que nunca pasan por
  esta policy — confirmado además con una prueba real (entrenamiento
  puntual con conflicto deliberado), no solo por la teoría del `BYPASSRLS`:
  ambas funciones insertan siempre con `sesion_id`/`reportado_por`
  apuntando al propio usuario que dispara la acción, así que pasarían la
  nueva policy igualmente aunque no la saltaran. Verificado también con
  Playwright contra el proyecto real de Supabase (usuario de prueba
  `oruizmo+pendiente@gmail.com`): incidencia general y sobre sesión propia
  permitidas; incidencia sobre una sesión ajena rechazada con "new row
  violates row-level security policy for table incidencias". Archivos:
  `docs/schema.sql`, `supabase/validar_pertenencia_incidencias.sql`
  (nuevo). El SQL ya se ha ejecutado sobre el proyecto real de Supabase.

- **[Implementado en `techdebt/47-funcion-sin-searchpath`] `es_admin()` sin
  `search_path` fijado.** `es_admin()` era la única función `SECURITY
  DEFINER` del esquema sin `SET "search_path" TO 'public'`, a pesar de ser
  la base de 9 funciones `SECURITY DEFINER` y 16 policies de RLS —
  inconsistente con el resto y una práctica de seguridad recomendada en
  Postgres para funciones `SECURITY DEFINER` (evita que el `search_path`
  de quien invoca la función decida a qué objeto resuelve `perfiles`).
  Corregido añadiendo la cláusula, igual que en el resto de funciones;
  `CREATE OR REPLACE` no cambia el OID ni los `GRANT`, así que las 9
  funciones y 16 policies que la llaman siguen funcionando sin cambios.
  Confirmado por grep sobre `app/` y `lib/` que `es_admin()` no se llama
  nunca desde el código de aplicación (solo desde SQL), así que el cambio
  queda contenido en base de datos. Archivos: `docs/schema.sql`,
  `supabase/fijar_search_path_es_admin.sql` (nuevo). El SQL ya se ha
  ejecutado sobre el proyecto real de Supabase.

- **[Implementado en `techdebt/43-versiones-obsoletas-supabase`] Versiones
  obsoletas (overloads) de funciones SQL sin retirar.** `docs/schema.sql`
  coexistía con tres versiones de `crear_entrenamiento_puntual` (sin
  duración; con duración; con duración + tipo de balón), dos de
  `balones_disponibles_cancha` (con y sin tipo de balón) y dos de
  `comprobar_conflicto_horario` (margen fijo de 90 min; solapamiento real),
  aunque el código de aplicación solo llamaba siempre a la versión más
  completa de cada una — confirmado por grep sobre `app/` y `lib/` antes de
  retirarlas. Las firmas antiguas seguían con `GRANT` a `anon` y
  `authenticated`, invocables directamente sin pasar por las correcciones ya
  aplicadas a las vigentes (chequeo contra `horarios_recurrentes` no
  materializados, exclusión de `horarios_ocurrencias_canceladas`, zona
  horaria Europe/Madrid). Retiradas con `DROP FUNCTION IF EXISTS` sobre la
  firma exacta de cada versión antigua, dejando el `CREATE OR REPLACE
  FUNCTION` original comentado en el propio script por si hiciera falta un
  rollback rápido, seguido de `NOTIFY pgrst, 'reload schema'` para forzar la
  recarga de caché de PostgREST. Archivos: `docs/schema.sql`,
  `supabase/retirar_versiones_obsoletas.sql` (nuevo — hay que ejecutarlo).
  Pendiente confirmar, antes de ejecutar en el proyecto real de Supabase,
  que las firmas antiguas no han recibido tráfico reciente (criterio de
  aceptación de la issue #43 no verificable desde este repositorio).

- **[Implementado en `feature/4-cancelar-entrenos`] Cancelación de sesiones
  de entrenamiento por el entrenador.** Hasta ahora `cancelar_entrenamiento()`
  solo la podía llamar quien llevaba la sesión en ese momento
  (`entrenador_real_id`), sin motivo, sin auditoría propia, sin forma de
  deshacerlo, y solo desde `PantallaSesion.tsx` — nunca desde el cuadrante, y
  nunca para una ocurrencia futura de un horario planificado (no tiene
  sesión generada hasta el día). Ampliado según la historia de usuario
  (issue #4): permiso extendido a entrenador principal o secundario del
  equipo; motivo obligatorio de una lista fija de 6 valores
  (`lib/motivosCancelacion.ts`); nueva tabla de auditoría
  `historial_cancelaciones` (evento independiente, mismo patrón que
  `historial_reasignaciones`); nueva RPC
  `deshacer_cancelacion_entrenamiento()` que revierte a `pendiente` solo si
  nadie ha ocupado ya el hueco (`sesion_sigue_en_conflicto()`); nuevas RPC
  `cancelar_ocurrencia_horario()` / `deshacer_cancelacion_ocurrencia()` para
  cancelar una ocurrencia futura de un horario planificado sin crear ninguna
  sesión vacía, vía la tabla `horarios_ocurrencias_canceladas`; email a
  todos los entrenadores activos avisando de que el hueco ha quedado libre
  (`notificarHuecoLiberado()`, puramente informativo — ver la idea
  descartada de automatizarlo más abajo); `reasignar_sesion()` pasa a
  rechazar reasignar una sesión cancelada (antes lo permitía en silencio).
  El cuadrante del entrenador deja de mostrar del todo las ocurrencias
  canceladas; el del admin las sigue mostrando, con etiqueta "Cancelado". Se
  desvió de la historia de usuario original en un punto, por decisión
  explícita del usuario: cancelar sigue estando permitido en cualquier
  estado **excepto** `finalizada` (la historia original pedía permitirlo
  también sobre finalizados; se consideró un error una vez planteado el
  plan). Archivos: `docs/schema.sql`,
  `supabase/cancelacion_entrenamientos.sql` (nuevo — hay que ejecutarlo),
  `lib/motivosCancelacion.ts` (nuevo), `lib/notificarIncidencia.ts`,
  `lib/generarSesiones.ts`, `app/api/notificar-hueco-liberado/route.ts`
  (nuevo), `app/entrenador/page.tsx`,
  `app/entrenador/BotonDeshacerCancelacion.tsx` (nuevo),
  `app/entrenador/sesion/[id]/page.tsx`,
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`,
  `app/entrenador/cuadrante/page.tsx`,
  `app/entrenador/cuadrante/BotonCancelarCuadrante.tsx` (nuevo),
  `app/admin/cuadrante/page.tsx`.

  **Ampliación pedida por el usuario tras probar: cancelar directamente
  desde la lista de "Tus entrenamientos de hoy", sin entrar en la sesión.**
  Cada tarjeta no cancelada/finalizada de `app/entrenador/page.tsx` incorpora
  ahora su propio botón "Cancelar" (con el mismo selector de motivo),
  reutilizando `BotonCancelarCuadrante.tsx` (renombrado en la práctica a un
  componente compartido, aunque el archivo se mantiene en
  `app/entrenador/cuadrante/` por no mover ficheros innecesariamente). De
  camino se detectó y corrigió un descuido: el flujo de cancelar desde el
  cuadrante no disparaba ni el email de "conflicto resuelto" ni el de
  "hueco liberado" (solo lo hacía `PantallaSesion.tsx`) — ahora
  `BotonCancelarCuadrante` recibe un `contexto` (equipo, pabellón, cancha,
  fecha/hora) y dispara ambos emails igual que la pantalla de sesión.
  Archivos: `app/entrenador/page.tsx`,
  `app/entrenador/cuadrante/BotonCancelarCuadrante.tsx`,
  `app/entrenador/cuadrante/page.tsx` (pasa el nuevo prop `contexto`).

  **Corrección pedida por el usuario tras probar: las ocurrencias
  canceladas dejan de ocultarse en el cuadrante del entrenador.** La
  historia de usuario original pedía que una ocurrencia cancelada
  desapareciera del cuadrante del entrenador. Probándolo, el usuario
  detectó que eso hacía imposible deshacer una cancelación por error de una
  ocurrencia **futura** hasta que llegaba el propio día del entrenamiento —
  momento en el que ya podía ser tarde (otro entrenador podía haber ocupado
  el hueco). Corregido: ya no se ocultan; se muestran con etiqueta
  "Cancelado" + motivo (igual que ya hacía el cuadrante del admin) y con un
  nuevo botón "Deshacer" (`BotonDeshacerCuadrante.tsx`, mismo selector de 2
  motivos que en la lista de hoy y en la sesión) mientras el hueco siga
  libre — si ya lo ha ocupado otro entrenamiento, se muestra "Hueco
  ocupado" y no se puede deshacer. Esto exigió dos cambios de fondo:
  `deshacer_cancelacion_ocurrencia()` (hasta ahora sin usar desde ninguna
  UI) no comprobaba si el hueco seguía libre — se añadió reutilizando
  `comprobar_conflicto_horario()`; y `cuadrante_entrenamientos_puntuales()`
  dejó de excluir las sesiones puntuales `cancelada` (mismo problema
  aplicaba a un puntual futuro cancelado, no solo a un planificado) y ahora
  expone también `motivo_cancelacion`. Queda anotado como mejora futura
  (prioridad baja, más arriba en este documento) que la ocurrencia cancelada
  solo la vea quien la canceló, no cualquier principal/secundario del
  equipo. Archivos: `docs/schema.sql`,
  `supabase/deshacer_desde_cuadrante.sql` (nuevo — hay que ejecutarlo, tras
  los dos scripts anteriores de esta feature),
  `app/entrenador/cuadrante/BotonDeshacerCuadrante.tsx` (nuevo),
  `app/entrenador/cuadrante/page.tsx`.

  **Ampliación pedida por el usuario: motivo obligatorio y aviso simétrico
  al deshacer una cancelación.** Hasta ahora "Deshacer cancelación" no pedía
  motivo ni avisaba a nadie. Añadido un segundo catálogo de motivos, de solo
  2 valores (`lib/motivosDeshacerCancelacion.ts`: "Ya no se cumple el motivo
  de la cancelación" | "Se canceló por error"), obligatorio al deshacer
  tanto desde `BotonDeshacerCancelacion.tsx` (lista de hoy) como desde el
  flujo equivalente de `PantallaSesion.tsx`; se guarda en
  `historial_cancelaciones.motivo` (antes quedaba nulo en las filas
  `deshecha`), con una nueva restricción que valida el motivo según la
  columna `accion` (6 valores si `cancelada`, 2 si `deshecha`). Nuevo email
  `notificarHuecoOcupado()` — contrapartida de `notificarHuecoLiberado()` —
  a todos los entrenadores activos, avisando de que el hueco que se había
  dado por libre ya no lo está porque el entrenamiento finalmente sí se va a
  realizar. `deshacer_cancelacion_ocurrencia()` (ocurrencias futuras sin
  sesión) se amplió igual por consistencia, aunque hoy no tiene ningún botón
  que la llame en la UI. Archivos: `docs/schema.sql`,
  `supabase/deshacer_cancelacion_motivo.sql` (nuevo — hay que ejecutarlo,
  después de `cancelacion_entrenamientos.sql`),
  `lib/motivosDeshacerCancelacion.ts` (nuevo), `lib/notificarIncidencia.ts`,
  `app/api/notificar-hueco-ocupado/route.ts` (nuevo),
  `app/entrenador/BotonDeshacerCancelacion.tsx`,
  `app/entrenador/page.tsx` (pasa el nuevo prop `contexto`),
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`.

  **Bug reportado por el usuario: "Deshacer cancelación" no aparecía en
  `PantallaSesion.tsx` hasta volver a la lista de entrenador.** Causa:
  `huecoLibre` llega como *prop* calculada por el servidor solo en la carga
  inicial de la página; como en ese momento la sesión aún no estaba
  cancelada, quedaba en `false` y nunca se recalculaba tras cancelar en el
  cliente, así que el bloque de "Deshacer" (que exige `huecoLibre`) no se
  mostraba hasta una recarga completa. Corregido convirtiéndola en estado
  local (`useState(huecoLibreInicial)`) y activándola a `true` justo al
  cancelar con éxito — en ese instante nadie más ha podido ocupar el hueco
  todavía. Archivos: `app/entrenador/sesion/[id]/PantallaSesion.tsx`.

  **Bug detectado en pruebas manuales en vivo (Playwright, cuenta de
  prueba) y corregido de camino: el motivo de la cancelación se mostraba en
  blanco ("—") justo después de cancelar desde `PantallaSesion.tsx`.**
  Misma causa que el bug anterior: el texto leía directamente
  `sesion.motivo_cancelacion` (prop de la carga inicial, nula antes de
  cancelar) en vez de un estado actualizado. Corregido con un nuevo estado
  `motivoCancelacionGuardado`, inicializado desde la prop y actualizado al
  cancelar/limpiado al deshacer. Archivos:
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`.

  **Bug reportado por el usuario (con captura): el selector de motivo de
  "Deshacer" desbordaba la tarjeta, dejando el botón "Confirmar" fuera del
  marco blanco.** Causa: patrón clásico de flexbox — el `<select>` iba en
  una fila `flex` sin `min-w-0`, así que el navegador no lo dejaba encoger
  por debajo del ancho necesario para mostrar el texto largo de la opción
  ("Ya no se cumple el motivo de la cancelación"), empujando el botón
  siguiente fuera de la tarjeta. Corregido añadiendo `flex-1 min-w-0` al
  `<select>` en los cuatro sitios que comparten este patrón (motivo de
  cancelar y de deshacer). Archivos:
  `app/entrenador/sesion/[id]/PantallaSesion.tsx` (los dos selectores),
  `app/entrenador/BotonDeshacerCancelacion.tsx`,
  `app/entrenador/cuadrante/BotonCancelarCuadrante.tsx`.

- **[Corregido en `bugfix/7-no-se-ve-escudo`] No se ve el escudo en la
  pantalla de login.** Reportado por el usuario. Causa: el `matcher` de
  `proxy.ts` solo excluía `_next/static`, `_next/image` y `favicon.ico`;
  cualquier otro fichero estático de `public/` (incluido `escudo.png`)
  pasaba por el proxy igual que una ruta de aplicación. Un usuario sin
  sesión en `/login` dispara una petición `GET /escudo.png` que el proxy
  evalúa como "no autenticado + ruta no pública" y redirige (307) a
  `/login`, devolviendo HTML donde el `<img>` esperaba `image/png`. Mismo
  bug, no reportado, también en `app/icon.png` (icono de pestaña del
  navegador). `favicon.ico` no estaba afectado (ya tenía exclusión
  explícita). Corregido generalizando la exclusión del `matcher` por
  extensión de archivo (`.png|.jpg|.jpeg|.svg|.ico|.webp|.gif`) en vez de
  listar nombres sueltos, para que no reaparezca con otro asset futuro de
  `public/`. Archivos: `proxy.ts`.

- **[Corregido en `bugfix/3-eliminar-warning`] Warning de deprecación
  "middleware" al arrancar `npm run dev`.** Reportado por el usuario: al
  ejecutar `npm run dev` aparecía `⚠ The "middleware" file convention is
  deprecated. Please use "proxy" instead.`. Causa: Next.js 16 renombró la
  convención de fichero de `middleware.ts` a `proxy.ts` (y la función
  exportada, de `middleware` a `proxy`); el proyecto seguía usando la
  convención antigua, que Next 16.3.3 sigue soportando pero marca como
  obsoleta. Corregido renombrando `middleware.ts` → `proxy.ts` y la función
  exportada `middleware()` → `proxy()`, sin cambios de lógica. Archivos:
  `proxy.ts` (antes `middleware.ts`), y referencias actualizadas en
  `docs/ARCHITECTURE.md`, `docs/CURRENT_STATE.md`, `docs/DATABASE.md`.

- **[Corregido en `bugfix/2-sesiones-superpuestas`] Hora incorrecta en el
  aviso de conflicto (desfase de 2h).** Reportado por el usuario en
  pruebas: al detectar un conflicto contra una sesión ya existente de las
  20:40, el aviso decía "18:40". Causa: `to_char(timestamptz, 'HH24:MI')`
  en SQL formatea usando el huso horario de la sesión de Postgres (UTC en
  Supabase), no Europe/Madrid — con el horario de verano activo (UTC+2), el
  desfase es exactamente de 2h. Corregido con `at time zone
  'Europe/Madrid'` antes de formatear en `comprobar_conflicto_horario()` y
  `crear_entrenamiento_puntual()` (`docs/schema.sql` y
  `supabase/fix_sesiones_puntuales_superpuestas.sql`, v5 — hay que volver a
  ejecutarlo), y en `lib/notificarIncidencia.ts` (la fecha que aparece en
  los emails, mismo patrón, código de esta misma rama).

  **Mismo bug, más amplio — también corregido.** El mismo patrón
  (`new Date(x).toLocaleTimeString('es-ES', {...})` /
  `.toLocaleString(...)` sin `timeZone: 'Europe/Madrid'` explícito) estaba
  también en varios Server Components que formatean `fecha_hora` en el
  servidor (no en el navegador, donde sí era seguro porque el huso del
  navegador de un usuario en España ya es Madrid): `app/entrenador/page.tsx`,
  `app/entrenador/cuadrante/page.tsx`, `app/admin/cuadrante/page.tsx`,
  `app/admin/equipos/[id]/page.tsx`, `app/admin/reasignaciones/page.tsx`.
  No se notaba en local porque el reloj del sistema de desarrollo ya está
  en Madrid, pero habría mostrado la hora mal en cuanto se desplegara en un
  servidor con otro huso (Vercel usa UTC por defecto). Corregido añadiendo
  `timeZone: 'Europe/Madrid'` en cada sitio. Los usos equivalentes en
  Client Components (`PantallaSesion.tsx`, `FilaIncidencia.tsx`) no se han
  tocado — ahí sí es seguro porque corren en el navegador del usuario.

- **[Corregido en `bugfix/2-sesiones-superpuestas`, aplicado en Supabase]
  Sesiones puntuales superpuestas sin aviso ni notificación.** Causa:
  `comprobar_conflicto_horario()` y `crear_entrenamiento_puntual()` solo
  comprobaban conflictos contra `sesiones` ya materializadas, nunca contra
  `horarios_recurrentes` — si el entrenador habitual del horario recurrente
  con el que colisionaba no había entrado ese día a `/entrenador`
  (generación perezosa de sesiones), el solapamiento era invisible.
  Corregido ampliando ambas funciones para comprobar también
  `horarios_recurrentes`, marcando además `conflicto_aviso` en la propia
  sesión recién creada, y añadiendo el trigger
  `al_generar_sesion_recurrente_comprobar_conflicto` para detectar el caso
  inverso (una recurrente que se materializa después de un puntual ya
  creado). Sigue siendo un aviso blando, no bloquea la creación. Además, la
  incidencia de tipo `conflicto_horario` que se genera en cualquiera de los
  dos casos ahora también dispara el email al admin (antes solo lo hacía una
  incidencia reportada a mano desde el formulario) — se extrajo la lógica de
  envío a `lib/notificarIncidencia.ts`, reutilizada desde
  `app/api/notificar-incidencia` (camino cliente, vía `fetch`) y desde
  `lib/generarSesiones.ts` (camino servidor, llamada directa, porque ahí no
  hay una URL relativa a la que hacer `fetch`). Archivos:
  `docs/schema.sql`, `lib/notificarIncidencia.ts` (nuevo),
  `app/api/notificar-incidencia/route.ts`, `lib/generarSesiones.ts`,
  `app/entrenador/puntual/page.tsx`. El SQL ya se ha ejecutado sobre el
  proyecto real de Supabase (scripts en `supabase/`).

  **Resolución automática al cancelar.** Ampliado además para el caso
  contrario: si se cancela uno de los dos entrenamientos en conflicto (única
  acción real disponible en la UI para "quitar" un entrenamiento — no existe
  ningún botón de borrado de `sesiones`), el otro debe dejar de mostrar el
  aviso, su incidencia debe marcarse como resuelta, y debe avisarse por
  email de que el conflicto ya no existe. Nueva RPC
  `cancelar_entrenamiento()` (sustituye al `UPDATE` directo que hacía
  `PantallaSesion.tsx`): cancela, limpia `conflicto_aviso` propio, resuelve
  incidencias propias y las de cualquier otra sesión de la misma cancha que
  deje de solaparse, y devuelve qué incidencias se resolvieron. Nueva
  plantilla de email `notificarConflictoResuelto()` y ruta
  `/api/notificar-conflicto-resuelto`. Archivos: `docs/schema.sql`,
  `supabase/fix_sesiones_puntuales_superpuestas.sql` (ampliado, hay que
  volver a ejecutarlo), `lib/notificarIncidencia.ts`,
  `app/api/notificar-conflicto-resuelto/route.ts` (nuevo),
  `app/entrenador/sesion/[id]/PantallaSesion.tsx`. La comprobación de "ya no
  hay conflicto" mira tanto otras `sesiones` activas como
  `horarios_recurrentes` vigentes sin materializar ese día — misma cobertura
  que la detección al crear. De camino se corrigió un bug relacionado: la
  comprobación de "¿este horario ya tiene sesión generada hoy?" (usada en
  las tres funciones de conflicto) no excluía las sesiones **canceladas**,
  así que una ocurrencia cancelada tapaba el horario y dejaba pasar
  solapamientos reales sin avisar.

  **Cubierto también el borrado de horarios recurrentes.** Borrar un
  `horarios_recurrentes` desde `admin/equipos/[id]` o `admin/horarios`
  ahora pasa por la RPC nueva `borrar_horario_recurrente()` (en vez de un
  `.delete()` directo): borra el horario y resuelve cualquier sesión de su
  misma cancha que tuviera un aviso de conflicto precisamente contra él y
  ya no tenga con qué solaparse, disparando el mismo email de "conflicto
  resuelto". Se extrajo la comprobación de "¿esta sesión sigue en
  conflicto?" a una función compartida, `sesion_sigue_en_conflicto()`, que
  usan tanto `cancelar_entrenamiento()` como `borrar_horario_recurrente()`
  (antes esa lógica estaba duplicada e inline dentro de
  `cancelar_entrenamiento()`). Archivos: `docs/schema.sql`,
  `supabase/fix_sesiones_puntuales_superpuestas.sql` (v4, hay que volver a
  ejecutarlo), `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`,
  `app/admin/horarios/FilaHorario.tsx`. Con esto queda cerrada la
  funcionalidad completa de detección + notificación + resolución de
  conflictos de horario, para las tres formas en que un entrenamiento
  puede "desaparecer": cancelar una sesión, o borrar el horario recurrente
  que la generaba.

- **Condición de carrera entre dos creaciones simultáneas de entrenamiento
  puntual.** Descripción: el chequeo de conflicto sigue siendo "leer y luego
  escribir" sin ningún candado ni restricción a nivel de base de datos. Dos
  creaciones casi simultáneas (dos entrenadores, o el mismo desde dos
  pestañas) para la misma cancha y horario solapado pueden completarse ambas
  sin que ninguna detecte a la otra. No se ha corregido en este bugfix
  (fuera de alcance — el aviso sigue siendo deliberadamente blando, esto es
  sobre la fiabilidad de la detección bajo concurrencia, no sobre si debe
  bloquear).
  Archivos afectados: `docs/schema.sql` (tabla `sesiones` — requeriría una
  restricción `EXCLUDE` con `btree_gist` para cerrarlo de raíz).
  Dificultad: 3/5. Impacto: bajo (caso límite de concurrencia, no el
  reportado).

- **[Corregido en `bugfix/9-arranque-entreno-puntual`] Entrenamiento puntual
  arranca al crearse.** Reportado por el usuario. Causa: tras crear un
  entrenamiento puntual, `app/entrenador/puntual/page.tsx` redirigía a
  `router.push('/entrenador/sesion/${nuevaSesionId}')`. La pantalla de
  sesión (`app/entrenador/sesion/[id]/page.tsx`) marca `estado = 'en_curso'`
  en cuanto la abre quien es `entrenador_real_id` de una sesión `pendiente`,
  sin comprobar si `fecha_hora` ya ha llegado — pensado para el caso normal
  de abrir una sesión recurrente el día que toca, pero al encadenarse con la
  redirección automática tras crear un puntual, este pasaba a "En curso" en
  el mismo instante de crearse, aunque fuera para una fecha/hora futura.
  Corregido quitando esa redirección automática: tras crear el entrenamiento
  puntual, se vuelve a `/entrenador` (lista de entrenamientos de hoy) en vez
  de a la pantalla de la sesión, para que el paso a "En curso" solo ocurra
  cuando el entrenador entra de forma explícita a llevarlo. Archivos:
  `app/entrenador/puntual/page.tsx`.

- **[Implementado en `feature/1-borrado-entrenam-punt`] Borrado de sesiones
  puntuales por el admin.** Hasta ahora no existía ningún botón de borrado
  de `sesiones` en toda la app, pese a que la policy RLS `Solo admin borra
  sesiones` ya lo permitía a nivel de base de datos. Nueva RPC
  `borrar_entrenamiento_puntual(p_sesion_id)` (`SECURITY DEFINER`, sigue el
  mismo patrón que `borrar_horario_recurrente()`): comprueba `es_admin()`,
  rechaza sesiones que no sean puntuales (`horario_recurrente_id IS NOT
  NULL`), borra la fila (el resto de incidencias, historial de balones e
  historial de reasignaciones caen en cascada por FK), y resuelve los
  avisos de conflicto huérfanos de otras sesiones de la misma cancha,
  igual que al cancelar o borrar un horario. Solo vista admin — sin
  cambios en `app/entrenador/*`. Botón disponible en dos sitios: la ficha
  del equipo (`app/admin/equipos/[id]/FilaEntrenamientoPuntual.tsx`) y el
  cuadrante semanal (`app/admin/cuadrante/BotonBorrarPuntual.tsx`), con
  aviso de confirmación reforzado si la sesión ya tiene balones perdidos o
  incidencias abiertas registrados (se pierden al borrar, a diferencia de
  cancelar). Archivos: `docs/schema.sql`,
  `supabase/borrar_entrenamiento_puntual.sql`,
  `app/admin/equipos/[id]/page.tsx`,
  `app/admin/equipos/[id]/FilaEntrenamientoPuntual.tsx` (nuevo),
  `app/admin/cuadrante/page.tsx`,
  `app/admin/cuadrante/BotonBorrarPuntual.tsx` (nuevo).

  **Bug detectado en pruebas manuales y corregido de camino (v2 de la
  RPC).** Si la sesión puntual borrada era precisamente la que tenía su
  propia incidencia `conflicto_horario` abierta (no la de la sesión
  contraria, sino la suya), el `ON DELETE CASCADE` de
  `incidencias.sesion_id` la borraba físicamente en el mismo `DELETE` de
  la sesión — nunca pasaba por `estado = 'resuelta'`, y el cliente llamaba
  a `/api/notificar-conflicto-resuelto` con un `incidenciaId` que ya no
  existía en la base de datos, así que el email tampoco se enviaba nunca.
  Las otras dos funciones del mismo patrón (`cancelar_entrenamiento()`,
  `borrar_horario_recurrente()`) no tienen este problema porque ninguna de
  las dos borra la fila de `sesiones`. Corregido resolviendo esa
  incidencia (si existe) **antes** de borrar la sesión: se marca
  `resuelta` y se desvincula (`sesion_id = null`), reasociándola a la
  cancha/pabellón como incidencia general, para que sobreviva al borrado y
  el cliente pueda seguir leyéndola y disparar el email. Archivos:
  `docs/schema.sql`, `supabase/borrar_entrenamiento_puntual.sql` (v2, hay
  que volver a ejecutarlo).

  **Segundo bug detectado en pruebas manuales y corregido de camino (v3 de
  la RPC).** La v2 desvinculaba la incidencia sin conservar el equipo (solo
  cancha/pabellón), así que tanto en `/admin/incidencias` como en el email
  de "conflicto resuelto" el contexto pasaba a verse genérico ("Pista 1
  (general)"), perdiendo el nombre del equipo que sí se veía mientras la
  incidencia estaba abierta ("INFA M · Pabellón Pista 1 (entrenamiento)").
  Además, `notificarConflictoResuelto()` nunca había mostrado la
  `descripcion` de la incidencia en el email — ni siquiera para las
  incidencias resueltas por `cancelar_entrenamiento()` o
  `borrar_horario_recurrente()`, donde el contexto sí se conserva
  correctamente. Corregido en dos frentes: (1) `borrar_entrenamiento_puntual()`
  captura equipo/pabellón/cancha por join justo antes de borrar la sesión
  (única forma de conservarlo, ya que tras el borrado no hay ningún join
  posible) y los guarda como texto en la `descripcion` de la incidencia ya
  resuelta; (2) `notificarConflictoResuelto()` (`lib/notificarIncidencia.ts`)
  ahora incluye esa `descripcion` en el email (texto y HTML), y el texto
  fijo de "Motivo" se generalizó para cubrir las tres formas de resolución
  (cancelar, borrar horario recurrente, borrar puntual) en vez de asumir
  siempre "se ha cancelado". Archivos: `docs/schema.sql`,
  `supabase/borrar_entrenamiento_puntual.sql` (v3, hay que volver a
  ejecutarlo), `lib/notificarIncidencia.ts`.

  **Ampliación pedida por el usuario tras probar: fecha y autor de cierre
  de la incidencia.** Ni `/admin/incidencias` ni el email de "conflicto
  resuelto" mostraban cuándo se había resuelto una incidencia ni quién (o
  qué) la resolvió — solo la fecha de apertura (`fecha_hora`). Nuevas
  columnas en `incidencias`: `resuelta_en` (timestamptz) y `resuelta_por`
  (FK `perfiles`, `SET NULL`). Nuevo trigger `al_cambiar_estado_incidencia`
  → `registrar_resolucion_incidencia()`: al pasar `estado` a `resuelta`,
  fija `resuelta_en = now()` y decide `resuelta_por` con el mismo mecanismo
  que ya usaba `registrar_cambio_balones()`/`historial_balones.origen`
  (variable de sesión, aquí `app.origen_incidencia`): `'automatico'` (la
  fijan las tres RPC de resolución antes de tocar `incidencias`) →
  `resuelta_por = null`; cualquier otro caso (el botón "Marcar
  resuelta"/"Reabrir" de `/admin/incidencias`, que no toca esa variable) →
  `resuelta_por = auth.uid()`. Si se reabre, limpia ambos campos.
  `admin/incidencias/FilaIncidencia.tsx` ahora muestra "Abierta: [fecha]" y,
  si está resuelta, "Resuelta: [fecha] · automático" o "Resuelta: [fecha] ·
  [nombre] (admin)" en líneas separadas. El email de "conflicto resuelto"
  (`notificarConflictoResuelto()`) muestra la misma información. Archivos:
  `docs/schema.sql`, `supabase/seguimiento_resolucion_incidencias.sql`
  (nuevo — hay que ejecutarlo; también actualiza `cancelar_entrenamiento()`
  y `borrar_horario_recurrente()`, que no son de esta feature pero
  necesitaban la misma marca para no atribuirse a quien canceló/borró el
  horario), `supabase/borrar_entrenamiento_puntual.sql` (v4, redundante con
  el script nuevo si ya se ejecuta ese, no hace falta ejecutar los dos),
  `app/admin/incidencias/page.tsx`, `app/admin/incidencias/FilaIncidencia.tsx`,
  `lib/notificarIncidencia.ts`.
