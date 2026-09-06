# Estado actual del proyecto

> Generado por auditoría automática del repositorio (código + `docs/schema.sql`).
> No reutiliza documentación anterior. Fuente: inspección directa del código el
> día indicado abajo.

**Última sincronización:** 2026-09-06 · `package.json` → `0.1.0` ·
última tarea revisada: `techdebt/118-mover-acceso-datos-navegador-servidor`
(fase 1 de la épica #33, cerrada del todo — ver sección "Independencia de
Supabase" más abajo).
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
2.112.4) · `nodemailer` 9.0.6 para email.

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

Hasta la historia #68, `vitest.config.mts` solo tenía tests de integración
contra Supabase local real (`tests/rpc`, `tests/api`) — ningún Client
Component tenía test funcional propio, pese a haber lógica de estado no
trivial en varios de ellos (bug #84, issues #71/#79/#80, todos detectados
manualmente). Se añadió un segundo proyecto de Vitest (`environment: 'jsdom'`,
React Testing Library, cliente de Supabase mockeado) bajo
`tests/components/`, cubriendo primero (fase 1) los componentes de mayor
historial de bugs: `FormularioHorarioEquipo`/`FilaHorarioEquipo`,
`ModalConflictoEntrenadorHabitual` + `lib/sincronizarEntrenadorHorario.ts`,
`BotonCancelarCuadrante`/`BotonDeshacerCuadrante`, `FormularioIncidencia` y
`BotonDeshacerCancelacion`. La fase 2 (sub-historias #121-#127) va cubriendo
el resto; la #121 (rama `techdebt/121-test-autenticacion`) añadió las 3
pantallas de autenticación (`PaginaLogin`, `PaginaRecuperarContrasena`,
`PaginaRestablecerContrasena`), centradas en que el bloqueo de un perfil
inactivo (issue #8) sea indistinguible de credenciales incorrectas/cuenta
inexistente en las tres; la #122 (rama
`techdebt/122-test-pantalla-sesion-entrenador`) añadió `PantallaSesion.tsx`
(contadores de balones, reasignación y su caso de pérdida de acceso, nota de
hora real, cancelar/deshacer cancelación con motivo y sus avisos, y
finalizar); la #123 (rama `techdebt/123-test-entreno-puntual`) añadió
`PaginaEntrenamientoPuntual` (`app/entrenador/puntual/page.tsx`): auto-
selección de cancha con un único resultado, cálculo/ajuste de la hora fin
por defecto, las cuatro validaciones antes de llamar a ninguna RPC (campos
incompletos, duración inválida, más de 3 horas, fecha/hora ya pasada), el
camino feliz con el payload exacto a `crear_entrenamiento_puntual`
(incluido el tipo de balón según la liga del equipo, también con "Otro
equipo del club…"), el flujo de conflicto de horario con `confirm()`
(aceptado y rechazado) y el aviso por email al gestor de material cuando la
RPC deja creada la incidencia de conflicto, y el manejo de error de ambas
RPC; y la #124 (rama `techdebt/124-test-crud-equipos`) añadió los 4 Client
Components del CRUD de equipos: `FormularioEquipo`/`FilaEquipo`
(`app/admin/equipos/` — alta, edición inline y borrado de un equipo,
errores `23505`/`23503` incluidos) y `EditarEntrenadoresEquipo`/
`FilaEntrenamientoPuntual` (`app/admin/equipos/[id]/` — asignación de
entrenador principal/segundo y borrado de un entrenamiento puntual, con su
aviso por email de conflicto resuelto); y la #125 (rama
`techdebt/125-test-crud-pabellones`) añadió los 4 Client Components del
CRUD de pabellones y canchas (`app/admin/pabellones/`):
`FormularioPabellon`/`FilaPabellon` (alta con 1 o 2 canchas, edición
inline y borrado de un pabellón) y `FilaCancha`/`FormularioCancha`
(edición, borrado y alta de una cancha adicional, con su inventario de
balones V4000/V5000); y la #126 (rama
`techdebt/126-test-horarios-planificados`) añadió los 4 Client Components
de "horarios planificados" en vista plana e importación CSV:
`SelectoresHorario`/`FormularioHorario`/`FilaHorario`
(`app/admin/horarios/`) — alta, edición inline con el mismo mecanismo de
cambio de entrenador habitual que `FilaHorarioEquipo` (issues #71/#79,
salvo que aquí no hay comprobación de solapamiento en cliente antes de
guardar) y borrado vía RPC `borrar_horario_recurrente`; y
`PaginaImportarHorarios` (`app/admin/cuadrante/importar/page.tsx`) —
estado del botón según haya archivo elegido, payload a
`/api/importar-horarios`, resumen de resultados, error de la API y
descarga de la plantilla de ejemplo; y la #127 (rama
`techdebt/127-ultimos-test-funcionales`) añadió los últimos Client
Components pendientes: `FilaEntrenador`/`FormularioEntrenador`
(gestión de entrenadores, admin), `FilaIncidencia` (resolución de
incidencias, admin), `BotonCerrarSesionAdmin`/`BotonCerrarSesion` y, aunque
no formaba parte del alcance de la issue #127 en GitHub, también
`BotonBorrarPuntual` (`app/admin/cuadrante/`) — era el único Client
Component de los 30 que seguía sin test, así que se cubrió en la misma
rama para no dejar el 30/30 incompleto. En total, los **30 de 30** Client
Components del repositorio tienen ya test funcional propio — fase 2 de la
techdebt #68 cerrada del todo. Detalle técnico completo (por qué dos
proyectos, qué mockea el nuevo, qué cubre cada issue) en
`docs/ARCHITECTURE.md`, sección "Tests". `npm run test` sigue ejecutando
toda la suite (ambos proyectos) sin cambios de comando.

