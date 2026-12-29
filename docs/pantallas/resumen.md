# Resumen (Administración)

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Resumen (épica #377)

Integrado en `app/admin/page.tsx` (issue #385, cierra la épica), grid y
posicionamiento en `ResumenGridPrincipal` (`components/resumen/`, ajustado
en la issue #427). Composición en desktop/tablet: grid de 2 columnas donde
cada columna es una única caja flex (`lg:flex lg:flex-col`) — izquierda:
`BloqueHoyEnElClub` y debajo `BloqueAccesosRapidos`; derecha:
`BloqueOperacionesPendientes`, `BloqueProximosPartidos` y
`BloqueResumenSemanal`, en ese orden. En móvil cada caja de columna pasa a
`display: contents` (desaparece como caja; sus hijos se convierten en
ítems directos del grid de una sola columna) y `order-1`..`order-5` en
cada bloque fija el apilado: Hoy en el club, Operaciones pendientes,
Próximos partidos, Esta semana, Accesos rápidos — así el mismo marcado
sirve para ambos breakpoints sin duplicarlo. La fila de KPI es un grid 2×2
en móvil y 1×4 en desktop/tablet.

**Por qué cada columna es una caja independiente, no dos columnas de un
mismo grid compartiendo filas (`row-start`/`row-span`):** un primer intento
hacía que `BloqueHoyEnElClub` compartiera fila con
`BloqueOperacionesPendientes`+`BloqueProximosPartidos` (`row-span-2`) y
`BloqueAccesosRapidos` compartiera la fila de `BloqueResumenSemanal`
(`self-end`) — igual que el resto de bloques del Resumen. Pero la altura
"correcta" de `BloqueHoyEnElClub` (issue #427) se calcula contra el total
de LAS TRES tarjetas de la derecha, no solo las dos que comparten fila con
él: ese desajuste entre lo que el grid comparte por filas y lo que la
fórmula calculaba hacía que CSS Grid "inflara" esas filas para hacerle
sitio al elemento que las abarca, dejando huecos en ambas columnas
(reproducido y confirmado antes de corregirlo). Con cada columna como una
única celda del grid exterior (sin `row-span`), ninguna fila se comparte
entre columnas y ninguna puede arrastrar a la otra.

**Por qué hace falta `ResizeObserver` (primer uso en la app):** "Hoy en el
club" debe ocupar en total la misma altura que la columna derecha (que
queda intacta, sin huecos), con "Accesos rápidos" conservando su alto
natural y "Hoy en el club" quedándose el resto (con scroll interno si las
sesiones de hoy no caben). CSS por sí solo no puede expresar "mi altura =
la altura natural de mi hermano, pero mi propio contenido no debe hacer
crecer esa altura" — con `align-items: stretch` (su valor por defecto)
ambas columnas contribuyen igual al alto `auto` de la fila, así que un
"Hoy en el club" con muchas sesiones arrastraba también a la derecha
(comprobado con una prueba aislada). De ahí que `ResumenGridPrincipal` sea
un componente cliente: mide con `ResizeObserver` la altura ya renderizada
de la caja derecha y de "Accesos rápidos", y aplica el resto como alto
explícito (`alturaMaxima`, prop de `BloqueHoyEnElClub`) — solo en
desktop/tablet (`lg`, `matchMedia`); en móvil cada bloque conserva su alto
natural. `lg:items-start` en el grid exterior evita que éste estire
ninguna columna mientras el cálculo no ha corrido todavía, para que la
medición de la derecha nunca quede contaminada por el alto, aún sin
ajustar, de "Hoy en el club". Contrapartida aceptada: un breve instante en
la primera pintura donde el contenido puede verse sin recortar, antes de
que el efecto mida y ajuste.

Hrefs de los 4 `KpiCard` (issue #385, ninguno crea ruta nueva): Equipos
activos → `/admin/temporadas`; Actividad hoy → `/admin/cuadrante`
(resuelve a la semana y "Hoy" actuales por defecto, sin parámetro);
Pabellones utilizados hoy → `/admin/pabellones`; Operaciones abiertas →
`/admin/operaciones` (por defecto ya filtra a `estado = 'abierta'`).
"Actividad hoy" y "Pabellones utilizados hoy" se calculan a partir de la
misma agenda de `obtenerAgendaHoy` que pinta `BloqueHoyEnElClub`, en vez de
lanzar consultas propias (`calcularKpisAgendaHoy`, bugfix #730): actividad
= entrenamientos + partidos no cancelados, con subtítulo "N entrenamientos
· M partidos" (antes "Entrenamientos hoy · sesiones programadas", que
contaba partidos y cancelados como entrenamientos); pabellones = distintos
`pabellonId` o, en un partido local sincronizado sin cancha, su `lugar`
normalizado, entre las entradas no canceladas — los partidos de visitante
no cuentan.

* docs/mockups/components/kpis.png (KpiCard, issue #379)
* docs/mockups/components/hoyEnElClub.png (BloqueHoyEnElClub, issue #380): cabecera
  propia (no `InfoBlock`) — icono `CalendarDays` en caja verde sólida,
  título "Hoy en el club" en Inter sin mayúsculas (a diferencia del resto
  del sistema: el mockup manda y el resto de bloques de Resumen sigue el
  mismo criterio más ligero que KpiCard), fecha corta sin año y
  `StatusBadge` con el total de sesiones. Cada fila: hora inicio/fin,
  barra de color por tipo (`bg-success`/`bg-competicion`/`bg-danger`),
  equipo + detalle, instalación (`MapPin`), `StatusBadge` de tipo
  (Entrenamiento/Partido/Cancelado) y `ChevronRight` decorativo (sin
  navegación por fila, issue #380 solo pide el CTA final). Issue #615: las
  filas de partido no cancelado sí navegan (fila entera como `button`) y
  abren el detalle de partido de Deportista tal cual —
  `DetallePartidoJugadoModal` si `estado = 'finalizado'`,
  `DetalleProximoPartidoModal` con `sinAsistencia` en otro caso—. Un
  partido finalizado sustituye la línea de instalación por el marcador en
  sets (`text-club` si se ganó, `text-danger` si no, "—" sin marcador) y su
  desglose por set, mismo criterio que la fila de resultados de
  `CalendarioPartidosCard`, y su badge pasa a "Finalizado"
  (`ETIQUETA_ESTADO_PARTIDO`/`TONO_ESTADO_PARTIDO`). Con el resultado del
  marcador en directo (feature #1110), lo mismo con el badge neutro
  «Provisional». Entrenamientos y
  cancelados siguen sin navegación. Issue #620: un partido ya empezado, ni
  finalizado ni cancelado y de competición sincronizada con una federación
  lleva, a la izquierda del badge, un botón de icono `RefreshCw` (16px,
  `text-text-secondary`, hover `text-club`, área táctil 44px con `-my-1.5`
  para no alterar la altura de la fila; gira con `animate-spin` mientras
  actualiza) — mismo icono que "Sincronizar ahora" en Competiciones. Para
  poder anidarlo, la fila de partido es un `div` `relative` y el botón de
  detalle se estira sobre toda ella (`after:absolute after:inset-0`), con el
  de actualizar encima (`relative z-10`). Un error se muestra bajo la lista
  (`text-danger`, `role="alert"`). Nunca un "actualizar todo": la
  actualización es partido a partido a propósito. Sin límite de
  filas — se muestran todas las sesiones de hoy dentro de un contenedor con
  scroll interno (`max-h` + `overflow-y-auto`) para no descontrolar la
  altura del Resumen en días muy cargados. CTA final "Ver todo el cuadrante
  de hoy" enlaza a `/admin/cuadrante` (ya resalta "Hoy"). Integrado en
  `app/admin/page.tsx` (issue #385).
* docs/mockups/components/operacionesPendientes.png (`BloqueOperacionesPendientes`,
  issue #381): el mockup muestra tres filas inventadas
  ("cancelaciones"/"reasignaciones"/"incidencias") que no existen como
  categoría en `operaciones` (solo hay 4 `tipo`: incidencia/tarea/alerta/
  solicitud, y "reasignación" ya es una pantalla propia,
  `/admin/reasignaciones`, sin relación con esto). Por decisión explícita
  del usuario, las 4 filas son los tipos reales de `operaciones` — en este
  orden: Incidencia, Alerta, Solicitud, Tarea — contando `estado = 'abierta'`
  de cada uno; el badge del header es la suma de los 4. Icono, tono y orden
  de color reutilizan tal cual `TIPO_INFO`/`TONOS_TIPO` de
  `app/admin/operaciones/OperacionesExplorer.tsx` en vez de inventar
  iconografía nueva: Incidencia `TriangleAlert`/rojo, Alerta `Bell`/ámbar,
  Solicitud `Send`/gris, Tarea `ListChecks`/azul. Cabecera propia con
  `TriangleAlert` suelto (sin caja, a diferencia de `BloqueHoyEnElClub`) +
  título en Inter sin mayúsculas + `StatusBadge` con el total. Cada fila
  enlaza a `/admin/operaciones?tipo=<tipo>` (nuevo soporte de
  `?tipo=` en esa página/`OperacionesExplorer`, que antes solo filtraba por
  estado interno de React); CTA final "Ir a operaciones" con `ArrowRight`
  (no `ChevronRight`, a diferencia de "Hoy en el club" — así lo pide este
  mockup). Integrado en `app/admin/page.tsx` (issue #385).
* docs/mockups/components/proximos_partidos.png (`BloqueProximosPartidos`, issue
  #382): el mockup rotula el badge de cada fila "Liga"/"Amistoso", una
  distinción que no existe en `partidos`. Por decisión explícita del
  usuario, el badge muestra el `tipo_liga` real del EQUIPO (Federado/ADS/
  Nacional/Adultos, catálogo `TIPOS_LIGA` de `lib/clasificacionEquipos.ts`),
  reutilizando `etiquetaDe`/`claseTipoLiga` tal cual se usan ya en la ficha
  de equipo, en vez de inventar un criterio nuevo. Cabecera propia (icono
  `VolleyballIcon` suelto, sin caja, + título en Inter sin mayúsculas, mismo
  criterio ligero que el resto de bloques de Resumen) con "Ver todos" +
  `ChevronRight` (entra en una pantalla, no una acción — criterio de
  iconografía de CLAUDE.md). Desde la feature #632, `hrefVerTodos` lleva a
  la pantalla de Partidos de Administración (`/admin/partidos`, ver §8
  "Partidos"); antes apuntaba de forma provisional a la ficha de la
  temporada activa. Cada fila: chip de fecha (día de la semana corto +
  día + mes corto, sin icono, tal como el mockup), equipo vs rival, hora
  (`Clock`) e instalación (`MapPin`, pabellón+cancha si es local, `lugar`
  libre si es visitante) y el badge de tipo al final. La casilla de fecha
  va rellena (`bg-club/10`, sin borde, los tres textos en `text-club`),
  como el día actual de `BloqueResumenSemanal` y `CalendarioPartidosCard`.
  Solo los dos próximos partidos del club (sin filtrar por equipo),
  excluyendo `estado = 'cancelado'` y los descansos (rival «DESCANSA»,
  `SQL_RIVAL_NO_DESCANSA` de `lib/partidos/descanso.ts`: no se juegan) — `obtenerProximosPartidos` (`lib/resumen/`) ya acota el
  límite, el componente no filtra nada por su cuenta. Integrado en
  `app/admin/page.tsx` (issue #385): cada fila enlaza además a la semana
  del partido en `/admin/partidos?inicio=<día>` (feature #755; antes a la
  ficha de su temporada) — ahí vive "Gestionar partido" (`ModalPartido`),
  sin auto-abrir el detalle, decisión explícita del usuario. Sin `ChevronRight`
  en la fila (a diferencia de `BloqueOperacionesPendientes`), el mockup no
  lo muestra ahí.
* docs/mockups/components/resumenSemanal.png (`BloqueResumenSemanal`, issue #383):
  no es navegable (sin flechas de semana anterior/siguiente) — siempre la
  semana natural (lunes-domingo) que contiene "hoy", igual que pide la
  issue. Icono de cabecera `SignalHigh` suelto (sin caja), el más parecido
  en lucide-react a las barras ascendentes sin eje del mockup (los
  `Chart*`/`BarChart*` de ese trazo solo llegan a 3 barras, el mockup
  muestra 4). Fila de 7 días (L-D) con el número de entrenamientos de cada
  uno; el día actual se resalta con un recuadro de fondo/borde `club`
  (`bg-club/10`/`border-club`), no solo el texto. Un entrenamiento
  (recurrente o puntual) cuenta como "programado" solo si no está
  cancelado — mismo criterio que `obtenerProximosPartidos` con los partidos
  cancelados; el pie muestra el total semanal de entrenamientos y de
  partidos (también excluyendo cancelados), con icono `CalendarDays` y
  `VolleyballIcon` respectivamente. `VolleyballIcon` en vez del escudo del
  club del mockup — mismo criterio ya fijado por `BloqueProximosPartidos`
  (issue #382) para el concepto "partido" en esta épica, en vez de crear un
  asset nuevo de un solo uso. Integrado en `app/admin/page.tsx` (issue #385).
  Bugfix #618: cada día muestra siempre dos líneas — `CalendarDays` (14px)
  + nº de entrenamientos y `VolleyballIcon` (14px) + nº de partidos, ambas
  también con 0 (decisión explícita de la usuaria; antes los partidos solo
  aparecían en el total del pie) —, mismos iconos que el pie. Cada día es
  un botón (`hover:bg-marfil`, hoy `hover:bg-club/20`) que abre el detalle
  del día en `DetalleDiaSemanaModal`, el mismo modal de
  `MiSemanaEntrenador` (cancelados listados pero marcados, no cuentan).
* docs/mockups/components/accesosRapidos.png (`BloqueAccesosRapidos`, issue #384):
  cabecera propia + título "Accesos rápidos" en Inter sin mayúsculas, mismo
  criterio ligero que el resto de bloques de Resumen. El mockup usa `Zap`
  en la cabecera, pero ese icono está reservado en CLAUDE.md para
  "Entrenamiento puntual" (`TrainingCard`, `/entrenador/puntual`) — por
  decisión explícita del usuario se sustituye por `LayoutGrid` (sin uso
  previo en la app) en vez de crear una segunda asociación para el mismo
  icono. Las 4 tarjetas (Temporadas/Personas/Cuadrante/Estadísticas)
  reutilizan tal cual el icono ya asociado a cada módulo en
  `app/admin/layout.tsx` (`AdminSidebar`/`BottomNav`) y
  `app/admin/mas/page.tsx` — `CalendarDays` (Temporadas y Cuadrante
  comparten icono también ahí), `Users` (Personas) y `BarChart3`
  (Estadísticas) — en vez de inventar iconografía nueva. Tarjetas de igual
  tamaño, sin `ChevronRight`: toda la tarjeta es el enlace, así lo muestra
  el mockup. Navegación estática a módulos ya existentes, sin datos de base
  de datos. Integrado en `app/admin/page.tsx` (issue #385).
