# Deportista y Familia

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Deportista (épica #430)

Componentes en `components/deportista/` (no en `components/ui/`: no son de
uso genérico en el resto de la app, mismo criterio que `components/resumen/`
de la épica #377). Integrados en `app/deportista/page.tsx` desde la issue
#433 (siguen también visibles en `/design-system`).

* docs/mockups/components/proximoEntrenamiento.png / detalleProximoEntrenamiento.png
  (`ProximoEntrenamientoCard`/`DetalleProximoEntrenamientoModal`, issue
  #435): tarjeta con icono en círculo `bg-club/10` (mismo patrón que
  `KpiCard`, no la caja sólida de `BloqueHoyEnElClub`), fecha/hora, lugar
  (`MapPin`) y dos acciones — "Cómo llegar" (enlace real a Google Maps con
  la dirección del pabellón, `lib/mapas/enlaceComoLlegar.ts`) y "No puedo
  asistir" (abre el detalle con "No puedo ir" preseleccionado, para no
  duplicar el formulario de motivo/Guardar). Toda la tarjeta salvo esas dos
  acciones abre el modal de detalle. El modal reutiliza `Modal` (issue
  #203) como envoltorio pero con composición propia (sin su `titulo`
  estándar): recuadro con mapa embebido real (issue #438,
  `lib/mapas/enlaceComoLlegar.ts` → `enlaceEmbedMapa()` — iframe
  `output=embed` sin API key, gratis y sin gestión de proyecto/facturación
  de Google Cloud) cuando hay dirección o nombre de pabellón; si no hay
  ninguno de los dos se mantiene el marcador de posición (`MapPin`), badge
  de tipo
  (`StatusBadge` tono `exito`), toggle "¿Asistirás?" (`Check`/`CircleX`,
  mismo patrón de botones seleccionables que "Tipo de incidencia" en
  `IncidentForm`) y `FormField` de motivo opcional. Los botones de
  asistencia y el campo de motivo solo quedan deshabilitados cuando ni
  `entrenamiento.eventoId` ni `entrenamiento.horarioPlanificadoId` existen
  (issue #540, sub-issue del análisis #458): si el entrenamiento todavía no
  tiene fila en `eventos` (un horario recurrente futuro no se materializaba
  hasta que el entrenador visitaba su Inicio ese mismo día) pero sí se sabe
  su `horarioPlanificadoId`+`fecha`, "Guardar" la materializa bajo demanda
  en la misma transacción en la que se guarda la respuesta — no se simula un
  guardado que no persiste nada. "Guardar" llama a
  `POST /api/deportistas/asistencia`, que envuelve
  `registrarRespuestaAsistenciaDeportista` (issue #432). Bugfix #686 (vale
  también para el modal de partido): "Guardar" con éxito cierra el modal y
  refresca la página — no hay mensaje "Respuesta guardada", la confirmación
  es el badge de la tarjeta —; cerrar (clic fuera o Escape) con una
  respuesta sin guardar pide confirmación con `useConfirmacion` («Salir sin
  guardar», el mismo `ModalConfirmacion` que el resto de la app).
* docs/mockups/components/proximoPartido.png / detalleProximoPartido.png
  (`ProximoPartidoCard`/`DetalleProximoPartidoModal`, issue #436): mismo
  patrón de tarjeta/modal que "Próximo entrenamiento", con icono `Trophy` en
  vez de `CalendarDays`. A diferencia de esa tarjeta, `partidos.evento_id` es
  `NOT NULL` desde su creación, así que `eventoId` nunca falta y el toggle
  de asistencia nunca se deshabilita por evento no materializado. Issue
  #437 (decisión explícita del usuario): el modal ya tiene el mismo toggle
  confirmado/rechazado (`Check`/`CircleX`) + `FormField` de motivo +
  "Guardar" que el de entrenamiento, apartándose a propósito del mockup
  `detalleProximoPartido.png` — ese mockup solo mostraba "Avisar ausencia"
  sin confirmación en positivo, pero los criterios de aceptación de la #437
  piden "Sí asistiré" también para partidos. "Avisar ausencia" de la
  tarjeta abre el modal con "No puedo ir" preseleccionado (mismo patrón que
  "No puedo asistir" del entrenamiento) en vez de disparar la acción
  directamente. El botón
  "Ver en Google Maps" del modal es sólido (`bg-club`), a diferencia del
  outline "Cómo llegar" del resto de la app — así lo pide este mockup en
  concreto. El badge de tipo (mockup: pastilla verde "Liga") y la fila
  "Tipo" de "Información del partido" reutilizan
  `tipoLiga`/`claseTipoLiga`/`TIPOS_LIGA` de `lib/clasificacionEquipos.ts`
  en vez del texto literal del mockup — mismo criterio ya fijado por el
  usuario para `BloqueProximosPartidos` (issue #382, ver más abajo): "Liga"
  no es una distinción que exista en `partidos`, y el tipo de liga real del
  equipo sí. "Categoría" combina la categoría del equipo con el grupo de la
  competición sincronizada enlazada al partido (`competiciones.grupo` vía
  `partidos.competicion_id`), si la hay — solo la categoría en partidos
  manuales/amistosos, sin grupo que mostrar. El mockup muestra los escudos
  reales de ambos equipos — issue #460: se muestran solo cuando el partido
  viene de una competición sincronizada (`partidos.origen = 'sincronizado'`)
  y el proveedor dio el id de club de ambos equipos (`club_id_externo`/
  `rival_club_id_externo`) y su propio código (`proveedorCode`, issue #505),
  vía `GET /api/escudos/[proveedor]/[clubIdExterno]` (proxy de
  `FMVBAdapter.obtenerEscudoFMVB`/`RFEVBAdapter.obtenerEscudoRFEVB`,
  docs/ARCHITECTURE.md); en partidos
  manuales/amistosos, o si la imagen falla al cargar (`onError`), se
  mantiene el icono `Shield` neutro en vez de simular un escudo que no
  existe. Este modal no lleva recuadro de mapa embebido (a diferencia del de
  entrenamiento): el
  mockup `detalleProximoPartido.png` no lo trae, así que no se añade uno
  nuevo (issue #438 — el mockup prevalece). "Ver en Google Maps"/"Google
  Maps" (issue #438) también aparece en un partido de visitante cuando
  `partidos.direccion` está rellena (docs/DATABASE.md) — sin ella, solo se
  muestra `lugar` en texto libre, sin botón.
* Issue #437: ambas tarjetas (`ProximoEntrenamientoCard`/`ProximoPartidoCard`)
  muestran un `StatusBadge` (tono `exito`/`error`, junto al `ChevronRight`)
  cuando el deportista ya tiene una respuesta guardada para ese evento
  (`respuestaActual` de `obtenerProximoEntrenamientoDeportista`/
  `obtenerProximoPartidoDeportista`), y el modal correspondiente precarga el
  toggle/motivo con ella. Sin esto, "el jugador puede modificar su
  respuesta antes del evento" (criterio de aceptación de la #437) solo
  existía a nivel de `upsert` en `registrarRespuestaAsistenciaDeportista`
  (issue #432) — la interfaz siempre partía en blanco al reabrir. El botón
  rápido de la tarjeta ("No puedo asistir"/"Avisar ausencia", que
  preselecciona `rechazado`) sigue ganando sobre la respuesta guardada: es
  una intención explícita y más reciente del propio clic.
* Feature #546 (sin mockup): con convocatoria generada, `ProximoPartidoCard`
  añade un `StatusBadge` "En convocatoria" (tono `exito`) o "Fuera de
  convocatoria" (tono `error`) a la derecha de "Equipo vs Rival" (no en la
  cabecera: junto al de la respuesta truncaba "Próximo partido"), y
  `DetalleProximoPartidoModal` lo pone a la derecha de "¿Asistirás?". Fuera
  de convocatoria, "Avisar ausencia", el toggle, el motivo y "Guardar" se
  deshabilitan (`opacity-50`, `cursor-not-allowed`) y una línea explica que
  el entrenador no la ha incluido. Sin convocatoria, nada cambia. Las filas
  de las listas de partidos no llevan etiqueta.
* docs/mockups/components/miSemana.png (`MiSemanaCard`, issue #439): resumen
  compacto de 7 días (lunes-domingo) sobre `obtenerMiSemanaDeportista` — no
  sustituye a `/deportista/calendario` (criterio de aceptación de la #439).
  Cabecera propia (icono `CalendarDays` + "Mi semana", sin círculo, mismo
  patrón que `BloqueProximosPartidos`) con `WeekSelector` en su nueva
  variante `compacta` (issue #439: rango + flechas sin borde, sin botón
  "Hoy" — el mockup no lo lleva y no cabe la variante `completa` en una
  tarjeta estrecha; prop nueva en vez de un componente aparte, mismo
  criterio que `SelectorPabellonCancha`). Cada día: fondo neutro y "–" sin
  eventos; `bg-club/10`/`text-club` y "ENTRENAMIENTO" con entrenamiento;
  `bg-competicion/20`/`text-ink` y "PARTIDO" con partido (el amarillo
  institucional #F2C230 tiene muy poco contraste como color de texto,
  ~1.7:1 — mismo criterio que `StatusBadge` tono `advertencia`, no una
  excepción nueva). Tres decisiones explícitas del usuario, ninguna cubierta
  por el mockup: (1) el día "hoy" lleva además un borde `border-club` más
  grueso — el mockup de la tarjeta no lo muestra (confirmado también contra
  `VistaJugador_Desktop.png`, que sitúa esa misma tarjeta en el dashboard
  completo con la fecha de hoy visible en la cabecera de la página: ahí
  tampoco lleva ningún tratamiento especial), pero la tarjeta aislada no
  tiene, como el dashboard completo, una fecha de hoy visible en otro sitio
  de la pantalla; (2) un día con entrenamiento y partido a la vez (caso no
  cubierto por el mockup) divide la franja de estado en dos mitades
  apiladas — entrenamiento arriba, partido abajo —, cada una
  independientemente pulsable, en vez de que un tipo gane sobre el otro;
  (3) un evento cancelado no se oculta ("–"): el día se sigue mostrando
  teñido con `opacity-60` y la etiqueta cambiada a "Cancelado" en
  `text-danger` — mismo criterio que `TrainingCard`, no un estado nuevo —
  para que se note que "pasó algo" en vez de que la actividad desaparezca
  sin más; no es pulsable (nada que confirmar de un evento que no va a
  ocurrir). Por debajo de `md:` las etiquetas se abrevian ("Entreno" en vez
  de "Entrenamiento", "Cancel." en vez de "Cancelado") para no desbordar la
  celda — "Partido" ya cabe igual en ambos anchos. Al pulsar un día se abre
  el mismo modal de detalle que `ProximoEntrenamientoCard`/
  `ProximoPartidoCard` (`DetalleProximoEntrenamientoModal`/
  `DetalleProximoPartidoModal`), con el entrenamiento/partido más próximo de
  ese día entre los activos (o el cancelado, si todos lo están) — reutiliza
  esos componentes en vez de crear una vista de detalle nueva. No es
  pulsable sin evento activo. La versión responsive completa de "Mi semana"
  como pantalla propia (mini-tira de días + lista, ver
  `VistaJugador_Mobile.png`) queda fuera de esta issue — es la "siguiente
  sub-issue" que menciona el propio cuerpo de la #433, todavía sin número.
* docs/mockups/components/miEquipo.png / detalleMiEquipo.png (`MiEquipoCard`/
  `DetalleMiEquipoModal`, issue #441): el mockup rotula la tarjeta "Tu
  equipo"; se cambia a "Mi equipo" por coherencia con el resto del
  dashboard (lo pide la propia issue). Toda la tarjeta abre
  `DetalleMiEquipoModal` (mismo patrón que `ProximoPartidoCard`), salvo las
  pestañas propias (`stopPropagation`, cambian solo el contenido visible
  dentro de la tarjeta, no abren el modal). Ninguno de los dos mockups
  muestra el contenido de las pestañas "Cuerpo técnico"/"Información" (solo
  "Jugadores" aparece activa en ambos) — tres decisiones explícitas del
  usuario ante ese hueco: (1) "Cuerpo técnico" muestra entrenador principal +
  secundario (`equipos.entrenador_principal_id`/`entrenador_secundario_id`,
  únicos roles que existen en el modelo de datos); (2) "Información" muestra
  la ficha del equipo (categoría/género/grupo/tipo de liga) vía
  `InfoBlockCampo` (`components/ui/InfoBlock.tsx`); (3) el avatar del propio
  deportista (`jugador.esYo`) se destaca en verde sólido sobre el resto en
  gris en la tarjeta resumen — con significado ("soy yo" dentro de mi
  equipo), no decorativo. Issue #504 (corrige la #441): en la tarjeta
  resumen ese avatar propio pasa además a aparecer siempre en primer lugar
  de la fila (antes seguía el orden por dorsal/nombre del backend); en el
  modal de detalle su fila también se resalta ahora con `bg-club/10` (mismo
  criterio que la fila propia de `ClasificacionCard`) — sustituye a la
  decisión anterior de dejar "todos los avatares iguales" en el modal, tal
  cual el mockup. El avatar de esa fila usa además el mismo criterio de color
  que la fila de avatares de la tarjeta resumen (verde sólido para `esYo`,
  gris para el resto) — con todos los avatares en verde sólido, como antes,
  el resaltado de la fila pasaba desapercibido. Y todas las filas de
  `ListaJugadores` usan el mismo padding vertical (se quita el
  `first:pt-0 last:pb-0` que tenían solo para no añadir aire de más
  arriba/abajo de la lista): recortarlo justo en el extremo que coincidía con
  la fila resaltada dejaba el fondo `bg-club/10` descuadrado, sin el mismo
  margen arriba y abajo del avatar. También por la #504, el dorsal de `ListaJugadores` pasa a
  ser la primera columna en vez de la última que muestra el mockup —
  decisión explícita de la issue, no una reinterpretación. Y, en la tarjeta
  resumen, la fila de avatares deja de recortar a un número fijo: desde que
  `DeportistaGridPrincipal` (issue #510) sincroniza el alto de esta fila con
  la columna derecha, sobraba espacio en blanco bajo los 5 avatares
  originales — ahora se calcula (mismo patrón `ResizeObserver` que
  `DeportistaGridPrincipal`/`ResumenGridPrincipal`) cuántos caben de verdad
  en el espacio disponible, dejando "+N Ver todos" solo cuando no quepan
  todos. La posición de cada jugador en
  el modal combina `POSICIONES` (`lib/posicionesDeportista.ts`, issue #281)
  en vez del texto literal gendered del mockup ("Colocadora", "Líbero"…) —
  mismo criterio inclusivo ya fijado en ese catálogo. Sin escudo por equipo
  en el modelo de datos: se reutiliza el del club, vía el proxy
  `/api/escudos/[proveedor]/[clubIdExterno]` con el id del club del
  proveedor de la competición enlazada de este equipo en su temporada
  (Temporadas › Organizadores, feature #751; antes una variable de entorno,
  issue #505) — mismo mecanismo que
  `ClasificacionCard`/`DetalleProximoPartidoModal` (issues #460/#477/#479),
  con `clubes.escudo_url` como respaldo manual si no hay competición
  enlazada de un proveedor con escudo, o ese id no está configurado —
  coherente con que solo existe un club — si el proyecto pasa a
  multi-club de verdad habrá que revisar. Un deportista puede tener alta
  activa en más de un equipo (convocatorias puntuales); sin mockup que
  contemple varios a la vez, la tarjeta muestra el primero de la lista
  (mismo orden que `obtenerFichaDeportista`, por nombre).
  `SegmentTabs` (`components/ui/SegmentTabs.tsx`, issue #276) se amplía en
  vez de crear un componente nuevo para las pestañas de subrayado en estado
  local que pide este mockup: `icono` pasa a opcional y se añade
  `variante?: 'pildora' | 'subrayado'` (`'pildora'` por defecto, sin cambios
  para el uso existente en `/admin/personas`) — mismo criterio que
  `WeekSelector`/`SelectorPabellonCancha`.
* docs/mockups/components/clasificacion.png / detalleClasificacion.png
  (`ClasificacionCard`/`DetalleClasificacionModal`, issue #442): a
  diferencia del resto de tarjetas del dashboard, el mockup solo marca "Ver
  completa" como punto de entrada al modal — el resto de la tarjeta no es
  interactivo (la propia issue lo pide así, no es una interpretación
  distinta al criterio de `MiEquipoCard`/`ProximoPartidoCard`). Sin
  conectividad con el organizador (`clasificaciones` vacío) se sustituye la
  tarjeta entera por el `EmptyState` "Clasificación no disponible" que pide
  la issue, no un estado vacío específico. El mockup del modal tiene dos
  pestañas, "Clasificación" y "Resultados"; los criterios de aceptación de
  la #442 no pedían "Resultados" (solo posición/equipo/puntos/PJ/resaltado/
  enlace) — decisión explícita del usuario: quedó fuera de esa issue, como
  sub-issue aparte (#467, ver más abajo), y el modal no montaba ningún
  `SegmentTabs` mientras solo hubiera una pestaña funcional. El desplegable
  "Cadete · Grupo A" del mockup
  (nota "Preparado para múltiples competiciones" de la propia issue)
  también decisión explícita del usuario: con más de una clasificación
  disponible (varios equipos del deportista, o un equipo en varias
  competiciones) se muestra un `<select>` nativo (mismo estilo que
  `FilterBar`) para elegir cuál ver; con una sola, texto plano igual que en
  la tarjeta — la propia tarjeta del mockup no tiene desplegable, solo el
  modal. Ninguna de las dos pantallas del mockup tiene escudo/color por
  equipo rival en el modelo de datos (`clasificaciones.equipo_nombre` es
  texto libre sin id ni imagen, a diferencia de `equipos`/`clubes`): no se
  inventan colores ni iconos decorativos por fila que el mockup muestra
  pero el modelo de datos no respalda — la tabla (`TablaClasificacionCompacta`,
  exportada desde `ClasificacionCard.tsx` y reutilizada por el modal) pinta
  Pos/Equipo/Pts/PJ/PG/PP (expandida en el modal desde la feature #742, ver
  §"Clasificación compacta y expandida"), con la fila del equipo propio
  resaltada en verde (`bg-club/10`, texto `text-club` en negrita), sin
  `DataTable`: ningún mockup de esta issue reproduce ese estilo de tabla
  administrativa. La tarjeta
  recorta a los primeros por posición y añade el equipo propio al final
  si queda fuera de ese recorte (sin mockup para ese caso, pero necesario
  para cumplir el criterio de aceptación "Resaltar el equipo del jugador"
  cuando no va entre los primeros); el modal muestra la lista completa,
  sin recorte. Issue #516 (corrige la #442): ese recorte deja de ser fijo a
  5. Desde que `DeportistaGridPrincipal` (issue #510) sincroniza el alto de
  la fila "Mi equipo"/Clasificación con la columna derecha, sobraba espacio
  en blanco bajo la tabla de 5 filas — mismo problema, mismo patrón
  `ResizeObserver` que ya resolvió esto para la fila de avatares de
  `MiEquipoCard` (issue #504): se calcula cuántas filas caben de verdad en
  el espacio disponible (`ALTURA_CABECERA_TABLA_PX`/`ALTURA_FILA_TABLA_PX`,
  estimadas por CSS, no medidas en el navegador).
* Pestaña "Resultados" de `detalleClasificacion.png` (issue #467, sub-issue
  de la #442): el mockup solo llega a marcar la pestaña como existente
  (`SegmentTabs`, `variante="subrayado"`, sin iconos — a diferencia de
  `DetalleMiEquipoModal`, aquí el mockup no los tiene), su contenido no
  está especificado en ningún mockup. `ListaResultadosCompacta`
  (`components/deportista/ListaResultados.tsx`) se construye a mano con el
  mismo criterio que `TablaClasificacionCompacta`: una fila por partido
  jugado (rival, fecha, marcador en sets), sin componente nuevo en
  `components/ui/`. El marcador (`sets_favor`-`sets_contra`, issue #467,
  `obtenerResultados.ts`) sigue la perspectiva del equipo propio, igual que
  `rival` — verde (`text-club`) si se ganó, rojo (`text-danger`) si se
  perdió, `text-text-secondary` con `—` si el proveedor no distinguió más
  que el estado (`ManualAdapter`/`CSVAdapter`, o un partido `finalizado`
  sincronizado antes de esta issue). Solo partidos `sincronizado` (un
  partido manual no tiene marcador real que mostrar).
* docs/mockups/components/misProximosPartidos.png / calendarioPartidos.png /
  detalleCalendarioPartidos.png (`CalendarioPartidosCard`/
  `DetalleCalendarioPartidosModal`, issue #444): un único componente para
  los dos primeros mockups, `título`/`icono` por props (lo pide la propia
  issue) — "Tus próximos partidos" con `Trophy`, "Calendario de partidos"
  con `CalendarDays` (issue #488: en el dashboard la segunda tarjeta pasó a
  llamarse "Últimos resultados", icono `History`, ver más abajo — el mockup
  `calendarioPartidos.png` sigue documentando la composición visual de la
  fila, solo cambian título/icono/filtro). Fila con el mismo patrón que `BloqueProximosPartidos`
  (issue #382), salvo un detalle propio de este mockup: la casilla de fecha
  va rellena (`bg-club/10`, sin borde) con día de la semana, número y mes en
  `text-club`, igual que `BloqueProximosPartidos` (el mock la establece
  rellena, no con el mismo fondo que la tarjeta). Los descansos (rival
  «DESCANSA») no cuentan como próximos (sí salen en el calendario completo). El badge de cada fila (y las
  pestañas "Todos"/"Liga"/"Amistoso" del mockup del modal) reutilizan el
  `tipoLiga` real del equipo (`claseTipoLiga`/`TIPOS_LIGA`) en vez de esa
  distinción literal — decisión explícita del usuario, mismo criterio ya
  fijado para `ProximoPartidoCard`/`BloqueProximosPartidos`/
  `DetalleProximoPartidoModal` (ver más arriba en esta sección): "Liga"/
  "Amistoso" no es una distinción que exista en `partidos`. Las pestañas del
  modal son "Todos" + un tab por cada `tipoLiga` presente entre los
  partidos del deportista, no un `Liga`/`Amistoso` fijo.
  Regla propia de la issue #444 ("solo tiene sentido si existe calendario
  de partidos... si no lo hay, aparecerán solo los resultados históricos"):
  la tarjeta muestra los próximos partidos no cancelados; si no hay
  ninguno, cae a los resultados ya jugados (más reciente primero, con
  marcador en sets en vez de hora/instalación) — sin mockup propio para ese
  estado, mismo criterio de fila a mano que el resto del componente.
  `obtenerCalendarioPartidosDeportista` (issue #432) se amplió con los
  mismos campos que ya devuelve `obtenerProximoPartidoDeportista`
  (`eventoId`, `tipoLiga`, `categoria`, `competicionGrupo`, `direccion`/
  `pabellonDireccion`, `respuestaActual`) más `setsFavor`/`setsContra`
  (mismo criterio que `obtenerResultados.ts`, issue #467).
  "Ver todos" abre `DetalleCalendarioPartidosModal` (mockup
  `detalleCalendarioPartidos.png`): navegación por mes (construida a mano,
  empieza en el mes actual — sin componente reutilizable para esto,
  `WeekSelector` es semánticamente de semanas) y, a diferencia de la
  tarjeta, sí muestra los partidos `cancelado` (calendario completo de
  temporada, no un resumen de próximos) — mismo criterio que `MiSemanaCard`/
  `TrainingCard` con un evento cancelado: atenuado, etiquetado "Cancelado",
  no pulsable.
  Cada fila no cancelada abre el detalle del partido (tanto desde la
  tarjeta como desde el modal de calendario completo): si es futuro,
  `DetalleProximoPartidoModal` tal cual (issue #436, con Google Maps y
  asistencia) — de ahí que el fetcher lleve los mismos campos que ese
  componente ya necesita; si ya se jugó, `DetallePartidoJugadoModal`
  (nuevo, sin mockup propio) reutiliza la misma composición visual pero de
  solo lectura (sin mapa ni toggle de asistencia, sin sentido sobre un
  partido ya ocurrido) y sustituye el "vs" del bloque de escudos por el
  resultado en sets, mismo criterio de color que `ListaResultadosCompacta`.
  Issue #488 ("Últimos resultados" sustituye a "Calendario de partidos" en
  el dashboard del deportista, `app/deportista/page.tsx`): sin mockup
  propio, prop nueva `soloResultados` en vez de una variante — la tarjeta
  deja de caer a próximos partidos y muestra siempre los ya jugados (más
  reciente primero), y "Ver todos" abre el mismo
  `DetalleCalendarioPartidosModal` pero acotado de antemano a partidos
  `finalizado` (sin próximos ni cancelados, ambos fuera de lugar en una
  vista de resultados). Icono `History` (sin reservar en CLAUDE.md), para no
  repetir `CalendarDays`/`Trophy` ya usados por otras tarjetas del mismo
  dashboard. El marcador en sets ya se sincroniza correctamente para
  partidos federados (`FMVBAdapter.getResults`, issue #467, a partir de
  `sets_local`/`sets_visitante` de `getPartidosByJornada`) — no hacía falta
  tocar esa lógica.
  A petición del usuario tras la primera pasada de la #488, "Últimos
  resultados" (y `DetallePartidoJugadoModal`) también muestran el desglose
  de puntos por set ("20-25 / 25-17 / 18-25 / 25-23 / 12-15",
  `lib/formatearDetalleSets.ts`): `partidos.set1_favor`/`set1_contra` …
  `set5_favor`/`set5_contra` (migración
  `1790611348080_488-detalle-sets-partido.sql`, 5 parejas de columna fija en
  vez de jsonb — sin precedente de jsonb en el resto del esquema — o de una
  tabla nueva), rellenas por `FMVBAdapter.getResults` desde
  `puntos_local_juego_1..5`/`puntos_visitante_juego_1..5` (un set "0"-"0" se
  descarta: no es un resultado real, es como FMVB marca un set no jugado).
  No es un acta de partido: solo el desglose que un
  proveedor como FMVB ya da junto al resultado, ver docs/DATABASE.md.
  También a petición del usuario: `partidos.jornada` (ya en el modelo de
  datos desde el análisis #291, y ya rellenado por una sincronización real
  desde la #357/#360, solo sin mostrar hasta ahora) pasa a mostrarse como
  "Jornada N" en cualquier partido con jornada conocida, tanto próximo como
  disputado. En un partido próximo (fila de `CalendarioPartidosCard`, y
  `ProximoPartidoCard`): icono `Hash` junto a hora/instalación. En un
  partido disputado (fila de `CalendarioPartidosCard`/
  `DetalleCalendarioPartidosModal`): corregido tras el primer intento (el
  usuario lo pidió al final de la línea de marcador, no quedaba bien) —
  ahora antepuesto al nombre de los equipos, mismo `text-text-secondary`
  que el desglose por set, p. ej. "Jornada 1 · JUVE FEM A vs ASSA ABLOY
  SANSE"; el desglose por set queda en su propia línea, sin jornada
  mezclada. En "Información del partido" de
  `DetalleProximoPartidoModal`/`DetallePartidoJugadoModal`: fila propia
  (icono `Hash`), sin cambios. Ninguna pieza tiene mockup propio — son
  adiciones sobre la composición ya fijada por el mockup de la #444, no una
  reinterpretación de ella.
  `DetallePartidoJugadoModal` tenía además un bug de la propia #444: el
  bloque de escudos se copió de `DetalleProximoPartidoModal` antes de que
  la #460 le añadiera los escudos reales, y se quedó con el icono `Shield`
  fijo aunque el partido fuera `sincronizado` — corregido en la misma
  pasada de la #488, con el mismo criterio de esa issue (`origen ===
  'sincronizado'` + `clubIdExterno`/`rivalClubIdExterno`, `onError` con
  fallback a `Shield`).
  Issue #520 (bugfix): el bloque de escudos de ambos modales tenía otro bug,
  de maquetación — columnas de ancho libre con `items-center` dejaban que un
  nombre de equipo largo envolviera de forma irregular (y, en
  `DetallePartidoJugadoModal`, que el marcador en sets se partiera en dos
  líneas al comprimirse el espacio disponible), y que columnas con distinto
  número de líneas de nombre desalinearan verticalmente los escudos entre sí
  incluso con nombres cortos. Corregido con columnas de ancho fijo (`w-24
  shrink-0`, `text-center`) + `items-start` en la fila (los escudos siempre
  arriba, con independencia de cuántas líneas ocupe el nombre debajo) + el
  marcador/"vs" en su propia caja de la altura del escudo (`h-12 shrink-0
  items-center`) con `whitespace-nowrap`. Sin mockup propio para este
  bloque (ver más arriba), cambio de solo maquetación.
  Issue #538 (feature, sin mockup propio): cuando un mismo equipo compite en
  más de una competición (`competiciones`), todos sus partidos mostraban el
  mismo badge "Federado"/"ADS"/etc. — imposible saber a qué competición
  pertenecía cada resultado. El texto del badge (`etiquetaTipoPartido`,
  `lib/clasificacionEquipos.ts`) prefiere ahora el `tipoCompeticion` real de
  la competición sincronizada enlazada al partido (FMVB "Federadas"/"Copa
  CAM", RFEVB "Competiciones Nacionales"...) sobre el `tipoLiga` genérico del
  equipo — el color del badge sigue viniendo de `tipoLiga`
  (`claseTipoLiga`), no hay paleta para tipos de competición arbitrarios. Sin
  ese dato (partido manual/amistoso, o proveedor sin el concepto) se
  mantiene el criterio anterior. Aplicado a los 4 badges de tipo de esta
  familia de componentes (`CalendarioPartidosCard`,
  `DetalleCalendarioPartidosModal`, `DetallePartidoJugadoModal`,
  `DetalleProximoPartidoModal`) para no dejar el resto inconsistente con la
  fila que abre cada uno — todos comparten el mismo
  `PartidoCalendarioDeportista`/`ProximoPartidoDeportista`. Las pestañas
  "Todos"/tipo de `DetalleCalendarioPartidosModal` (antes solo por
  `tipoLiga`) agrupan ahora por la misma clave (`claveTipoPartido`): un
  equipo en dos competiciones de igual `tipoLiga` ya aparece como dos tabs
  separados. Badge con `max-w-[8rem]`/`max-w-[9rem]` + `truncate` (antes sin
  límite): un `tipoCompeticion` real puede ser más largo que las etiquetas
  fijas de `TIPOS_LIGA` (p. ej. "Competiciones Nacionales" de RFEVB).
* `accesosRapìdosPlayer.png` (`AccesosRapidosCard`, issue
  #445; la tarjeta se retiró en la #510 y su mockup se borró del repositorio en la #916): bloque de navegación estática, sin datos de base de datos, mismo
  patrón que `components/resumen/BloqueAccesosRapidos.tsx` (Admin, issue
  #384). Las "Notas" de la issue mencionan 4 accesos (Calendario,
  Clasificación, Pabellones y canchas, Mi perfil), pero el mockup que la
  propia issue cita como formato vinculante solo muestra 3 tarjetas —
  coincide con el bloque equivalente de `VistaJugador_Desktop.png` —
  decisión explícita: se sigue el mockup (regla de CLAUDE.md, el mockup
  prevalece) y no se añade "Mi perfil", que ya tiene su propia entrada en
  el sidebar del mismo mockup. Iconos reutilizados tal cual de sus
  asociaciones ya existentes: `CalendarDays` (Calendario, como
  `CalendarioPartidosCard`), `Trophy` (Clasificación, como
  `ClasificacionCard`), `MapPin` (Pabellones y canchas, igual que en
  `AdminSidebar`/`BottomNav`). A diferencia de `BloqueAccesosRapidos` de
  Admin, este mockup sí muestra `ChevronRight` en cada tarjeta (icono
  reservado en CLAUDE.md justo para "entrar en una pantalla"), así que se
  incluye. El mockup usa `Zap` en la cabecera — reservado en CLAUDE.md para
  "Entrenamiento puntual" — se sustituye por `LayoutGrid`, mismo criterio
  ya fijado en la #384 para no introducir una segunda alternativa al mismo
  conflicto de icono. Integrado en `app/deportista/page.tsx` (issue #433):
  "Pabellones y canchas" no se muestra ahí (`hrefPabellonesCanchas` pasó a
  ser opcional) — hoy no existe ninguna pantalla de pabellones accesible
  para un deportista (`/admin/pabellones` es solo admin), decisión explícita
  del usuario.

* Layout completo (`app/deportista/page.tsx`, issue #433): cabecera propia
  (icono `User` en círculo verde sólido — mismo criterio de icono sólido que
  `BloqueHoyEnElClub`, no el tinte `bg-club/10` de `KpiCard` — con saludo por
  franja horaria (`saludoPorHora`) + fecha larga + "Temporada X/Y" (nueva
  `lib/temporadaActiva.ts`, sin exigir rol admin a diferencia de
  `obtenerEquiposActivos`), fila de 3 tarjetas (Próximo entrenamiento/Próximo
  partido/Mensaje del entrenador, cada una con su propio `EmptyState
  compacta` si no hay dato) y, debajo, un grid de 2 columnas — mismo patrón
  que `ResumenGridPrincipal` (cada columna una caja independiente). En esta
  primera versión, sin `ResizeObserver`: a diferencia del Resumen de Admin,
  ninguna columna necesitaba igualar la altura de la otra (el mockup dejaba
  que la columna derecha siguiera más abajo que la izquierda) — revertido
  por la issue #510 (ver más abajo) al retirar `AccesosRapidosCard`.
  Izquierda: `MiSemanaCard` (vía
  `MiSemanaNavegable`, adaptador cliente que traduce sus callbacks a
  `router.push('/deportista?semana=...')` — mismo patrón de navegación que
  `/deportista/calendario` con `?inicio=`, sin tocar `MiSemanaCard`) y la fila
  `MiEquipoCard`/`ClasificacionCard`. Derecha: dos `CalendarioPartidosCard`
  sobre los mismos `partidosCalendario` — "Tus próximos partidos" con la
  nueva prop opcional `limite={2}` (recorta la lista ya resuelta entre
  próximos/históricos, nunca la entrada: si se recortara antes, un equipo sin
  partidos próximos perdería el fallback a históricos) y "Calendario de
  partidos" sin recorte. Decisión explícita del usuario: ni `AppHeader` ni
  `TopTabs` cambian en esta issue, aunque `VistaJugador_Desktop.png` muestra
  un sidebar propio de Deportista — la mayoría de sus enlaces (Partidos, Mi
  perfil, Ajustes) no tienen pantalla real todavía y el sidebar es exclusivo
  de Admin y Entrenador (CLAUDE.md, issue #565). Responsive de detalle (orden/breakpoints de móvil):
  #446.

* Issue #510: se retira `AccesosRapidosCard` de la columna izquierda (sus
  accesos —Calendario, Clasificación— ya son alcanzables desde otras
  tarjetas de la misma pantalla; "Pabellones y canchas" tampoco tenía href
  desde la #433). A cambio, las dos `CalendarioPartidosCard` de la columna
  derecha reciben la nueva prop opcional `filasMinimas` (2 en "Tus próximos
  partidos", 3 en "Últimos resultados"): reserva altura mínima para ese
  número de filas vía `min-height` en el contenedor de filas, aunque haya
  menos partidos — deja espacio en blanco al final en vez de que la tarjeta
  encoja, para aprovechar el espacio que dejó libre `AccesosRapidosCard`.
  Sin mockup propio (`VistaJugador_Desktop.png` sigue vigente para el resto
  de la composición): la altura reservada (`ALTURA_FILA_PX`/
  `ALTURA_FILA_EXTRA_PX` en `CalendarioPartidosCard.tsx`) es una estimación
  a partir de la altura real de `FilaPartido`, no un valor de mockup.

  Ajuste posterior, pedido explícitamente por el usuario tras ver el
  resultado: retirar `AccesosRapidosCard` dejó la columna izquierda
  visiblemente más corta que la derecha, con los finales de ambas columnas
  desalineados. Se revierte la decisión original de la #433 ("ninguna
  columna necesita igualar la altura de la otra") y se sincronizan con el
  mismo mecanismo de `ResumenGridPrincipal`: nuevo componente
  `components/deportista/DeportistaGridPrincipal.tsx`, `ResizeObserver`
  midiendo la altura de la columna derecha y de "Mi semana", aplicando el
  resto como alto mínimo a la fila `MiEquipoCard`/`ClasificacionCard`. A
  diferencia de "Hoy en el club" en el Resumen (que absorbe el resto con
  scroll interno), aquí no hace falta scroll: cada tarjeta de esa fila es
  directamente el grid item, así que `align-items: stretch` (el valor por
  defecto) ya estira cada una al aplicar el alto mínimo a la fila —
  dejando espacio en blanco al final en vez de encoger, mismo criterio que
  `filasMinimas` en la columna derecha.

### Familia: inicio con varios hijos (feature #1072)

Sin mockup propio: reutiliza las tarjetas y modales de Deportista, sin
variantes visuales. `app/familia/page.tsx`, datos de
`lib/familia/cargarInicioFamilia.ts`.

1. **Fila común de la familia** (3 columnas desde `lg:`, apilada por
   debajo, en este orden):
   * «Hoy» (`HoyFamiliaCard`, `components/familia/`): cabecera como las
     tarjetas de próximos (icono `CalendarDays` en círculo `bg-club/10`).
     Una fila por actividad del día (entrenamientos y partidos, de
     `obtenerHoyFamilia`), ordenadas por hora: hora en negrita, nombre del
     deportista en `text-club`, «Entrenamiento»/«Partido», equipo (o
     «Equipo vs Rival») y lugar (`MapPin`). Entran todos los hijos y, si la
     persona tutora también es deportista, ella misma (respondiendo por sí
     misma, sin `deportistaId`). Pulsar una fila abre
     `DetalleProximoEntrenamientoModal`/`DetalleProximoPartidoModal` con el
     `deportistaId` de su deportista; con respuesta guardada lleva su
     `StatusBadge` y `ChevronRight`. Una cancelada se ve con `opacity-60` y
     «Cancelado» en `text-danger`, sin abrir nada (mismo criterio que «Su
     semana»). Sin actividades, `EmptyState` compacto «No hay actividades
     hoy». Debajo de un partido, `AccionesMarcador` (abajo).
   * **Marcador en directo** (`AccionesMarcador`, feature #1109, sin
     mockup), en «Hoy» y en los detalles de un partido, justo debajo de los
     escudos y encima de «Ver en Google Maps»: «Anotar» o «Seguir en
     directo» en verde y, debajo, «Anotar yo» como secundario. La familia
     anota y sigue; el deportista solo sigue. Los plazos, en
     `docs/CURRENT_STATE.md`. Si el marcador falla, el aviso sale debajo en
     `text-danger` y se puede reintentar.
   * **Resultado provisional y cronología** (feature #1110, sin mockup): un
     partido terminado en el marcador pasa a los jugados con «· provisional»
     en `text-text-secondary` tras el marcador y, en el detalle, `StatusBadge`
     neutro «Provisional» bajo los escudos; en empate el marcador va en
     `text-ink`. «Ver cronología» (`EnlaceCronologia`, icono `History`, como
     «Resultados de la jornada») abre `ModalCronologiaPartido`: equipos y sets
     en Oswald, una nota en `text-xs` (desde qué set se anotó, si no se
     terminó, si el resultado es otro) y los sets como en el acta de liga
     (`SetDelActa`, `docs/pantallas/ligas.md`); un set anterior a la anotación
     dice «Sin puntos anotados».
   * `ProximoEntrenamientoCard` y `ProximoPartidoCard`: los más cercanos de
     todos los hijos (no de la persona tutora: lo suyo está en «Mi
     actividad»), con el nombre del hijo bajo el título (prop
     `deportistaNombre`, `text-club`). Sin ninguno, `EmptyState` compacto.
2. **Pestañas por hijo**: `SegmentTabs` variante `subrayado` con `href`
   (`?deportista=<id>`), las mismas en desktop y móvil. La semana
   (`?semana=`) se conserva al cambiar de pestaña y la pestaña al cambiar de
   semana. Con un solo hijo no hay pestañas: su nombre como rótulo (Oswald,
   mayúsculas). La persona tutora no tiene pestaña.
3. **Pestaña del hijo**: sus equipos (nombre + `StatusBadge` de tipo de
   liga, categoría y género) y debajo `DeportistaGridPrincipal`, como la
   vista Deportista: a la izquierda `MiSemanaCard` («Su semana») y
   `ClasificacionCard`; a la derecha `CalendarioPartidosCard` «Próximos
   partidos» (2) y «Últimos resultados» (`soloResultados`, 3 filas
   mínimas). No repite las tarjetas de próximo entrenamiento y partido.
   Sin equipo, `EmptyState` «Todavía no pertenece a ningún equipo».

Sin hijos vinculados, solo `EmptyState` «Todavía no tienes ningún hijo/a
vinculado». Todas las tarjetas reciben `deportistaId`, que el modal envía a
`/api/deportistas/asistencia` para responder por ese hijo; los textos del
modal («¿Asistirás?», «Sí asistiré») se mantienen tal cual (feature #580).