## Independencia de Supabase — fase 1 (techdebt #118, cerrada)

Primera fase de la épica #33 ("Independencia de Supabase"): mover el acceso
a datos que hoy hacen los Client Components directamente contra el SDK de
Supabase (navegador) a Server Actions (servidor), sin tocar Auth ni RLS
todavía. Módulo **auth completado** (rama
`techdebt/118-mover-acceso-datos-navegador-servidor`): `lib/actions/auth.ts`
(`cerrarSesion`, `iniciarSesion`, `solicitarRecuperacion`,
`restablecerContrasena`) sustituye las llamadas directas al SDK de
`app/login/page.tsx`, `app/recuperar-contrasena/page.tsx`,
`app/restablecer-contrasena/page.tsx`, `BotonCerrarSesion.tsx` y
`BotonCerrarSesionAdmin.tsx` (estos dos, además, unificados en una sola
Server Action — antes tenían código cliente idéntico). Las dos rutas API
que hacían de intermediario (`/api/auth/comprobar-acceso`,
`/api/auth/registrar-intento-login-bloqueado`) se retiraron por quedar sin
llamador, su lógica pasó a `lib/auth/accesoBloqueado.ts` (ver
`docs/DATABASE.md`, tabla `historial_intentos_acceso_bloqueado`), y
`proxy.ts` se simplificó en consecuencia (ver `docs/ARCHITECTURE.md`,
sección "Proxy").

