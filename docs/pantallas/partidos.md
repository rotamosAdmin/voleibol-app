# Partidos

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Partidos (feature #632)

`/admin/partidos` lista todos los partidos del club. Nació sin mockup, con
una `DataTable` ordenable por cabeceras (#696) y el intervalo en píldoras
de `SegmentTabs`. Desde la feature #704 es la misma vista que la del
entrenador (mockup `Partidos_Entrenador_Desktop.png`), con todos los
equipos: ver "Módulo Partidos (feature #704)" más abajo, que sustituye a
aquella composición. Lo que conserva Admin de la #632 y la #636:

* el filtro Entrenador (Todos / Sin asignar / cada responsable);
* `RefreshCw` "Actualizar resultado" (mismas condiciones que "Hoy en el
  club", #620, también en partidos de días anteriores sin resultado);
* el detalle de un partido pendiente en el modal de Deportista, como en
  "Hoy en el club" (#615).

Feature #755 (sin mockup propio: se reutilizan el formulario y el modal de
siempre, sin rediseñarlos):

* «+ Nuevo partido» a la derecha del título (`CabeceraPartidos` con
  `acciones` → `NuevoPartido`), el mismo `PrimaryButton tono="accion"` con
  "+" que el alta de `AdminPageHeader`. Abre `FormularioPartido` en un
  `Modal`. Solo en la pestaña Partidos, y solo con equipos en la temporada
  activa y abierta.
* «Gestionar partido» (`SecondaryButton`, a la derecha, tras un `hr`) en el
  `pie` del detalle de un partido, pendiente (`DetalleProximoPartidoModal`)
  o disputado (`DetallePartidoJugadoModal`, que gana la prop `pie`). Cierra
  el detalle y abre `ModalPartido`: nunca dos modales a la vez.

En el sidebar y en "Más" se identifica con `VolleyballIcon`, el mismo
balón de "Próximos partidos" del Resumen, cuyo "Ver todos" lleva aquí.

---

## Módulo Partidos (feature #704)

Mockup `../mockups/matches/Partidos_Entrenador_Desktop.png` (épica
#703). Entrenador (`/entrenador/partido`) y Administración
(`/admin/partidos`) usan la misma vista, `PartidosExplorer`
(`components/partidos/`). Entrenador ve sus partidos y Admin los de todo
el club. De arriba abajo:

* `CabeceraPartidos`: `PageHeader` "Partidos" sin separador, con el icono
  de la entrada "Partidos" del sidebar de cada rol (40 px, `text-club`):
  `Swords` en Entrenador y `VolleyballIcon` en Admin.
  * **Solo en Admin**, debajo van las pestañas `PestanasPartidos`
    (`SegmentTabs variante="bloque"` con `href`, como Ajustes #670):
    Partidos (`VolleyballIcon`) y Clasificación (`Trophy`,
    `/admin/partidos/clasificacion`).
  * Entrenador no lleva pestañas: su clasificación está siempre a la
    derecha (decisión de la usuaria).
* `FilterBar` con `inicio` (feature #636). A la izquierda, con la misma
  anatomía que los filtros (`CampoFilterBar`: rótulo encima, campo de
  44 px con borde de 1 px y radio de 8 px; nada de píldoras, decisión de la
  usuaria):
  * el desplegable "Periodo" (Jornada / Semana / Mes / Temporada; Mes
    por defecto desde la feature #758, Jornada desde la #807);
  * el campo "Semana" o "Mes": `WeekSelector variante="campo"`, con
    `‹ | CalendarDays + rango | ›` en una sola caja y el enlace "Hoy" a
    la derecha del rótulo;
  * o, en Temporada, el campo "Temporada" con `CalendarDays` y su nombre,
    sin flechas;
  * o, en Jornada (feature #807), el campo "Jornada": el mismo
    `WeekSelector variante="campo"` con "Jornada N", `unidad="Jornada"` y
    "Hoy" (un botón con el estilo del enlace) a la derecha del rótulo; la
    flecha de la primera o la última jornada, deshabilitada
    (`sinAnterior`/`sinSiguiente`, opacidad 40 %). Sin el filtro Jornada.

  A la derecha los filtros Tipo de liga (feature #1088), Equipo, Jornada,
  Sede y, en Admin, Entrenador, y el contador. No hay búsqueda ni filtro de
  Estado, Competición o Temporada del mockup: la usuaria pidió estos
  filtros, y la temporada es siempre la activa.
* **Móvil (`<768px`, feature #741, mockups
  `docs/mockups/matches/FiltroPartidos_Collapsed_Mobile.png` y
  `FiltroPartidos_Expanded_Mobile.png`)**: la `FilterBar` se sustituye por
  `FiltrosPartidosMovil` (igual en Admin, Entrenador y web pública):
  * barra plegada de 48 px a todo el ancho, fondo `bg-club/5` (el de las
    pestañas), radio 8 px, sin borde: `Funnel` + "Filtros (n)" en
    `text-club` y `ChevronDown` a la derecha. n = filtros distintos de
    "Todos" (Periodo y semana no cuentan). Debajo, "N resultados";
  * al pulsarla, `Modal posicion="superior"`: cabecera `Funnel` `text-club`
    + "Filtros" (Inter, negrita) + `X` "Cerrar"; campos en 2 columnas
    (`2fr | 3fr`, la de la semana más ancha para que el rango quepa desde
    360 px) con la anatomía de `CampoFilterBar`: Periodo | Semana/Mes
    (`WeekSelector variante="campo" fluido`, mes abreviado "oct 2026", sin
    "Hoy") o Temporada, Equipo | Jornada, Sede | Entrenador (Admin);
  * al pie, "Limpiar filtros" (`RotateCcw`, enlace `text-club`) a la
    izquierda y `PrimaryButton` `Funnel` + "Aplicar" a la derecha;
  * los cambios son provisionales hasta "Aplicar" (un intervalo nuevo se
    carga como en escritorio); `X`, Escape o pulsar fuera los descartan.
  * **Feature #810 (sustituye a lo anterior en Periodo y semana):** el
    panel solo lleva filtros (2 columnas iguales). Periodo y navegación
    van fuera, bajo la barra: el selector de periodo es el rótulo
    (`select` sin borde, Inter 15 px semibold `text-ink`, `ChevronDown`
    `text-club`, 44 px de alto, ancho al contenido) con «Hoy» a la derecha,
    y debajo el campo (`WeekSelector variante="campo" fluido`) o «Temporada
    X». Navegan al momento sin abrir el panel;
  * barra y panel son `BarraFiltrosMovil`/`PanelFiltrosMovil`
    (`components/ui/`, extraídos en la feature #743 para reutilizarlos en
    la pestaña Clasificación).
    "Limpiar filtros" deja Mes (feature #758), el mes actual y todo en "Todos" (en
    escritorio sigue sin haberlo, decisión de la #704; aquí lo pide el
    mockup).
* **Tipo de liga (feature #1088, sin mockup propio):** filtro de selección
  múltiple (`SelectorMultiple`, `components/ui/`), el primero de los filtros
  (antes de Equipo), con la anatomía de los demás filtros (rótulo encima, campo de 44 px con borde
  de 1 px y radio de 8 px, sin píldoras). El campo resume lo marcado
  («Federado, Nacional», o «Todos») con `ChevronDown`; al pulsarlo, un
  popover (`shadow-md`, como `MenuAcciones`) con una casilla nativa
  `accent-club` por tipo, que se cierra con Escape o pulsando fuera.
  * Las opciones son los tipos de liga de los equipos de la lista (Federado,
    ADS, Nacional, Adultos, en ese orden); con uno solo no se ofrece. En la
    web pública, el tipo de cada equipo es el de sus partidos de
    `datos.json`.
  * De entrada, Federado y Nacional (todos, si el club no tiene ninguno de
    los dos): los partidos de ADS quedan ocultos hasta marcarlo. La última
    casilla marcada está deshabilitada.
  * Un partido sin tipo se ve siempre. Con un equipo concreto en «Equipo»
    se ven sus partidos aunque su tipo esté desmarcado.
  * Lo mismo con la clasificación de la derecha (`PanelClasificacionPartidos`):
    con Equipo en «Todos», su selector solo lista los equipos de los tipos
    marcados (la misma regla, `coincideTipoLiga`); con un equipo elegido,
    se muestra la suya. La pestaña Clasificación de Admin no lleva este
    filtro.
  * URL: `?tipo=federado,ads,nacional`, solo si no es la selección de
    entrada.
  * «Quitar filtros» (estado «Demasiados filtros») marca todos los tipos.
  * Móvil: en el panel «Filtros» es el primer campo, en la misma fila que
    Equipo (Tipo de liga | Equipo, y debajo Jornada | Sede), con el mismo
    desplegable con casillas y los cambios provisionales hasta «Aplicar».
    Escape cierra solo el desplegable, no el panel. «Limpiar filtros» las
    marca todas y «Filtros (n)» lo cuenta mientras no estén todas marcadas.
* **Derbi (feature #1089, sin mockup propio):** un partido entre dos equipos
  del club sale **una sola vez** en la lista y con **los dos nombres en
  negrita** (en `FilaPartidoModulo`, `Lado.destacado`: el propio siempre y el
  rival si `partido.derbiClave`; el rival conserva su estilo pulsable
  `text-club`, ahora en negrita). La lista se deduplica después de aplicar los
  filtros (`usePartidosFiltrados` con `sinDerbisRepetidos`): con un equipo
  elegido en «Equipo» sale desde ese equipo; con «Todos», una sola fila. El
  detalle del partido no cambia.
* Dos columnas desde `xl` (`minmax(0,1fr)` + 26rem); en pantallas más
  estrechas se apilan.
  * **Izquierda:** tarjeta "Partidos" (`CalendarDays`). Contiene todos los
    partidos del intervalo, disputados y pendientes juntos, por fecha
    ascendente, en filas `FilaPartidoModulo` y en tandas de 30 ("Mostrar
    más"). No va separada en "Próximos" y "Últimos" como el mockup:
    decisión de la usuaria.
  * **Derecha:** `PanelClasificacionPartidos`, siempre de un equipo cada
    vez:
    * con Equipo en "Todos" y varios equipos con clasificación, un
      `<select>` elige cuál (por defecto, el primero por nombre);
    * con un equipo filtrado, o con uno solo, se muestra directamente;
    * Admin añade "Ver clasificación completa →".
    * Sin la caja "Información" del mockup: no se afirma un comportamiento
      de sincronización que no está garantizado.
* `FilaPartidoModulo`, de izquierda a derecha:
  * Casilla de fecha `bg-club/10` en `text-club`, con el día en Oswald.
  * "EQUIPO · competición": el equipo en mayúsculas `text-ink`, la
    competición en `text-text-secondary`.
  * Debajo, los dos equipos en orden local–visitante, con escudo de 28 px
    (`EscudoEquipo grande`, `Shield` sin escudo real; en una competición ADS
    nuestro equipo lleva el escudo del club, feature #1090) y el propio en
    negrita. Entre ellos, "-" si está pendiente o el marcador en sets
    visto desde el local (Oswald, caja `bg-marfil`, `text-club` si se
    ganó y `text-danger` si no). "—" si está finalizado sin sets.
  * Columna de 12rem con reloj + hora y `MapPin` + lugar si está
    pendiente, o los parciales por set (desde el local) si está
    finalizado. En móvil y tablet, esta columna baja bajo los equipos.
  * Por debajo de `lg` (sin mockup propio; feature #728, porque la web
    pública se consulta sobre todo desde el móvil): los dos equipos van uno
    encima del otro (escudo · nombre, local arriba) con el marcador o el
    "-" a su derecha (bloque de 24rem como máximo), y [acciones] · estado ·
    › bajan a su propia línea, alineados a la derecha. Con todo en una fila,
    los anchos fijos dejaban sin sitio los nombres.
  * A la derecha, todo pegado al borde: en Admin, `RefreshCw`
    "Actualizar resultado" cuando procede (#620), y después
    `StatusBadge` con el estado real y `ChevronRight`. El estado y la
    flecha también abren el partido.
  * Alineación: local, marcador y visitante van en tres columnas fijas
    (`1fr | 5rem | 1fr`), con el marcador o el "-" centrado. El local se
    alinea a la derecha (nombre · escudo) y el visitante a la izquierda
    (escudo · nombre), así el marcador queda a la misma distancia de los
    dos. El bloque de
    la derecha tiene ancho fijo (12rem, o 15rem en Admin con el hueco del
    botón), alineado a la derecha. Así el marcador y los equipos caen en la misma vertical en
    todas las filas.
* Al pulsar una fila:
  * disputada → `DetallePartidoJugadoModal`;
  * pendiente en Entrenador → `/entrenador/partido/[id]` (balones si es en
    casa, reasignar, aplazar, incidencia);
  * pendiente en Admin → `DetalleProximoPartidoModal` sin "¿Asistirás?".
* Pestaña Clasificación de Admin (`ListaClasificaciones`), a dos columnas
  desde `lg` (18rem + resto). De cada equipo marcado salen todas sus
  competiciones de la temporada, la que no ha terminado primero y las
  terminadas después (bugfix #1030); el panel de la pestaña Partidos
  muestra solo la primera. Sin píldoras, decisión de la usuaria:
  * a la izquierda, la tarjeta "Equipos (n de m)" con "Todos · Ninguno"
    en la cabecera. Debajo, una fila por equipo con clasificación:
    casilla nativa `accent-club`, nombre y competición, separadas por
    líneas de 1 px. La primera está marcada de entrada. En escritorio, la
    tarjeta es `sticky` y la lista hace scroll a partir de 32rem;
  * a la derecha, una tarjeta por competición marcada con la
    clasificación completa (`TablaClasificacionCompacta expandida`, ver
    §"Clasificación compacta y expandida"), en una sola columna;
  * en móvil (`<768px`, feature #743), en vez de la tarjeta "Equipos", la
    barra plegada de los filtros de Partidos (`BarraFiltrosMovil`):
    `Funnel` + "Equipos (n de m)" + `ChevronDown`. Abre la misma tarjeta
    en un `PanelFiltrosMovil` titulado "Equipos", solo con "Aplicar" al
    pie ("Todos · Ninguno" ya hace de "Limpiar filtros"); la selección es
    provisional hasta "Aplicar".

---

## Jornada, jugados y calendario en Partidos (feature #807)

Sin mockup: se reutilizan los componentes del módulo Partidos.

* **Jornada en la fila** (`FilaPartidoModulo`): `EQUIPO · Jornada N ·
  competición`; «Jornada N» en `text-ink` `font-medium`, antes de la
  competición para que el «…» no la recorte.
* **«Ocultar partidos jugados»**: casilla nativa `accent-club` (como las
  de `ListaClasificaciones`) + texto Inter `text-sm` `text-ink`, a la
  derecha del título «Partidos» de la tarjeta de la lista (alto mínimo
  44 px); en móvil baja bajo el título si no cabe. Fuera de la
  `FilterBar` para que la barra no crezca.
* **Guardar en calendario** (`GuardarEnCalendario`, `components/partidos/`):
  * en la fila, `CalendarPlus` 16 px en un botón de 44 px
    `text-text-secondary` (hover `bg-marfil` `text-club`), en el hueco de
    acciones (el de `RefreshCw` en Admin; nunca coinciden). Ese hueco se
    reserva ahora en todos los modos;
  * en el detalle, `SecondaryButton` a todo el ancho con `CalendarPlus` +
    «Guardar en calendario», debajo de «Ver en Google Maps» (el detalle es
    un `Modal` estrecho: lado a lado, el texto partía en dos líneas);
  * al pulsarlo, `Modal` «Guardar en calendario»: «Voleibol: Local vs Visitante» en
    `text-text-secondary` y una lista con borde de 1 px y separadores:
    Google Calendar (`LogoGoogle`), Outlook (`CalendarDays` `text-club`) y
    Apple Calendar (`Download` `text-club`, «Descarga un archivo .ics»),
    cada una con `ChevronRight`.

---

## Información adicional del partido (feature #799)

Sin mockup: se reutilizan los componentes de los detalles de partido.

* **Posición** («3º», Inter `text-xs` `font-medium` `text-text-secondary`,
  `title` «Posición en la clasificación al comenzar el partido»):
  * `FilaPartidoModulo` con `conPosicion` (la pasa `PartidosExplorer` si
    algún partido visible tiene posición): casilla de ancho fijo `w-7`
    junto al escudo, del lado del marcador (`nombre · escudo · 3º | 3-1 |
    5º · escudo · nombre`); por debajo de `lg`, delante del escudo. Una
    fila sin posición deja la casilla vacía para que todo quede alineado.
  * Detalles de partido: «3º en la tabla» bajo el nombre de cada equipo
    (`EquipoDetallePartido`, `components/partidos/`, extraído de los dos
    bloques de escudos de `CabeceraDetallePartido` y
    `DetallePartidoJugadoModal`).
  * Listas compactas: «Equipo (3º) vs Rival (5º)» (`textoEnfrentamiento`,
    `lib/partidos/posicionEquipo.ts`).
* **Nuestro equipo en la fila** (feature #1066): en la lista de partidos, el nombre
  de nuestro equipo en el enfrentamiento se pinta como el del rival (`text-club`,
  subrayado punteado, negrita) y abre `ModalEquipo` sin entrar en el detalle
  (en la app `InformacionEquipoModal`; en la web pública, el de últimos resultados).
* **Nuestro equipo pulsable** (feature #1066): en el detalle, escudo y nombre
  de nuestro equipo son un botón (mismo estilo que el rival: `text-club`,
  subrayado punteado) que abre `ModalEquipo`. En la app (todas las áreas con
  sesión menos Árbitro, `ProveedorAnalisisRival` con `cargarEquipo` y
  `rutaEquipo`) es `InformacionEquipoModal` (`Modal ancho="md"`, `conCerrar`,
  encima del detalle):
  * cabecera: `EscudoEquipo grande` + nombre (Inter `text-base` negrita),
    «2º de 12 · 15 puntos» y la etiqueta de la competición vigente;
  * cifras (`dl` de 3: ganados/jugados, % de victorias, sets) y la racha
    de los últimos 5 (`RachaEquipo`);
  * evolución mínima: dos `GraficoEvolucion` (puntos y posición) en 2
    columnas, tras una línea de 1 px;
  * «Últimos resultados» (`ListaResultadosEquipo`, 5);
  * al pie, tras una línea de 1 px, «Ver evolución completa» (`text-club` +
    `ChevronRight`) que lleva a la información completa del área;
  * cargando / error en `text-sm`, sin competición o sin datos con
    `EmptyState sinMarco compacta`.
  En la web pública abre `UltimosResultadosEquipoModal` con sus últimos 5
  resultados. Sin `id` de equipo o sin proveedor, texto plano.
* **Rival pulsable**: con un `ProveedorAnalisisRival` por encima y
  competición sincronizada, escudo y nombre del rival son un botón; el
  nombre va en `text-club` con subrayado punteado. Abre
  `AnalisisRivalModal` (`Modal ancho="md"`, `conCerrar`, encima del
  detalle; Escape cierra solo ese):
  * cabecera: `EscudoEquipo grande` + «Análisis de {rival}» (Inter
    `text-base` negrita) y «1º de 12 · 27 puntos»;
  * valoración: `StatusBadge` («Rival más fuerte» `advertencia`, «parejo»
    `info`, «asequible» `exito`) y su criterio en `text-xs`; con menos de 5
    partidos jugados por alguno de los dos, debajo y con el mismo estilo,
    «Con menos de 5 partidos jugados hay pocos datos: la estimación no tiene
    por qué ser acertada.»; en la web pública no hay valoración (ni badge,
    ni criterio, ni aviso), solo los datos comparativos (bugfix #805);
  * tablas «Balance» y «Contundencia» (dato | Rival | mi equipo), filas
    con borde superior de 1 px, la cifra del rival en negrita `text-ink` y
    la propia en `text-text-secondary`; sin filas sin datos;
  * «Enfrentamientos previos»: fecha, Local/Visitante, marcador en Oswald
    (`text-club` si se ganó, `text-danger` si no), parciales y, si lo es,
    «Resultado manual».
  * «Detalle de resultados del rival (N)» (feature #868, `ResultadosRival`; va tras la tabla «Contundencia», antes de «Enfrentamientos previos»): botón
    plegado por defecto (`ChevronDown`/`ChevronUp`, `aria-expanded`,
    44 px) — al final de la temporada son 22 partidos. Abierto, una línea
    por partido jugado del rival, del más antiguo al más reciente: «J01»
    (`text-xs`), `EscudoEquipo` del contrario y «Vence 3-0 a Equipo X» /
    «Pierde 2-3 ante Equipo Z» (el marcador en `text-club` si ganó,
    `text-danger` si perdió), con los parciales de cada set debajo en
    `text-xs`. Solo partidos anteriores al nuestro y con marcador; sin
    ninguno, la sección no se pinta.
* **Resultados de la jornada** (feature #868): en el detalle de un partido
  jugado, bajo «Ver acta» y con su mismo aspecto, el botón «Resultados de
  la jornada» (`ListChecks` 16 px, `text-club`, 44 px;
  `EnlaceResultadosJornada`; en las filas de `FilaPartidoModulo`, variante
  `fila`: «Resultados jornada» en `text-xs` bajo «Acta», y el nombre del rival
  en `text-club` con subrayado punteado abre el análisis sin entrar en el
  detalle) abre `ResultadosJornadaModal` (`Modal
  ancho="md"`, `conCerrar`, título «Jornada N», encima del detalle). Una
  fila por partido del resto de la jornada: nombre y `EscudoEquipo` del
  local a la derecha, marcador en Oswald (`text-ink`) en una columna fija
  de 56 px, escudo y nombre del visitante a la izquierda; el ganador en
  negrita `text-ink` y el otro en `text-text-secondary`, parciales
  centrados en `text-xs`. Un partido no disputado lleva «vs» en vez del
  marcador, sin hora ni resultado (`StatusBadge` «Aplazado» si lo está).
  Sin más partidos, `EmptyState compacta`.
  Feature #870: los nombres van en `TextoRecortado` (una línea con «…», se
  leen enteros en el popover solo si no caben, como en la clasificación) y el
  encuentro contra «DESCANSA» sale como escudo + nombre + «· Descansa». En
  `FilaPartidoModulo`, un rival «DESCANSA» se pinta como escudo + «Equipo ·
  Descansa esta jornada» (`text-text-secondary`), sin hora, lugar, estado ni
  `ChevronRight`, y la fila no se abre.
* **Resultado manual**: `StatusBadge` neutro «Resultado manual» bajo los
  parciales de la fila y del detalle disputado; «· manual» en
  `text-text-secondary` tras el marcador de las listas compactas. En
  Partidos (Admin), «Actualizar resultado» (`RefreshCw`) sigue en la fila
  y, con resultado manual, abre antes un `ModalConfirmacion` («Se
  descartará y se aplicará el que publique la federación», acción
  «Actualizar», tono `club`): es la única vía que libera el resultado
  manual para que la sincronización vuelva a tocarlo (feature #1022).
* **Resultado provisional** (feature #1110): el del marcador en directo, con
  `StatusBadge` neutro «Provisional» en lugar del estado y «· provisional» en
  las listas compactas; cuenta como jugado para «Ocultar partidos jugados» y
  la jornada actual. En un partido sin federación, `BloqueResultadoManual` lo
  trae puesto con el aviso «Es el resultado del marcador en directo…» y se
  guarda solo al pulsar «Guardar resultado».
* **Bloque «Resultado» de `ModalPartido`** (`BloqueResultadoManual`, entre
  el estado y el formulario, solo con el partido empezado): rejilla de dos
  filas (nuestro equipo y el rival) con «Sets» y «Set 1»…«Set 5», campos
  numéricos de 44 px con borde de 1 px; nota en `text-xs`; «Quitar
  resultado» (si lo tiene) y «Guardar resultado» como `SecondaryButton`,
  igual que «Cambiar estado».
* **Clasificación**: «*» tras el nombre (`TextoRecortado`) de las filas con
  `faltaResultadoManual` y la nota «* Falta sumar al menos un resultado
  añadido manualmente.» (`text-xs` `text-text-secondary`) bajo la tabla,
  compacta y expandida.

---

## Detalle de partido del Entrenador (feature #587)

`/entrenador/partido/[id]` (`PantallaPartido`), dentro de la tarjeta
blanca con borde de siempre, de arriba abajo:

1. `CabeceraDetallePartido` (`components/deportista/`): exactamente la
   composición del detalle de Deportista (`DetalleProximoPartidoModal`,
   mockup `detalleProximoPartido.png`) — caja de fecha, título "Equipo vs
   Rival", hora · instalación, pastilla de tipo, escudos, "Ver en Google
   Maps" e "Información del partido". Único añadido: el `StatusBadge`
   sólido del estado del partido bajo la pastilla de tipo (`estadoBadge`).
   Sin "¿Asistirás?" ("Me encargo yo" queda para la feature #597). Un
   partido cancelado no muestra "Ver en Google Maps" (`sinComoLlegar`).
2. Línea "Entrenador principal: X" / "Sustituido por: X" (mismo texto que
   `PantallaSesion`) y, si quien mira no lo lleva, el mismo aviso marfil de
   "no puedes modificar los balones".
3. Balones del club, solo si es local (`CounterField` ×2 + casilla
   "Todos los balones han sido devueltos").
4. `ActionRow`: Reasignar (`ArrowRight`), Aplazamiento (`Send`),
   Incidencia (`TriangleAlert`) — con 3 acciones la rejilla de 2 columnas
   deja la tercera en una segunda fila — y debajo "Deshacer reasignación"
   (texto pequeño) si está reasignado. El diálogo de reasignar es el mismo
   `Modal` + `select` que en `PantallaSesion`.
