# Estado actual del proyecto

> Generado por auditoría automática del repositorio (código + `docs/schema.sql`).
> No reutiliza documentación anterior. Fuente: inspección directa del código el
> día indicado abajo.

**Última sincronización:** 2026-09-06 · `package.json` → `0.1.0` ·
última tarea revisada: `techdebt/155-migracion-pg-cuadrante` (sub-issue
119.7 de la épica #119 "sustituir el SDK de Supabase por un driver Postgres
estándar", fase 2 de la #33 — quinto módulo migrado de verdad al driver
`pg` (el único escritor real que quedaba del módulo Cuadrante), ver sección
"Migración a pg — Cuadrante (techdebt #155)" más abajo).
Auditoría inicial completa el 2026-08-31
(commit `5def603`); a partir de ahí este documento se ha ido ampliando
historia a historia (ver secciones "Integración continua" y "Tests de
componentes (techdebt #68)" más abajo) — mantener esta línea al día en
cada tarea que toque funcionalidad, para no repetir la incoherencia
detectada en la techdebt #129 (cabecera desfasada 48 commits respecto
al cuerpo).
**Stack confirmado en código:** Next.js 16.3.3 (App Router) · React 19.2.8 ·
TypeScript · Tailwind CSS v4 (`@tailwindcss/postcss`, `@import "tailwindcss"`,
sin `tailwind.config`) · Supabase (`@supabase/ssr` 0.12.5, `@supabase/supabase-js`
2.112.4) · `pg` 8.23 + `node-pg-migrate` 9 (techdebt #149, infraestructura; con
llamadores reales desde la techdebt #151, la #152, la #153, la #154 y la #155) · `nodemailer` 9.0.6 para email.

## Objetivo

Gestión Club, la aplicación del Club de Voleibol Collado Villalba para dar
trazabilidad a los balones repartidos por cancha, permitir a los
entrenadores registrar balones recibidos/perdidos con fricción mínima, y dar
al administrador (gestor de material) control sobre equipos, pabellones,
horarios, entrenadores, incidencias y estadísticas.

## Funcionalidades operativas

- Autenticación completa: login, cierre de sesión, recuperación y
  restablecimiento de contraseña (`app/login`, `app/recuperar-contrasena`,
  `app/restablecer-contrasena`, `proxy.ts`).
- Bloqueo de acceso para un perfil inactivo (`perfiles.activo = false`),
  indistinguible desde fuera de una cuenta inexistente (issue #8): login,
  `proxy.ts` (cierra la sesión en la siguiente petición a una ruta
  protegida si el admin desactiva a alguien con la app ya abierta),
  recuperación de contraseña (no se envía el correo, pero el mensaje de
  éxito no cambia) y restablecimiento de contraseña (un enlace sin usar de
  un perfil ya desactivado no permite fijar contraseña nueva) quedan
  cubiertos. Cada intento bloqueado en login o recuperación se audita en la
  tabla nueva `historial_intentos_acceso_bloqueado` (sin pantalla de
  admin para consultarla, a propósito — se mira directamente en Supabase).
  La comprobación por email sin sesión usa `SUPABASE_SERVICE_ROLE_KEY` en
  vez de una función SQL nueva, por decisión explícita de Oiane — desde la
  techdebt #118 vive en `lib/auth/accesoBloqueado.ts`, invocada por los
  Server Actions de `lib/actions/auth.ts` (antes, en dos rutas API bajo
  `/api/auth/*` llamadas por `fetch()` desde el navegador, ya retiradas).
  Script `supabase/historial_intentos_acceso_bloqueado.sql` ya ejecutado en
  el proyecto real de Supabase. Ver `docs/TODO.md` para el detalle completo,
  incluida la corrección de un cuelgue detectado al probar con un usuario
  real.
- Generación automática de sesiones diarias a partir de horarios recurrentes,
  con cálculo de balones disponibles y tipo de balón al vuelo
  (`lib/generarSesiones.ts`).
- Registro de balones recibidos/perdidos por sesión, con auditoría de cambios
  (manual/automático) vía trigger `al_cambiar_balones`
  (`app/entrenador/sesion/[id]`).
- Entrenamiento puntual, con detección de conflicto de horario por
  solapamiento real (`app/entrenador/puntual`, RPC `crear_entrenamiento_puntual`
  + `comprobar_conflicto_horario`). Tanto el entrenamiento puntual como el
  horario planificado (creación y edición, `app/admin/equipos/[id]/FormularioHorarioEquipo.tsx`
  y `FilaHorarioEquipo.tsx`) admiten una hora de fin numéricamente menor que
  la de inicio, entendiéndola como que el entrenamiento cruza la medianoche
  (p. ej. 23:30 a 00:30 = 60 minutos) en vez de rechazarla — antes el
  cálculo de duración restaba las horas en bruto y dejaba el guardado
  bloqueado con "la hora de fin debe ser posterior a la de inicio" (bug
  #10). La duración de un entrenamiento (puntual o planificado) está
  limitada a 3 horas; los partidos, sin interfaz construida todavía, no
  comparten este límite. La detección de conflictos de horario (RPC
  `comprobar_conflicto_horario`, `crear_entrenamiento_puntual`,
  `sesion_sigue_en_conflicto`, y las comprobaciones de solape en el cliente
  al crear/editar un horario planificado o importar CSV) contempla también
  el solapamiento entre horarios de días de la semana consecutivos cuando
  uno de ellos cruza la medianoche.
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
- Cancelación de entrenamientos (planificados o puntuales) por el entrenador
  principal o secundario del equipo, o por quien de verdad lleve esa entrada
  aunque sea un tercero ("Entrenador temporal", `entrenador_real_id` de la
  sesión o `entrenador_habitual_id` del horario si aún no hay sesión
  generada — antes solo funcionaba desde "Tus entrenamientos de hoy" o
  `/entrenador/sesion/[id]`, no desde `/entrenador/cuadrante`; issue #80),
  con motivo obligatorio (lista fija de 6 valores) y opción de deshacer
  mientras nadie más haya ocupado el hueco.
  Disponible desde tres sitios: la propia lista de "Tus entrenamientos de
  hoy" en `app/entrenador/page.tsx` (sin necesidad de entrar en la sesión),
  `app/entrenador/sesion/[id]` (sesión ya materializada) y
  `app/entrenador/cuadrante` (incluidas ocurrencias futuras de un horario
  planificado que aún no tienen sesión generada, vía
  `horarios_ocurrencias_canceladas` — no se crea ninguna sesión vacía solo
  para poder cancelarla). El botón de la lista de hoy y el del cuadrante
  comparten el mismo componente cliente
  (`app/entrenador/cuadrante/BotonCancelarCuadrante.tsx`, reutilizado desde
  fuera de su carpeta), que tras cancelar dispara tanto el email de
  "conflicto resuelto" (si aplica) como el de "hueco liberado" — antes solo
  lo hacía el flujo de `PantallaSesion.tsx`. "Tomar el hueco" es siempre manual: quien quiera
  aprovecharlo tiene que crear su propio entrenamiento puntual desde la app;
  no hay ningún enlace ni acción automática en el email de aviso (se
  descartó a propósito por el riesgo de que dos entrenadores lo reclamaran a
  la vez — ver `docs/TODO.md`). Una sesión cancelada deja de poder
  reasignarse (antes `reasignar_sesion()` lo permitía en silencio sin
  cambiar el estado). Auditoría completa (quién, cuándo, motivo, cancelar o
  deshacer) en la tabla `historial_cancelaciones`, siguiendo el mismo patrón
  que `historial_reasignaciones`. Tanto el cuadrante del entrenador como el
  del admin muestran las ocurrencias canceladas con la etiqueta "Cancelado"
  y el motivo (desviación deliberada de la historia de usuario original,
  que pedía ocultarlas del cuadrante del entrenador — se corrigió porque
  ocultarlas hacía imposible deshacer una cancelación por error de una
  ocurrencia futura hasta que llegaba el propio día del entrenamiento; ver
  `docs/TODO.md`). El cuadrante del entrenador añade, además, un botón
  "Deshacer" sobre esas ocurrencias canceladas (con el mismo selector de
  motivo de 2 valores) mientras el hueco siga libre — si ya lo ha ocupado
  otro entrenamiento, muestra "Hueco ocupado" en su lugar y no permite
  deshacer. Email a todos los
  entrenadores activos (excepto quien cancela) avisando de que el hueco ha
  quedado libre (`lib/notificarIncidencia.ts` →
  `notificarHuecoLiberado()`, llamada directamente desde la Server Action
  correspondiente desde la techdebt #118 — ya no hay ruta API de por
  medio). Al
  deshacer (`BotonDeshacerCancelacion.tsx` y el flujo equivalente de
  `PantallaSesion.tsx`) también hace falta indicar un motivo, de una lista
  de 2 valores (`ya_no_aplica_motivo` | `cancelado_por_error`,
  `lib/motivosDeshacerCancelacion.ts`), y se envía el email simétrico a
  todos los entrenadores activos avisando de que el hueco ya no está
  disponible porque el entrenamiento finalmente sí se va a realizar
  (`notificarHuecoOcupado()`, misma llamada directa). Se
  conserva la nota de hora real distinta a la habitual, sin cambios.
- Los emails de "hueco de entrenamiento libre" y "hueco de entrenamiento ya
  no disponible" (`notificarHuecoLiberado()` / `notificarHuecoOcupado()`,
  issue #99) muestran, en la línea "Fecha y hora", el día de la semana junto
  a la fecha ("viernes, 4/9/2026") y el rango "hora inicio–hora fin" con un
  badge de duración total ("90 min"), calculado sumando minutos reales sobre
  la fecha/hora de inicio (`fechaHora`) — cruza la medianoche correctamente
  sin necesitar la función `duracionEnMinutos()` basada en strings ya
  duplicada en el resto de la app (issue #10). El día de la semana se
  resuelve con `fechaHoyEnZonaClub()` (`lib/zonaHoraria.ts`) para no
  depender de la zona horaria del servidor. La duración que viaja hasta el
  email ("contexto") se calcula en el origen de cada cancelación/deshacer
  (`app/entrenador/page.tsx`, `PantallaSesion.tsx`,
  `app/entrenador/cuadrante/page.tsx` y sus botones
  `BotonCancelarCuadrante.tsx`/`BotonDeshacerCuadrante.tsx`/
  `BotonDeshacerCancelacion.tsx`) a partir de `sesiones.duracion_minutos`
  cuando ya hay sesión materializada (refleja la duración real de ese día,
  que puede diferir de la habitual del horario), o de
  `horarios_recurrentes.duracion_minutos` si la ocurrencia futura aún no
  tiene sesión generada. El resto del contenido de ambos emails (equipo,
  pabellón/cancha, motivo, texto de aprovechamiento del hueco) no cambia; los
  otros 3 emails automáticos de la app no se ven afectados.
- Segundo entrenador por equipo, con visibilidad propia de sesiones.
- Reasignación de sesiones entre entrenadores, con histórico
  (`historial_reasignaciones`) y ranking en `/admin/reasignaciones`.
- Al editar el entrenador de un horario planificado desde el admin
  (`app/admin/horarios/FilaHorario.tsx`,
  `app/admin/equipos/[id]/FilaHorarioEquipo.tsx`), si la sesión de HOY de
  ese horario ya se había materializado con el entrenador anterior y no ha
  arrancado todavía (`pendiente` o `en_curso`, mientras no se haya
  alcanzado su `fecha_hora`), se reconcilia automáticamente con el nuevo
  (RPC `sincronizar_entrenador_sesion_planificada_hoy`) — antes se quedaba
  para siempre con el entrenador antiguo, y el nuevo entrenador no la veía
  en su lista de hoy (bug #71). Una sesión ya iniciada o `cancelada` se deja
  tal cual, sin ningún aviso ni cambio.
  Si esa sesión ya había sido reasignada manualmente a otra persona
  (`reasignar_sesion()`), el comportamiento depende de a quién se asigna
  como nuevo entrenador habitual (issue #79): si coincide con quien ya
  lleva la sesión de hoy, el cambio se aplica sin preguntar (ya hay
  coherencia); si es un tercero distinto, el admin ve **antes de guardar
  nada** un modal propio (`ModalConflictoEntrenadorHabitual.tsx`, en
  `app/admin/horarios/`, reutilizado desde la ficha de equipo) con tres
  botones claros: "Cambiar también esta sesión" (la sesión de hoy pasa
  también al nuevo entrenador), "Solo futuros entrenamientos" (la sesión de
  hoy no se toca, el cambio solo afecta a partir de las siguientes
  ocurrencias), o "Cancelar" (no se guarda nada de la edición en curso, se
  vuelve a la vista normal de la fila) — para que el admin pueda pensárselo
  con calma. Dos versiones anteriores de este aviso se descartaron tras
  probarlas: la primera guardaba el horario antes de preguntar (así que
  "cancelar" no podía deshacer ese guardado — corregido moviendo la
  comprobación a antes de guardar); la segunda encadenaba dos `confirm()`
  nativos del navegador para simular tres opciones, que el usuario
  consideró demasiado trabajo y texto — sustituido por el modal actual, con
  tres botones visibles a la vez. Ninguno de los tres casos registra nada en
  `historial_reasignaciones` (no es una reasignación voluntaria del
  entrenador). Cuando el admin elige "cambiar también esta sesión", se
  envía un email al entrenador saliente avisando de que ha dejado de llevar
  el entrenamiento de hoy (`lib/notificarIncidencia.ts` →
  `notificarCambioEntrenadorSesion()`, llamada directamente desde
  `lib/actions/horarios.ts` desde la techdebt #118 — ya no hay ruta API de
  por medio) — en el resto de casos no se notifica a nadie. Verificado con
  datos reales antes de implementar
  (criterio de verificación previa de la issue #79) que la versión anterior
  del mecanismo, restringida a sesiones `pendiente`, era ciega a una sesión
  ya reasignada y puesta `en_curso`: ni preguntaba ni sincronizaba,
  dejándola con el entrenador reasignado sin ningún aviso — reproducía
  exactamente el síntoma que había reportado el usuario.
- Al generar la sesión de hoy de un horario planificado
  (`asegurarSesionesDeHoy()`), se copia su `duracion_minutos` real — antes
  se quedaba en `NULL` y toda comprobación de conflicto la trataba como si
  durara 90 minutos exactamente, dando falsos conflictos entre horarios
  consecutivos con duración distinta de 90 min (detectado al revisar el
  diagnóstico de coherencia de entrenamientos).
- Tanto `/admin/cuadrante` como `/entrenador/cuadrante` muestran, para
  cada entrada, el entrenador que de verdad la lleva — `entrenador_real_id`
  de la sesión ya materializada (planificada o puntual), o
  `entrenador_habitual_id` del horario si la ocurrencia todavía no tiene
  sesión generada — con su rol correcto (**Entrenador principal**,
  **Segundo entrenador**, **Entrenador temporal**, o **Sin asignar**),
  vía `lib/rolEntrenador.ts`. Antes ambos cuadrantes mostraban siempre el
  entrenador principal DEL EQUIPO bajo una etiqueta fija "Entrenador
  principal", sin contemplar los otros dos roles ni distinguir el
  entrenador real de una sesión/horario en concreto — parte del bug #71
  que quedó sin cerrar del todo en la corrección original (el issue
  original ya pedía este comportamiento en su "Comportamiento esperado",
  detectado al repasarlo de nuevo después de cerrar la corrección inicial).
  Los nombres se resuelven de una sola vez con la RPC `nombres_perfiles()`
  (que en `/entrenador/cuadrante` además evita el bloqueo del RLS de
  `perfiles` que sufre un `join` embebido directo hecho desde la sesión de
  un entrenador cualquiera). La RPC `cuadrante_entrenamientos_puntuales()`
  expone ahora también `entrenador_real_id` para poder calcular el rol de
  los puntuales igual que el resto.
- Incidencias con foto (Red/Poste/Material/Otra), subida a Storage
  (bucket `incidencias`) y notificación por email HTML a los admins
  (`notificarIncidencia()`, `lib/notificarIncidencia.ts`, llamada
  directamente desde `app/entrenador/incidencia/nueva/actions.ts` desde la
  techdebt #118).
- Panel de administración completo: CRUD de equipos, pabellones, canchas,
  horarios recurrentes; invitación de entrenadores por email
  (`app/api/entrenadores`); activar/desactivar cuenta; envío de enlace de
  restablecimiento.
- Clasificación de equipos (tipo de liga, categoría, género) con filtros.
- Cuadrante semanal para admin (editable en origen) y para entrenador
  (solo lectura, vía RPC `cuadrante_entrenamientos_puntuales`), con filtro
  por pabellón/cancha y navegación entre semanas. Un entrenamiento puntual
  muestra la misma información de horario que uno planificado en ambos
  cuadrantes: rango "hora inicio–hora fin" y badge de duración ("X min")
  bajo la hora — antes el puntual solo mostraba la hora de inicio, y
  `/entrenador/cuadrante` no mostraba duración para ningún tipo (issue
  #12). En la ficha de equipo (`app/admin/equipos/[id]`), la duración se
  muestra igual (badge bajo el horario, no entre paréntesis) tanto para los
  puntuales (`FilaEntrenamientoPuntual.tsx`) como, por coherencia visual
  pedida por el usuario, para los planificados (`FilaHorarioEquipo.tsx`).
- En todos los selectores de pabellón/cancha de la app (ficha de equipo,
  horarios en vista plana, cuadrante admin y entrenador, entrenamiento
  puntual, incidencia general de pabellón/cancha) y en el listado de pistas
  de Gestión de pabellones, las canchas de un mismo pabellón se muestran en
  orden natural numérico por nombre ("Pista 1", "Pista 2", ... "Pista 10")
  vía `lib/ordenarCanchas.ts` — antes se mostraban en el orden de creación
  en base de datos, sin ningún criterio, porque `canchas` no tiene columna
  de orden ni ninguna consulta la ordenaba (issue #86).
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
- Nombre visible de la aplicación: "**Gestión Club**" en vez de "Gestión de
  balones" (issue #82), en la cabecera de administrador
  (`app/admin/layout.tsx`) y en el título de la pestaña del navegador y
  metadatos de página (`app/layout.tsx`). En la pantalla de login
  (`app/login/page.tsx`) el subtítulo con el nombre de la app
  ("Gestión Club — accede con tu email y contraseña") se retiró
  directamente en vez de renombrarse, a petición explícita de Oiane: quien
  llega al login ya sabe para qué es la aplicación, y basta con el escudo,
  "Club Voleibol · Collado Villalba" y el formulario. El
  remitente de los 5 emails automáticos (`lib/notificarIncidencia.ts`:
  incidencia, conflicto resuelto, cambio de entrenador, hueco liberado,
  hueco ocupado) usa en cambio "**Gestión CV Collado Villalba**" — a
  petición explícita de Oiane, para que coincida con el nombre de
  remitente que ya muestra la interfaz web de Gmail al enviar desde esa
  cuenta, y quede coherente de extremo a extremo. Igual que el cambio
  "recurrente"→"planificado", es
  puramente de texto — no toca `schema.sql` ni ningún identificador técnico
  interno (`package.json`, nombre de repositorio, rutas, componentes). La
  cabecera de `/entrenador` (`app/entrenador/layout.tsx`) no muestra ni ha
  mostrado nunca el nombre de la aplicación (solo "Club Voleibol · Collado
  Villalba"), a diferencia de la de admin — se dejó **deliberadamente sin
  tocar**, por decisión explícita de Oiane, en vez de añadir un elemento
  nuevo a esa cabecera; queda como desviación consciente del criterio de
  aceptación original de la issue #82, anotada en `docs/TODO.md` como
  posible mejora futura.
- Los 5 correos automáticos que envía la aplicación (nueva incidencia,
  conflicto de horario resuelto, cambio de entrenador habitual, hueco
  liberado, hueco ocupado — las 5 funciones de `lib/notificarIncidencia.ts`)
  se envían en copia oculta (CCO/Bcc) en vez de en "Para" cuando tienen 2 o
  más destinatarios, de forma que ningún destinatario ve el email de los
  demás — el campo "Para" queda vacío en ese caso (correo válido, mismo
  comportamiento que permite Gmail al enviar solo con copia oculta). Con
  exactamente 1 destinatario se mantiene el comportamiento anterior (va en
  "Para", visible). Implementado con un helper nuevo,
  `destinatariosParaEnvio()`, usado en las 5 llamadas a `sendMail()` — no
  toca contenido, asunto ni remitente de ningún correo (issue #92).

## Funcionalidades en desarrollo / parciales

- **Partidos**: modelo de datos completo en `docs/schema.sql` (tabla
  `partidos`, RLS, campo `tipo_balon`), pero **no existe ninguna pantalla**
  para crearlos ni gestionarlos. `FormularioIncidencia.tsx` sabe leer contexto
  de un `partidoId` por query param, pero ningún componente del repo genera
  ese enlace — es código alcanzable solo manualmente.
- **Notificación al gestor de material**: solo por email (Gmail SMTP). No hay
  integración de Telegram en el código.

## Bugs conocidos / riesgos técnicos

- ~~`es_admin()` es la única función `SECURITY DEFINER` del esquema sin
  `SET "search_path" TO 'public'`~~ — corregido (issue #47): la función ya
  fija `SET "search_path" TO 'public'`, igual que el resto de funciones
  `SECURITY DEFINER` del esquema.
- ~~El trigger que debería enlazar `gestionar_nuevo_usuario()` a `auth.users`
  no aparece en `docs/schema.sql`~~ — verificado (issue #46): existe como
  `al_crear_usuario` (`AFTER INSERT ON auth.users`), vive en el esquema
  `auth` (no en `public`, por eso no salía en el volcado) y ya está añadido
  a `docs/schema.sql`.
- ~~Existe un `page.tsx` duplicado en la raíz del repo~~ — corregido (deuda
  técnica #51): eliminado.
- ~~`app/globals.css` conserva variables de color del scaffold de
  `create-next-app`~~ — corregido (deuda técnica #51): eliminadas las
  variables `--background`/`--foreground`, el bloque `@theme inline` de
  Geist y el comentario residual de copia/pegado.
- ~~`app/entrenador/layout.tsx` no comprueba el rol del usuario~~ — corregido
  (deuda técnica #51): ahora redirige a `/admin` si `perfil.rol === 'admin'`,
  igual que `admin/layout.tsx` hace con los no-admin.
- ~~UPDATE de `sesiones` sin restricción de columnas~~ — corregido (deuda
  técnica #50): el `GRANT UPDATE` de la tabla para `anon`/`authenticated`
  está acotado a nivel de columna a las que la aplicación escribe por
  `.update()` directo. Ver `docs/DATABASE.md` para el detalle (incluyendo el
  riesgo residual menor, deliberadamente fuera de alcance, de que `estado`
  sigue entre las columnas permitidas por no existir todavía una RPC para
  las transiciones pendiente→en_curso/→finalizada).
- ~~INSERT de `incidencias` sin comprobar que la sesión/partido pertenece a
  quien reporta~~ — corregido (issue #48): la policy exige ahora
  `reportado_por = auth.uid()` y `puede_reportar_incidencia(sesion_id,
  partido_id)`.
- ~~La policy `Ver entrenadores activos para poder reasignar` exponía
  `nombre` y `email` de todos los entrenadores activos a cualquier
  autenticado~~ — corregido (issue #49): policy retirada; el selector de
  reasignación (`app/entrenador/sesion/[id]/page.tsx`) usa ahora la
  función `entrenadores_activos()`, que solo expone `id` y `nombre`.
- "¿Está cancelada esta ocurrencia?" tiene dos fuentes de verdad según si ya
  se materializó una sesión: `sesiones.estado` una vez existe la fila, o
  `horarios_ocurrencias_canceladas` mientras no exista. Solo
  `asegurarSesionesDeHoy()` (`lib/generarSesiones.ts`) materializa sesiones
  recurrentes hoy en día, y es el único punto que transfiere el override a
  la sesión real y lo retira — cualquier futuro segundo generador tendría
  que respetar el mismo contrato.
- ~~El guard de permisos de varias RPC `SECURITY DEFINER` se saltaba cuando
  `entrenador_real_id`/`entrenador_asignado_id`/`entrenador_habitual_id`
  eran `NULL`~~ — corregido (issue #105): `cancelar_entrenamiento()`,
  `deshacer_cancelacion_entrenamiento()`, `cancelar_ocurrencia_horario()`,
  `deshacer_cancelacion_ocurrencia()`, `actualizar_balones_automatico()`,
  `reasignar_sesion()` y `puede_reportar_incidencia()` comprobaban el
  permiso con `... or v_columna = auth.uid() or ...`; si `v_columna` era
  `NULL` (sesión/ocurrencia sin entrenador real, asignado o habitual
  todavía — el caso más común), la comparación daba `NULL` en vez de
  `false`, el `OR` completo quedaba en `NULL`, y PL/pgSQL trata una
  condición `NULL` en un `IF` igual que `false`: el `raise exception` que
  debía bloquear la operación no se ejecutaba. Cualquier entrenador
  autenticado sin relación con el equipo podía cancelar/reasignar/modificar
  esas sesiones u ocurrencias. Corregido envolviendo cada comparación
  potencialmente `NULL` en `coalesce(..., false)`. Ver
  `docs/DATABASE.md` para el detalle de cada función.

## Próxima prioridad

Según el propio backlog heredado (`docs/PROJECT_HISTORY.md`) y lo confirmado
en código: la interfaz de **partidos** es la pieza de mayor alcance que falta
del MVP original, y el **despliegue en Vercel** sigue sin ser verificable
desde este repositorio (no hay `vercel.json`). Ver `docs/TODO.md` para el
backlog completo con dificultad e impacto.

## Integración continua

Desde la issue #66, `.github/workflows/tests.yml` ejecuta la suite de tests
(`npm run test`) contra Supabase local en cada `push`/`pull_request` a
`main` (ver `docs/ARCHITECTURE.md`, sección "Integración continua (CI)").
Es CI de tests, no de despliegue — no publica la app en ningún entorno.
**El check no bloquea todavía la fusión**: falta activar la protección de
la rama `main` en GitHub, y el repositorio (privado) necesitaría plan
Pro/Team para poder hacerlo — ver detalle en `docs/TODO.md`, sección "Deuda
técnica".

## Tests de componentes (techdebt #68)

Segundo proyecto de Vitest (`environment: 'jsdom'`, React Testing Library,
bajo `tests/components/`) además del de integración contra Supabase local
real — hasta la #68 ningún Client Component tenía test funcional propio,
pese a haber lógica de estado no trivial en varios (bug #84, issues
#71/#79/#80, todos detectados manualmente). Los **30 de 30** Client
Components del repositorio tienen ya test funcional propio: fase 1 (los de
mayor historial de bugs — `FormularioHorarioEquipo`/`FilaHorarioEquipo`,
`ModalConflictoEntrenadorHabitual` + `lib/sincronizarEntrenadorHorario.ts`,
`BotonCancelarCuadrante`/`BotonDeshacerCuadrante`, `FormularioIncidencia`,
`BotonDeshacerCancelacion`) y fase 2 (sub-historias #121-#127: pantallas de
autenticación centradas en el bloqueo de perfiles inactivos — issue #8,
`PantallaSesion`, entrenamiento puntual, CRUD de equipos, CRUD de
pabellones, horarios planificados + importación CSV, y el resto de
componentes de administración — entrenadores, incidencias, cierre de
sesión y borrado de puntual). Detalle técnico completo (por qué dos
proyectos, qué mockea cada uno, qué cubre cada issue) en
`docs/ARCHITECTURE.md`, sección "Tests"; crónica issue por issue de la fase
2 en `docs/historico/CURRENT_STATE.md`. `npm run test` sigue ejecutando
toda la suite (ambos proyectos) sin cambios de comando.

## Driver Postgres directo (techdebt #149, infraestructura — en curso)

Primera sub-issue de la épica #119 ("sustituir el SDK de Supabase por un
driver Postgres estándar y desacoplar `auth.uid()` de RLS", fase 2 de la
#33). Deja preparado el andamiaje base — `lib/db/pool.ts` (`Pool` de `pg`),
`lib/db/conTransaccion.ts` (transacción con `BEGIN`/`COMMIT`/`ROLLBACK` y
`app.current_user_id` fijado vía `set_config` cuando se pasa un
`usuarioId`) y `migrations/` (`node-pg-migrate`, vacío por ahora) — **sin
sustituir todavía ningún llamador real**: `lib/supabaseServer.ts`/
`lib/supabaseAdmin.ts` siguen siendo el único camino real hasta que las
sub-issues 119.3 en adelante migren módulo a módulo. Variable de entorno
nueva `DATABASE_URL` (Producción, Supabase local de test, y el mismo valor
fijo en CI). Test de regresión de aislamiento del pool en
`tests/lib/conTransaccion.test.ts`. Detalle completo en
`docs/ARCHITECTURE.md` y `docs/DATABASE.md`.

La sub-issue 119.2 (techdebt #150) ya desacopló RLS y las 13 funciones
`SECURITY DEFINER` de `auth.uid()`/`auth.role() = 'authenticated'`
mediante el shim `app_current_user_id()`, **aplicado y confirmado en
Producción** (`supabase/app_current_user_id_shim.sql` +
`coalesce_origen_vacio.sql`) — la PR #160 lo dejaba pendiente al fusionarse,
confirmado con Oiane al cerrar la #151 que ya se ejecutó. Detalle completo
(función, alcance, tests de regresión) en `docs/DATABASE.md`, sección
"Funciones".

## Migración a pg — Auth y gestión de entrenadores (techdebt #151)

Primer módulo con llamadores reales del driver Postgres directo (sub-issue
119.3 de la épica #119). `lib/auth/accesoBloqueado.ts` (`comprobarBloqueoTrasLogin`,
`perfilEstaBloqueado`, `comprobarAccesoBloqueadoPorEmail`), `app/api/entrenadores/route.ts`
y `app/admin/entrenadores/actions.ts` (`actualizarNombreEntrenador`,
`alternarActivoEntrenador`) ya leen/escriben `perfiles` e
`historial_intentos_acceso_bloqueado` vía `lib/db/conTransaccion()` en vez de
`crearClienteSupabaseServidor()`/`crearClienteSupabaseAdmin()` — las llamadas a
Supabase Auth (`signInWithPassword`, `signOut`, `resetPasswordForEmail`,
`updateUser`, `inviteUserByEmail`) siguen intactas (fase 3 de la épica, #120).

**Hallazgo de seguridad de esta auditoría, con consecuencias para el resto de
la épica**: `docs/schema.sql` solo aplica `ENABLE ROW LEVEL SECURITY` a las
tablas (nunca `FORCE ROW LEVEL SECURITY`) y todas ellas tienen `OWNER TO
postgres`; `DATABASE_URL` conecta precisamente como ese rol (`postgres` en
local, `postgres.<project_ref>` en Producción vía el Session pooler). Postgres
exime por defecto al dueño de la tabla de RLS, así que **cualquier consulta
que pase por `lib/db/` se ejecuta ya sin RLS**, a diferencia de PostgREST
(ejecuta como `anon`/`authenticated`, sí sujetos a RLS). Fijar
`app.current_user_id` con `conTransaccion(fn, usuarioId)` sigue siendo útil
(alimenta `app_current_user_id()`/`es_admin()`, invocables explícitamente
dentro de la propia transacción), pero **no reactiva por sí solo ninguna
protección de RLS** — cada `.from()` directo que antes dependía solo de una
policy para bloquear una operación necesita ahora su chequeo explícito en
código. Aplicado en esta historia a `actualizarNombreEntrenador`/
`alternarActivoEntrenador` (antes solo protegidas por la policy `Solo el
admin gestiona perfiles`, sin comprobación de rol propia — añadido `select
es_admin()` dentro de la transacción antes del `UPDATE`, con test de
regresión nuevo en `tests/lib/entrenadoresActions.test.ts`, primer test que
invoca una Server Action directamente vía el helper `accionComo()` de
`tests/setup/peticionComo.ts`). Dejado anotado en las sub-issues 119.4-119.9
y en la #120 para que cada una audite sus propios `.from()` de escritura al
migrar (comentario en GitHub, ver también `docs/TODO.md`).

Test de regresión existente adaptado: `tests/lib/accesoBloqueado.test.ts`
pasa ahora `userId`/`email` en vez de un `SupabaseClient` — la propia función
resuelve la consulta por `lib/db/`, no necesita ya un cliente autenticado.

## Migración a pg — Equipos y horarios (techdebt #152)

Segundo módulo con llamadores reales del driver Postgres directo (sub-issue
119.4 de la épica #119). `app/admin/equipos/actions.ts` (`crearEquipo`,
`actualizarEquipo`, `borrarEquipo`) y `app/admin/equipos/[id]/actions.ts`
(`actualizarEntrenadoresEquipo`, `comprobarSolapamientoHorarios`,
`crearHorarioEquipo`, `guardarHorarioEquipo`, `borrarHorarioEquipo`,
`borrarEntrenamientoPuntual`) ya leen/escriben `equipos`/`horarios_recurrentes`
vía `lib/db/conTransaccion()` en vez de `crearClienteSupabaseServidor()`.
`admin/horarios/actions.ts` (vista plana de horarios, fuera de alcance de esta
sub-issue) sigue en Supabase.

Mismo hallazgo de RLS-bypass que la #151 (ver sección "Driver Postgres
directo" más arriba): las 6 funciones de escritura comprueban `select
es_admin()` explícitamente antes de escribir, sustituyendo la protección que
antes daban `Solo admin gestiona equipos`/`Solo admin gestiona horarios`.
`borrarEntrenamientoPuntual`/`borrarHorarioEquipo` no duplican ese chequeo:
siguen invocando las RPC `SECURITY DEFINER` `borrar_entrenamiento_puntual()`/
`borrar_horario_recurrente()` (que ya comprueban `es_admin()` internamente),
ahora por SQL directo (`select * from ...($1)`) dentro de la misma
`conTransaccion(fn, usuarioId)` en vez de `.rpc()` de supabase-js — como
`.rpc()` nunca lanzaba y una llamada SQL directa a una función que hace
`raise exception` sí, cada Server Action captura la excepción en un
`try/catch` y la traduce a `{ok:false, error}`. `comprobarSolapamientoHorarios`
(solo lectura) no necesita `es_admin()`: replica `Lectura para autenticados`
exigiendo solo que haya sesión.

`lib/erroresSupabase.ts` (`mensajeErrorBorrado`) se relajó a un tipo
estructural `{code?, message}` en vez de `PostgrestError` de supabase-js, para
poder recibir errores de `pg` (`borrarEquipo`, y desde la techdebt #153
también `borrarPabellon`/`borrarCancha`) además de los que sigue generando
cualquier llamador aún en Supabase.

Test de regresión nuevo `tests/lib/equiposActions.test.ts` (mismo patrón que
`tests/lib/entrenadoresActions.test.ts`): cubre las 8 funciones de alcance,
confirmando que un admin completa cada operación y que un entrenador no-admin
recibe `{ok:false}` sin llegar a escribir nada.

## Migración a pg — Pabellones y canchas (techdebt #153)

Tercer módulo con llamadores reales del driver Postgres directo (sub-issue
119.5 de la épica #119). `app/admin/pabellones/actions.ts` (`crearPabellon`,
`actualizarPabellon`, `borrarPabellon`, `crearCancha`, `actualizarCancha`,
`borrarCancha`) ya lee/escribe `pabellones`/`canchas` vía
`lib/db/conTransaccion()` en vez de `crearClienteSupabaseServidor()`.
`admin/pabellones/page.tsx` (lectura, fuera de alcance de esta sub-issue)
sigue en Supabase.

Mismo hallazgo de RLS-bypass que la #151/#152 (ver sección "Driver Postgres
directo" más arriba): las 6 funciones comprueban `select es_admin()`
explícitamente antes de escribir, sustituyendo la protección que antes daban
`Solo admin gestiona pabellones`/`Solo admin gestiona canchas`. A diferencia
de `equipos`/`horarios_recurrentes`, ninguna de las 6 delega en una RPC
`SECURITY DEFINER` propia — no existe ningún `borrar_pabellon()`/`borrar_cancha()`
equivalente a `borrar_equipo()`/`borrar_horario_recurrente()`, así que las 6
siguen el patrón simple de `crearEquipo`/`actualizarEquipo`/`borrarEquipo`.

`crearPabellon` pasó de dos llamadas independientes a PostgREST (pabellón y
canchas por separado, con un mensaje de error específico si fallaban las
canchas tras crear el pabellón) a una única transacción: si falla cualquier
`INSERT` de cancha, no se crea nada. `borrarPabellon`/`borrarCancha` conservan
`mensajeErrorBorrado()` para el `23503` de una cancha con horarios/sesiones/
partidos asociados (`ON DELETE RESTRICT`); ni `pabellones` ni `canchas` tienen
restricción `UNIQUE` de nombre, así que no hace falta manejo de `23505`.

Test de regresión nuevo `tests/lib/pabellonesActions.test.ts` (mismo patrón
que `tests/lib/equiposActions.test.ts`): cubre las 6 funciones de alcance,
incluida la creación atómica de un pabellón con canchas, que un entrenador
no-admin recibe `{ok:false}` sin llegar a escribir nada, y que borrar un
pabellón con una cancha referenciada por un horario devuelve el mensaje de
`mensajeErrorBorrado()`.

## Migración a pg — Horarios planificados + CSV (techdebt #154)

Cuarto módulo con llamadores reales del driver Postgres directo (sub-issue
119.6 de la épica #119), y último escritor de `horarios_recurrentes` que
quedaba en Supabase. `app/admin/horarios/actions.ts` (`crearHorario`,
`guardarHorario`, `borrarHorario` — vista plana, fuera de alcance de la
#152), `lib/actions/horarios.ts` (`comprobarReasignacionSesionPlanificadaHoy`,
`sincronizarEntrenadorSesionPlanificadaHoy`) y las rutas
`app/api/exportar-horarios/route.ts`/`app/api/importar-horarios/route.ts` ya
leen/escriben `horarios_recurrentes`/`equipos`/`pabellones`/`canchas`/`perfiles`
vía `lib/db/conTransaccion()` en vez de `crearClienteSupabaseServidor()`.

Mismo hallazgo de RLS-bypass que la #151/#152/#153: `crearHorario`/
`guardarHorario` comprueban `select es_admin()` explícitamente; `borrarHorario`
no duplica ese chequeo, sigue invocando la RPC `SECURITY DEFINER`
`borrar_horario_recurrente()` por SQL directo dentro de la misma
`conTransaccion(fn, usuarioId)`, igual que `borrarHorarioEquipo` (#152).

Hallazgo propio de esta sub-issue: `comprobar_reasignacion_sesion_planificada_hoy()`/
`sincronizar_entrenador_sesion_planificada_hoy()` son `SECURITY DEFINER` y ya
comprobaban `es_admin()` internamente, pero con `supabase.rpc()` esa
excepción nunca llegaba a JS (solo `{data: null, error}`, ignorado por el
código de siempre, que devolvía `[]`/no-op). Invocadas por SQL directo sí
lanzan — `lib/actions/horarios.ts` envuelve ambas en `try/catch` para
conservar el mismo no-op silencioso. El chequeo de `perfiles.rol` que
`sincronizarEntrenadorSesionPlanificadaHoy()` hacía tras la RPC (antes de
avisar por email al entrenador saliente) se retira por inalcanzable: si la
RPC devuelve cambios sin lanzar, quien llama ya es admin.

`app/api/importar-horarios/route.ts` abre una `conTransaccion` para el
chequeo de admin + las 4 lecturas iniciales (secuenciales, nunca
`Promise.all`: un `PoolClient` de `pg` no admite dos consultas en vuelo a la
vez sobre la misma conexión, a diferencia de las llamadas independientes de
supabase-js) y una `conTransaccion(fn, usuarioId)` por fila para cada
`INSERT`, preservando el mismo aislamiento fila-a-fila que ya tenía con
PostgREST.

Test de regresión nuevo `tests/lib/horariosActions.test.ts` (mismo patrón
que `tests/lib/equiposActions.test.ts`): cubre las 3 funciones de la vista
plana (admin vs. no-admin) y confirma que ninguna de las dos funciones de
`lib/actions/horarios.ts` lanza, ni para un no-admin ni para un admin sin
sesión de hoy que reconciliar.

Bug detectado en la verificación manual: la exportación de CSV salía
vacía. Causa: `vigente_desde`/`vigente_hasta` son columnas `date`, que `pg`
(a diferencia de PostgREST) parsea a objetos `Date`, no a texto
"YYYY-MM-DD" — comparar un `Date` con el string `hoy` mediante `<=`/`>=` da
siempre `false`, así que el filtro "vigente hoy" descartaba todas las filas
en la exportación y, por el mismo motivo, el chequeo de solapamiento contra
horarios ya existentes en la importación dejaba de detectar conflictos sin
ningún síntoma visible. Solución: castear ambas columnas a texto
(`::text`) en las dos consultas SQL. Detalle completo y el hallazgo
generalizable para futuras sub-issues de la #119 en `docs/DATABASE.md`,
sección "Driver Postgres directo" → "Columnas `date`/`timestamptz`
devueltas como objetos `Date`, no texto". `tests/api/exportarHorarios.test.ts`/
`importarHorarios.test.ts` ganan un caso cada uno (fila real en el CSV
exportado; solapamiento contra un horario ya existente en base de datos, no
solo en el mismo lote) que habría detectado el bug.

## Migración a pg — Cuadrante (techdebt #155)

Quinto módulo con llamadores reales del driver Postgres directo (sub-issue
119.7 de la épica #119). `app/entrenador/cuadrante/actions.ts`
(`cancelarCuadrante`, `deshacerCancelacionCuadrante` — único escritor real
que quedaba del módulo Cuadrante) invoca `cancelar_entrenamiento`/
`cancelar_ocurrencia_horario`/`deshacer_cancelacion_entrenamiento`/
`deshacer_cancelacion_ocurrencia` por SQL directo vía `lib/db/conTransaccion()`
en vez de `supabase.rpc()`.

A diferencia de las sub-issues #151-#154, aquí no hizo falta añadir ningún
chequeo de permiso explícito: las 4 funciones son `SECURITY DEFINER` y ya
comprueban permisos internamente contra `app_current_user_id()` (mismo
patrón que `borrar_entrenamiento_puntual()`/`borrar_horario_recurrente()` en
la #152/#154) — basta con invocarlas dentro de la transacción que fija
`app.current_user_id`. `app/admin/cuadrante/page.tsx`/
`app/entrenador/cuadrante/page.tsx` (lectura) quedan fuera de alcance,
mismo criterio que el resto de páginas de listado ya auditadas en sub-issues
anteriores (`admin/pabellones/page.tsx`, `admin/horarios/page.tsx`).

Test de regresión nuevo `tests/lib/cuadranteActions.test.ts` (mismo patrón
que `tests/lib/equiposActions.test.ts`/`horariosActions.test.ts`): cubre los
dos modos (`sesion`/`ocurrencia`) de ambas funciones — entrenador con
permiso, entrenador ajeno (`{ok:false}` con el mismo mensaje de permiso que
antes) y sin sesión de usuario (`{ok:false, error:'No autenticado'}`). Los
tests de `tests/rpc/` de las 4 funciones SQL no se han tocado — la lógica de
permisos en sí no cambia. No se ha hecho verificación manual en navegador
(no hay infraestructura de automatización de navegador en este entorno): la
confianza viene de `tests/lib/cuadranteActions.test.ts` invocando las
Server Actions reales contra el Supabase local real, sin mocks, cubriendo
los mismos dos caminos (código y permisos) que ejercitarían los botones
"Cancelar"/"Deshacer" de `/admin/cuadrante` y `/entrenador/cuadrante` — que
no se han tocado, solo su implementación interna.

## Independencia de Supabase — fase 1 (techdebt #118, cerrada)

Primera fase de la épica #33 ("Independencia de Supabase"): mover el
acceso a datos que hacían los Client Components directamente contra el SDK
de Supabase (navegador) a Server Actions (servidor), sin tocar Auth ni RLS
todavía. Los 26 Client Components identificados usan ya Server Actions,
organizadas una por módulo (auth, pabellones, equipos, horarios,
entrenadores, incidencias, cuadrante, sesión, puntual) — detalle completo
(fichero, funciones, componente sustituido) en `docs/ARCHITECTURE.md`,
sección "Server Actions". Quedan dos excepciones documentadas, cada una
acotada a una sola llamada directa al SDK: `FormularioIncidencia.tsx`
(issue #70, solo la subida de foto a Storage) y
`app/restablecer-contrasena/page.tsx` (inherente al flujo de enlace de
recuperación de Supabase, no depende de ninguna tarea futura).

Las dos rutas API que hacían de intermediario del módulo auth
(`/api/auth/comprobar-acceso`, `/api/auth/registrar-intento-login-bloqueado`)
y las 5 rutas de notificación por email (`/api/notificar-*`) se retiraron
por quedar sin ningún llamador; su lógica pasó a `lib/auth/accesoBloqueado.ts`
(ver `docs/DATABASE.md`, tabla `historial_intentos_acceso_bloqueado`) y a
llamadas directas a `lib/notificarIncidencia.ts` respectivamente. `proxy.ts`
se simplificó en consecuencia (ver `docs/ARCHITECTURE.md`, sección
"Proxy"). Brecha de cobertura conocida y deliberada: los tests de
integración de esas 5 rutas de notificación se borraron junto con ellas; la
propiedad de seguridad que probaban (control de acceso, que
`canceladoPorId`/`deshechoPorId` salga de la sesión) la conserva cada Server
Action resolviendo su propio `user.id`, sin test dedicado — ver
`docs/ARCHITECTURE.md`, sección "Tests".

Crónica completa módulo a módulo, incluidas las dos correcciones detectadas
al repasar el árbol completo antes de cerrar la historia
(`BotonDeshacerCancelacion.tsx` sin migrar, y `FormularioIncidencia.tsx`
dejado por error sin tocar salvo la excepción de Storage), en
`docs/historico/CURRENT_STATE.md`.

## Documentación reestructurada (techdebt #129)

Auditoría de coherencia de toda la documentación de `docs/` (y
`README.md`/`AGENTS.md`), tras acumular ya un número alto de historias sin
una revisión de conjunto. Corregidas tres incoherencias puntuales: el árbol
de `docs/` en `docs/ARCHITECTURE.md` no se citaba a sí mismo ni a la mitad
de sus hermanos; la cabecera de este documento quedaba 48 commits desfasada
respecto a su propio cuerpo; `docs/DocumentoParaProbarFlujo.md` (fichero
vacío, resto de la verificación manual del CI de la issue #66) quedó
abandonado dentro de `docs/` y se ha borrado. `docs/TODO.md` (1619 → 221
líneas) y `docs/DATABASE.md` (1003 → 783 líneas) se han reestructurado:
el primero mezclaba backlog pendiente con la crónica completa de 29 tareas
ya implementadas/corregidas, pese a declararse a sí mismo "solo tareas
pendientes"; el segundo repetía la narrativa completa de cada bug ya
cerrado (verificación, versiones descartadas) en la documentación de cada
función, en vez de una referencia corta de issue. La versión completa
anterior de ambos queda conservada en `docs/historico/` (carpeta nueva,
añadida a `.gitignore` — solo local, no se sube al repositorio).
`docs/schema.sql` no se ha tocado por ser un volcado técnico, no prosa de
documentación.

Segunda pasada de condensación (cierre de la techdebt #118): tras la fase 1
de "Independencia de Supabase" y el cierre de la fase 2 de la #68 (tests
funcionales), `docs/ARCHITECTURE.md` y `docs/CURRENT_STATE.md` habían
vuelto a acumular una narrativa módulo a módulo / issue a issue de ambas
historias, repetida casi igual entre los dos documentos. Se ha aplicado el
mismo criterio que la #129: las secciones "Server Actions" y "Tests" de
`docs/ARCHITECTURE.md`, y "Independencia de Supabase" y "Tests de
componentes" de este documento, quedan como referencia del estado actual
(tabla de ficheros/funciones, resumen de cobertura); la crónica completa
anterior de ambos documentos se conserva en `docs/historico/ARCHITECTURE.md`
y `docs/historico/CURRENT_STATE.md`.