Dos excepciones documentadas explícitamente en el código y en
`docs/ARCHITECTURE.md` (ambas dejan algún `'use client'` llamando al SDK
directamente, a propósito):
- `FormularioIncidencia.tsx` (comentario en la issue #70): solo para
  `auth.getUser()` + `supabase.storage` — la subida de fotos es alcance de
  la #70, no de esta historia; se cierra cuando se aborde esa historia.
- `app/restablecer-contrasena/page.tsx` (bug detectado probando a mano tras
  la migración, corregido en la misma rama): sigue instanciando
  `crearClienteSupabase()` en un `useEffect` sin usarla para ninguna
  llamada — es quien procesa el token de sesión que el enlace de
  recuperación lleva en el fragmento de la URL (invisible para el
  servidor); sin ella no hay sesión que el Server Action pueda ver y
  `updateUser()` falla siempre. A diferencia de la de incidencias, esta no
  se cierra con ninguna tarea futura — es inherente al propio flujo de
  enlace de recuperación de Supabase.

Módulo **pabellones completado** (mismo branch): `app/admin/pabellones/actions.ts`
(`crearPabellon`, `actualizarPabellon`, `borrarPabellon`, `actualizarCancha`,
`borrarCancha`, `crearCancha`) sustituye las llamadas directas al SDK de
`FormularioPabellon.tsx`, `FilaPabellon.tsx`, `FilaCancha.tsx` y
`FormularioCancha.tsx` — incluida la traducción de errores de FK
(`mensajeErrorBorrado`), que ahora se resuelve en la propia Server Action, no
en el componente.

Módulo **equipos completado** (mismo branch): `app/admin/equipos/actions.ts`
(`crearEquipo`, `actualizarEquipo`, `borrarEquipo`) para `FilaEquipo.tsx`/
`FormularioEquipo.tsx`, y `app/admin/equipos/[id]/actions.ts`
(`actualizarEntrenadoresEquipo`, `borrarEntrenamientoPuntual`,
`comprobarSolapamientoHorarios`, `crearHorarioEquipo`, `guardarHorarioEquipo`,
`borrarHorarioEquipo`) para los 4 componentes de la ficha de equipo
(`EditarEntrenadoresEquipo.tsx`, `FilaEntrenamientoPuntual.tsx`,
`FilaHorarioEquipo.tsx`, `FormularioHorarioEquipo.tsx`). Incluye dos cambios
compartidos con el módulo horarios (todavía sin migrar del todo):
- `lib/actions/horarios.ts` (nuevo) — `comprobarReasignacionSesionPlanificadaHoy()`
  y `sincronizarEntrenadorSesionPlanificadaHoy()`, usadas por el hook
  `useDecisionCambioEntrenador()`/`sincronizarEntrenadorSesionDeHoy()`
  (`lib/sincronizarEntrenadorHorario.ts`, issues #71/#79), que ya no recibe
  el `SupabaseClient` del navegador como parámetro. `FilaHorario.tsx`
  (`app/admin/horarios/`, sin migrar) también usa este hook compartido y se
  ha ajustado a la nueva firma en sus dos puntos de llamada, sin migrar el
  resto de sus propias llamadas al SDK.
- Los avisos por email de "conflicto resuelto"
  (`notificarConflictoResuelto()`) y "cambio de entrenador" para hoy
  (`notificarCambioEntrenadorSesion()`) ya no se disparan con `fetch()` a
  `/api/notificar-conflicto-resuelto`/`/api/notificar-cambio-entrenador-sesion`
  desde estas Server Actions — al correr ya en el servidor, se llama
  directamente a las funciones de `lib/notificarIncidencia.ts` (mismo
  patrón que `lib/generarSesiones.ts`). En este punto de la migración esas
  dos rutas API seguían vivas para los módulos aún sin migrar; al cerrarse
  la #118 del todo (ver más abajo) se retiraron las 5 rutas de
  notificación, sin ningún llamador ya.

Módulo **horarios (vista plana) completado** (mismo branch):
`app/admin/horarios/actions.ts` (`crearHorario`, `guardarHorario`,
`borrarHorario`) sustituye las llamadas directas al SDK de
`FormularioHorario.tsx` y `FilaHorario.tsx` — este último ya usaba, desde el
módulo equipos, el hook compartido `useDecisionCambioEntrenador()` migrado
a Server Actions; ahora también su propio `.update()`/RPC de borrado están
migrados, cerrando del todo este componente.

Módulo **entrenadores completado** (mismo branch):
`app/admin/entrenadores/actions.ts` (`actualizarNombreEntrenador`,
`alternarActivoEntrenador`, `enviarEnlaceRestablecerContrasena`) sustituye
las llamadas directas de `FilaEntrenador.tsx` — `FormularioEntrenador.tsx`
ya estaba fuera de alcance (usa `fetch()` a `/api/entrenadores`, no el SDK).
Nuevo `lib/origenPeticion.ts` (`origenActual()`, extraído de
`lib/actions/auth.ts` para reutilizarlo aquí): construye la URL de
`redirectTo` de `resetPasswordForEmail` a partir de `headers()`, sin
depender de `window.location.origin` (no existe en el servidor).

Módulo **incidencias completado** (mismo branch):
`app/admin/incidencias/actions.ts` (`actualizarEstadoIncidencia`) sustituye
la única llamada directa de `FilaIncidencia.tsx` (alternar abierta/resuelta).
`app/entrenador/incidencia/nueva/actions.ts` (`cargarContextoIncidencia`,
`crearIncidencia`) sustituye en `FormularioIncidencia.tsx` la carga de
contexto y el envío de la incidencia — al repasar el árbol completo antes
de cerrar la #118 se detectó que este fichero se había dejado por error
sin tocar del todo al principio; el acuerdo con Oiane (issue #70) solo
pedía dejar como excepción la subida de foto a Storage, no el resto.

Módulo **cuadrante completado** (mismo branch): nuevo
`app/entrenador/cuadrante/actions.ts` (`cancelarCuadrante`,
`deshacerCancelacionCuadrante`) sustituye las llamadas directas de
`BotonCancelarCuadrante.tsx`/`BotonDeshacerCuadrante.tsx` (compartidos con
`app/entrenador/page.tsx`); `BotonBorrarPuntual.tsx`
(`app/admin/cuadrante/`) reutiliza directamente `borrarEntrenamientoPuntual()`
del módulo equipos (`app/admin/equipos/[id]/actions.ts`) en vez de duplicar
la misma Server Action. Los avisos de "hueco liberado"/"hueco ocupado"
(`notificarHuecoLiberado()`/`notificarHuecoOcupado()`) ya no pasan por
`fetch()` a sus rutas API — se llaman directamente, mismo patrón que el
resto de módulos.

Módulos **sesión y puntual completados** (mismo branch), y con ellos **la
#118 queda cerrada del todo — los 26 Client Components identificados usan ya
Server Actions**: `app/entrenador/sesion/[id]/actions.ts`
(`actualizarBalonesRecibidos`, `actualizarBalonesPerdidos`, `reasignarSesion`,
`guardarNotaHorario`, `cancelarEntrenamientoSesion`,
`deshacerCancelacionSesion`, `finalizarSesion`) sustituye las 8 llamadas
directas de `PantallaSesion.tsx`; `app/entrenador/puntual/actions.ts`
(`cargarDatosEntrenamientoPuntual`, `comprobarConflictoHorarioPuntual`,
`crearEntrenamientoPuntual`) sustituye las 7 de
`app/entrenador/puntual/page.tsx`, incluida la carga inicial de datos
(antes en un `useEffect` con 3 consultas en paralelo). De paso se detectó
(al hacer el repaso final de todo el árbol de componentes) un componente
que se había quedado fuera de los módulos anteriores:
`BotonDeshacerCancelacion.tsx` (usado desde `app/entrenador/page.tsx`, con
lógica equivalente pero separada de la de `PantallaSesion.tsx`) — reutiliza
directamente `deshacerCancelacionCuadrante()` del módulo cuadrante
(`modo: 'sesion'`), sin duplicar la Server Action.

**Excepciones que quedan, documentadas y acotadas a una sola llamada cada
una** (ver sección "Server Actions" de `docs/ARCHITECTURE.md`):
`FormularioIncidencia.tsx` (issue #70, solo la subida de foto a Storage) y
`app/restablecer-contrasena/page.tsx` (inherente al flujo de enlace de
recuperación, no depende de ninguna tarea futura).

**Rutas API de notificación retiradas**: al completarse todos los módulos,
`/api/notificar-incidencia`, `/api/notificar-conflicto-resuelto`,
`/api/notificar-cambio-entrenador-sesion`, `/api/notificar-hueco-liberado` y
`/api/notificar-hueco-ocupado` se quedaron sin ningún llamador (todo el
código que les hacía `fetch()` ahora llama directamente a la función
correspondiente de `lib/notificarIncidencia.ts`) y se borraron, junto con
sus tests de integración (`tests/api/notificar*.test.ts`, que probaban el
control de acceso de cada ruta). Esa propiedad de seguridad — quién puede
disparar el aviso, y que `canceladoPorId`/`deshechoPorId` salga de la
sesión, nunca del cuerpo de la petición — la conserva cada Server Action
resolviendo su propio `user.id` con `crearClienteSupabaseServidor()`, pero
ya no tiene un test de integración dedicado — brecha de cobertura conocida,
ver `docs/ARCHITECTURE.md` sección "Tests".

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
