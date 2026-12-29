# Catálogo de componentes

Qué existe ya y dónde, para **reutilizar antes de crear**. Antes de
crear un componente o una variante, buscar aquí y en `docs/DESIGN.md` (la
anatomía de los componentes canónicos). Un componente existente se amplía
con props; no se crean variantes visuales nuevas si una existente puede
adaptarse.

Al crear o ampliar un componente reutilizable, se añade o actualiza su
fila en este catálogo.

Convenciones de ubicación:

- `components/ui/`: componentes genéricos, usados en toda la app.
- `components/<dominio>/` (`resumen`, `entrenador`, `deportista`,
  `partidos`, `ligas`, `pabellones`, `patrocinadores`, `cuenta`,
  `competiciones`, `cuadrante`, `webPublica`): componentes de un dominio,
  usados desde varias áreas.
- `app/<área>/<módulo>/`: componentes de una sola pantalla o módulo.
- `layout/`: `AppLayout` y `AuthLayout`.

---

## Base (`components/ui/` y `layout/`)

| Componente | Uso y reglas | Origen |
|---|---|---|
| `AppLayout` (`layout/`) | Estructura de las cinco áreas: cabecera, navegación, contenido. Props: `club`, `usuario` (perfil de la cabecera), `acciones` (a la izquierda del perfil, p. ej. patrocinadores, en su propio `Suspense`), `patrocinadores` (franja al final del contenido), `pie` (línea final para lo que no cabe en una navegación sin «Más»), `sidebar`, `tabsMobile`. | #72, #577, #723, #814, #815 |
| `AuthLayout` (`layout/`) | Pantallas sin sesión (login, recuperar, restablecer, invitación). Recibe `club`; lleva `EnlacePrivacidad` al pie y, debajo, el número de versión. | #241, #672, #1075 |
| `AppHeader` | Cabecera verde institucional. Recibe `club` (con `EscudoClub`; `escudoAlt` si lo que muestra es otra marca, p. ej. el logotipo de una liga) y `usuario` (`MenuUsuario`). | #72, #672, #723, #1026 |
| `MenuUsuario` | Perfil de la cabecera: iniciales, nombre, rol y menú «Mi cuenta» / «Cerrar sesión». En móvil, solo iniciales. | #723 |
| `AdminSidebar` | Navegación lateral de Admin y Entrenador en desktop/tablet. Prop `seccion` (bloque «Administración» al pie, con rótulo); items con `modal: "privacidad"` abren la política. | #321, #565, #670, #863 |
| `BottomNav` | Navegación móvil de Admin y Entrenador, con pantalla «Más». Items con `modal: "privacidad"`. | #321, #863 |
| `LayoutArea` (`layout/`) | Esqueleto de los `layout.tsx` de las cinco áreas: `AppLayout` + perfil de la cabecera, patrocinadores y proveedor del análisis del rival. Cada área aporta `identidad`, `hrefCuenta` y su navegación (`sinAnalisisRival` en Árbitro). Se acompaña de `cargarLayoutArea` (`lib/auth/`): club, sesión, identidad y redirección. | #909 |
| `PantallaMas` | Pantalla «Más» de móvil de Admin y Entrenador: lista de `enlaces` (icono, título, descripción, `ChevronRight`), fila de Privacidad y `filaFinal` opcional. | #321, #335, #909 |
| `TopTabs` | Pestañas con línea inferior verde, solo en Deportista y Familia. | #72 |
| `PageHeader` | Cabecera de página (título Oswald, icono, acciones). | #72 |
| `AdminPageHeader` | Cabecera de listados de Administración. Prop `accionSecundaria` (p. ej. «Importar CSV» junto al alta). | #276, #637 |
| `PrimaryButton`, `SecondaryButton` | Botones. No se hacen botones a mano. | #72 |
| `StatusBadge` | Insignias de estado. Prop `punto`. No se hacen insignias a mano. | #72, #843 |
| `FormField` | Rótulo + campo + error (`error` junto al campo). Prop `tonoEtiqueta`. | #72, #843, #844 |
| `CampoTexto`, `CampoSelect`, `CampoAreaTexto` | El control de todo formulario (`components/ui/Campo.tsx`): 44 px, borde `border-line`, foco `border-club`. Prop `invalido` (booleano o texto de error); `claseCampo()` para un control no nativo. | #910 |
| `FilterBar` | Barra de filtros de los listados. Props `inicio` (controles a la izquierda de los filtros, p. ej. intervalo y `‹ Hoy ›`) y `fin`; `CLASE_SELECT_FILTRO_BLOQUE` para selects en bloque; un filtro con `multiple` se pinta con `SelectorMultiple` y su valor es la lista marcada separada por comas (`valorSinFiltrar` da el de «sin filtrar»). Anatomía de referencia para cualquier control de periodo (ver `docs/WORKFLOW.md`). | #276, #636, #741, #843, #1088 |
| `SelectorMultiple` | Selección múltiple con casillas nativas `accent-club`: campo de 44 px con el resumen de lo marcado y un popover con una casilla por opción (cierra con Escape, sin llegar al modal que lo contenga, o pulsando fuera). `claseCampo` (la del `<select>` de `FilterBar`), `alMenosUna` (por defecto, la última marcada no se desmarca). | #1088 |
| `BarraFiltrosMovil`, `PanelFiltrosMovil` (`PanelFiltrosMovil.tsx`) | Barra plegada «Filtros (n)» y panel con «Aplicar» en móvil. | #741, #743 |
| `SegmentTabs` | Pestañas segmentadas de estado local. Opciones con `href` cuando cada pestaña es una ruta (Ajustes; en `"subrayado"`, las pestañas por hijo de Familia); `variante="bloque"` (pestañas de Ajustes) y `"subrayado"`. | #276, #670, #672, #1072 |
| `SelectorArea` | Cambio de área de una persona con varios roles (Entrenador / Mi actividad / Familia): `SegmentTabs` en bloque con enlaces, encima del contenido. Lo pinta `LayoutArea` (prop `area`), no cada pantalla; solo con más de un área, y en móvil solo en la pantalla de inicio del área. | #613 |
| `DataTable` | Tablas de datos. Props `ordenExterno`, `cabecera="texto"` (rótulos sin mayúsculas en `text-ink`, para tablas pequeñas dentro de una tarjeta), `unidades`, `alPulsarFila`, `estadoVacio` (con `EmptyState`). | #276, #640, #753, #843, #267 |
| `Modal` | Diálogos (en portal sobre `document.body`). Props: `ancho` (`sm`…`2xl`; `xl` para contenido ancho; Escape cierra solo el modal de arriba), `posicion` (`centro`, `superior`, `lateral`: panel derecho fijo bajo la cabecera, sin fondo oscurecido), `cabecera`, `conCerrar` (`X` en la esquina, en los detalles de partido), `pie` (acciones fijas abajo, también en `centro`), `etiqueta` (nombre accesible obligatorio si no hay `titulo`). Gestiona el foco solo (al abrir va al primer control, Tab no sale, al cerrar vuelve a quien lo abrió, el fondo no hace scroll): quien lo usa no lo repite. Para selectores que no caben en una tarjeta estrecha. Única superficie con sombra, junto a los menús. | #203, #687, #741, #742, #843, #267, #905 |
| `ModalConfirmacion`, `useConfirmacion` | Confirmación de una acción en un `Modal` (sustituye a `confirm()`/`alert()`). `useConfirmacion()` → `confirmar({ mensaje, accion, tono })` devuelve una promesa de booleano y `modal`, que se pinta aparte; `<ModalConfirmacion onConfirmar>` para una acción con espera y error propio (`ModalQuitarLiga` lo usa). | #904 |
| `EmptyState` | **Todo** estado sin datos (icono, título, descripción, botón primario y secundario opcionales; `compacta` = fila; `sinMarco` = sin borde ni fondo, para ir dentro de una celda vacía de `DataTable`, un modal o una tarjeta). Mockup: `docs/mockups/users/components/F055_EmptyState.png`. | CLAUDE.md |
| `PantallaError` | Contenido de todos los `error.tsx`: `EmptyState` con `TriangleAlert` («No se ha podido cargar esta pantalla») y «Reintentar». Props `error` y `onReintentar` (el `retry` de Next). | #900 |
| `EsqueletoCarga` | Esqueleto de los `loading.tsx`: cabecera y bloques `bg-line/40`, sin sombras. | #900 |
| `KpiCard` | Tarjeta de indicador. Props `compacta` (rótulo + cifra sin icono ni caja, como celda de una franja con divisores) y `resaltada`. | #379, #753, #843 |
| `RankingBar` | Fila de ranking: etiqueta + valor + barra de progreso. | #408 |
| `TrainingCard` | Tarjeta de entrenamiento o partido. `disposicion="agenda"` para filas de agenda. Popover propio (estilo de referencia de `TextoRecortado`). | #72, #526 |
| `WeekSelector` | Selector `‹ periodo ›`. Props `fluido` (campo que encoge en media columna), `unidad="Jornada"`, `sinAnterior`, `sinSiguiente`. | #72, #741, #807 |
| `WeekGrid`, `WeekGridDesktop`, `WeekGridMobile` | Rejilla semanal del cuadrante (en documentos antiguos aparece como «GridCalendar»). | #72 |
| `SelectorPabellonCancha` | Pabellón → cancha en cascada. `variante` (`formulario`, `con-etiqueta`, `sin-etiqueta`), `ocultarCanchaSiUnica`, `disposicion="en-fila"`. En partidos se usa `SelectorOcupacionPartido`. | #198 |
| `DetalleDiaSemanaModal` | Detalle de un día de la semana (entrenamientos y partidos). | #618 |
| `ResultadoImportacionCSV` | Recuento y detalle fila a fila de una importación CSV; campo opcional `contrasena` por fila. | #637, #647 |
| `SubidaCSV` | Selector de archivo CSV, «Importar» a una ruta (`url`) y `ResultadoImportacionCSV`; cada pantalla de importación pone encima sus columnas y su plantilla. | #908 |
| `MenuAcciones`, `OpcionMenu` | Menú `⋮` (`MoreVertical`) con menú flotante: `etiqueta`, `compacto` (32 px en una fila), `ancho`, `deshabilitado`; las opciones reciben `cerrar`. Ver `docs/DESIGN.md` §«Menú `⋮`». | #749, #812, #908 |
| `FiltrosPorFechas` | Filtros Desde/Hasta + selects de `FilterBar` que navegan con query params (Estadísticas, Reasignaciones). | #408, #908 |
| `ModalFormularioGuardado`, `useEnvioModal` | Modal con formulario que se guarda (título, campos, error general, «Cancelar»/«Guardar») y el estado de envío con `try/catch/finally`. Modales de ligas y de patrocinadores. | #908 |
| `ContactoPersona` | Teléfono, email y dirección de una persona, con su icono (dentro de `DataCard` completa y `PersonHeader`). | #908 |
| `DistintivoCapitania` | «C»/«SC» junto al nombre de un deportista. | #640 |
| `TextoRecortado` | Texto con «…» que, solo si no cabe, se lee entero en un popover (ratón o toque). | #797 |
| `Interruptor` | `role="switch"`; sin "Guardar" propio: actúa al momento (p. ej. «Activo» de un patrocinador) o se aplica con el guardado del formulario (Ajustes › General, «Marcador en directo»). | #812 |
| `AvisoInstalarApp` | Banner solo móvil (`md:hidden`) para instalar la app: «Instalar» (aviso nativo en Android/Chrome) o guía «Añadir a pantalla de inicio» (Safari iOS); «Ahora no» lo oculta 30 días. Lo montan `AppLayout` y `AuthLayout`; reglas en `lib/instalarApp.ts`. | #1020 |
| `EscudoClub` | Escudo de `clubes.escudo_url` o `Shield` si no hay; `alt` opcional. | #672, #1026 |
| `LogoGoogle` | Logo «G» de Google (colores de marca de Google, única excepción a los tokens). | #675 |
| `EnlacePrivacidad`, `BotonPrivacidad`, `ModalPrivacidad`, `FilaPrivacidadMas` | La política se abre en un `Modal` `xl` con `X`; el texto lo carga `GET /api/privacidad` (no una Server Action: la web pública estática no las admite) y el Markdown se pinta con `ContenidoTextoLegal` cargado por `next/dynamic` al abrirla. | #577, #863, #900 |
| `CounterField`, `DataCard`, `InfoBlock`, `PersonHeader`, `ActionRow`, `IncidentForm`, `TrainingSessionHeader`, `DiaColumnaCuadrante`, `VolleyballIcon` | Ver su sección en `docs/DESIGN.md`. En la cabecera de una ficha (`PersonHeader`) la llave de contraseña es `BotonRestablecerContrasena` con `enCabecera`. | — |

## Resumen (`components/resumen/`)

| Componente | Uso y reglas | Origen |
|---|---|---|
| `BloqueHoyEnElClub` | Agenda resumida del día. | #380 |
| `ResumenGridPrincipal` | Rejilla del Resumen. Cada columna es **una única caja independiente** (nunca dos columnas de un mismo grid compartiendo filas por `row-start`/`row-span`: deja huecos) y sincroniza con `ResizeObserver` la altura de «Hoy en el club» con la columna derecha. Ver `docs/pantallas/resumen.md`. | #427 |
| `BloqueResumenSemanal` | «Esta semana»; el detalle del día reutiliza `DetalleDiaSemanaModal`. | #618 |

## Entrenador (`components/entrenador/`)

| Componente | Uso y reglas | Origen |
|---|---|---|
| `BloqueHoyEntrenador` | «Entrenamientos y partidos de hoy». Prop `pie` (finalizados / segundo entrenador). Filas con `TrainingCard disposicion="agenda"`; marcador con `MarcadorPartido`. | #526, #525, #599 |
| `MensajeEntrenadorEditable` | «Mensaje del entrenador»: solo el comunicado vigente; se edita en un `Modal`, no inline. | #527 |
| `BloqueOperacionesAvisos` | Accesos rápidos a los 4 tipos de operaciones, cada uno a su pestaña (`?tipo=`). | #528 |
| `BloqueEquiposEntrenador` | Zona «Mis equipos» + «Clasificación» \| «Asistencia». **Dueño del filtro de equipo compartido** por los tres. | #525 |
| `MisEquiposEntrenador` | Tarjeta = filtro de equipo compartido (lo guarda quien lo monta); `›` = detalle con `DetalleMiEquipoModal`. | #529 |
| `AsistenciaEquipoEntrenador` | Su selector es el mismo filtro compartido; detalle por sesión en un `Modal`. | #530 |
| `ClasificacionEntrenador` | Reutiliza la tabla y el detalle de Deportista. | #531 |
| `SelectorEquipoEntrenador` | Selector del filtro compartido. | #531 |
| `ProximosPartidosEntrenador` | Envoltorio de `CalendarioPartidosCard` con los partidos de todos los equipos, sin selector; detalle sin «¿Asistirás?» (`sinAsistencia`). | #532 |
| `UltimosResultadosEntrenador` | Envoltorio de `CalendarioPartidosCard` con `soloResultados`. | #547 |
| `MiSemanaEntrenador` | «Mi semana»: detalle del día en un `Modal`; `‹`/`›` cambian de semana con una Server Action, sin recargar. | #533 |
| `ConvocatoriaPartidoEntrenador` | Bloque «Convocatoria» del detalle de un próximo partido, como `pie` de `DetalleProximoPartidoModal` (llega por `pieDetalleProximo` de `CalendarioPartidosCard`). | #546 |
| `AccionesPartidoEntrenador` | Reasignar / Aplazamiento / Incidencia de un partido (también en el detalle de un visitante de `BloqueHoyEntrenador`). | #599 |

## Deportista y detalles de partido (`components/deportista/`)

| Componente | Uso y reglas | Origen |
|---|---|---|
| `CalendarioPartidosCard` | Calendario de partidos. Props `soloResultados`, `pieDetalleProximo`; los descansos no cuentan como próximos. | #532, #547, #1002 |
| `DetalleProximoPartidoModal` | Detalle de un partido pendiente. Props `pie`, `sinAsistencia`, `conCalendario`. | #546, #587, #807 |
| `DetallePartidoJugadoModal` | Detalle de un partido jugado. Prop `pie` («Gestionar partido»). | #755 |
| `CabeceraDetallePartido` | Cabecera del detalle (fecha, escudos, Maps, «Información del partido»). Prop `conCalendario`. | #587, #807 |
| `EncabezadoPartido`, `EscudosPartido`, `InformacionPartido` (`BloquesDetallePartido`) | Bloques comunes del detalle de un partido por jugar y de uno jugado. | #909 |
| `BloqueAsistencia`, `useRespuestaAsistencia` | «¿Asistirás?» (Sí asistiré / No puedo ir, motivo, Guardar) y su estado, de los detalles de próximo entrenamiento y partido. | #909 |
| `DetallePartidoAbierto`, `LineaHoraLugarJornada` | El detalle que se abre desde una fila de partido (futuro o jugado) y la línea hora · lugar · jornada de sus filas. | #909 |
| `MarcadorPartido` | Marcador en sets en una fila de agenda, con «· manual» o «· provisional». | #599, #1110 |
| `DetalleMiEquipoModal` | Detalle de un equipo (plantilla, capitanía, contacto del tutor solo para el entrenador). | #529, #605, #640 |
| `ProximoEntrenamientoCard`, `ProximoPartidoCard` | Próximo entrenamiento / partido con su detalle. Props `deportistaId` (responder por un hijo) y `deportistaNombre` (el hijo, bajo el título, en la fila común de Familia). | #435, #436, #580, #1072 |
| `ClasificacionCard` | Exporta `TablaClasificacionCompacta` (prop `expandida`: todas las columnas, Pos y Equipo fijos al hacer scroll y «Leyenda», donde hay sitio; compacta en dashboards y columna derecha de Partidos; prop `significados` por columna) y `EscudoEquipo` (prop `grande`; prop `propio`: nuestro equipo en una competición ADS lleva el escudo del club, de `useEscudoClub()`). | #704, #742, #832, #1090 |

## Familia (`components/familia/`)

| Componente | Uso y reglas | Origen |
|---|---|---|
| `HoyFamiliaCard` | «Hoy» del inicio de Familia: actividades del día de todos los deportistas de la familia, con el nombre de cada uno; abre el detalle de Deportista respondiendo por ese deportista; canceladas atenuadas y sin abrir; vacía, `EmptyState` «No hay actividades hoy». | #1072 |

## Partidos (`components/partidos/`)

| Componente | Uso y reglas | Origen |
|---|---|---|
| `PartidosExplorer` | Vista general de partidos. Prop `modo` (`admin`, `entrenador`, `publico`); `actualizarResultado` y `gestion` por props (la Server Action no se importa dentro: impediría la exportación estática). Se apoya en `PeriodoPartidos` (selector y navegación del periodo, escritorio y móvil), `SeccionListaPartidos` (lista por tandas y estados vacíos) y `lib/partidos/filtrosPartidos.ts` (filtros, enlace de la URL, partido editable). | #704, #728, #755 |
| `FilaPartidoModulo` | Fila de partido del módulo. Prop `conPosicion`; rival «DESCANSA…» (`esEquipoDescanso`, `lib/partidos/descanso.ts`). | #704, #799, #870 |
| `PanelClasificacionPartidos` | Clasificación de un equipo, columna derecha. | #704 |
| `CabeceraPartidos`, `PestanasPartidos` | Cabecera (con `NuevoPartido` por la prop `acciones`) y pestañas (solo Admin). | #704, #755 |
| `FiltrosPartidosMovil` | Filtros en móvil (en lugar de `FilterBar` por debajo de `md`). Prop `periodo` (selector de periodo como rótulo y navegación, fuera del panel). Los filtros `multiple` llevan `SelectorMultiple` en su celda de la rejilla de 2 columnas. | #741, #810, #1088 |
| `FormularioPartido`, `ModalPartido`, `NuevoPartido` | Alta y edición de partidos manuales; Server Actions por la prop `acciones`. **Comparten mucho código: unificar en #908.** | #755 |
| `BloqueResultadoManual` | Bloque «Resultado» de `ModalPartido`; con `resultadoPropuesto`, trae puesto el del marcador en directo. | #799, #1110 |
| `SelectorOcupacionPartido` | Pabellón + «Pabellón completo» / «Solo algunas canchas» de un partido local. | #841 |
| `EquipoDetallePartido` | Escudo + nombre + «3º en la tabla» de cada equipo en los detalles; el rival abre `AnalisisRivalModal` y nuestro equipo abre `ModalEquipo` (información del equipo en la app, últimos resultados en la web pública). | #799, #1066 |
| `ProveedorZonaClub` (`components/`) | Zona horaria del club para los componentes cliente: `useZonaClub()`. La siembra `app/layout.tsx` (y `WebPublicaClub` con la de `datos.json`); todo formateo de fechas en el cliente la usa con `lib/formatoFecha.ts`. | #720 |
| `ProveedorEscudoClub` (`components/`) | Escudo del club (`clubes.escudo_url`) para los componentes cliente: `useEscudoClub()`. Lo pinta `EscudoEquipo` en nuestro equipo cuando el organizador no trae escudos (ADS, `proveedorUsaEscudoDelClub`). La siembra `app/layout.tsx` (y `WebPublicaClub` con el de `datos.json`). | #1090 |
| `ProveedorAnalisisRival` | Origen del análisis del rival: Server Action en la app (`cargar` y `cargarJornada`), `datos.json` en la web pública (`ProveedorAnalisisRivalWebPublica`); `cargarEquipo` + `equipo.ruta` (app) o `equipo.ultimosResultados` (web pública) deciden qué abre el nombre de nuestro equipo. | #799, #868, #1066 |
| `AccionesMarcador`, `ProveedorMarcador` (`components/partidos/`) | «Anotar», «Seguir en directo» y «Anotar yo» del marcador en directo: botones de 44 px a todo el ancho; no pinta nada si no toca. Las acciones llegan por `ProveedorMarcador`, que monta `LayoutArea`. | #1109 |
| `EnlaceCronologia`, `ModalCronologiaPartido`, `RecogidaMarcador` (`components/partidos/`) | «Ver cronología» de un partido anotado en el marcador en directo, con los sets en `SetDelActa`; se monta si el partido trae `conCronologia`. `RecogidaMarcador` no pinta nada: va en las listas de partidos y pone al día los que se están anotando. | #1110 |
| `AnalisisRivalModal`, `ResultadosRival` | Análisis del rival; desplegable «Resultados del rival (N)». | #799, #868 |
| `SeccionInformacionEquipo` (`components/equipos/`) | Información de un equipo en la temporada: resumen y racha, evolución por jornada, resultados, local/visitante y próximos partidos; la usan la pestaña Evolución de Admin y `PantallaEquipoLectura` (Entrenador, Deportista, Familia). Bloques nuevos entran como `Bloque`. | #1066 |
| `ModalEquipo`, `InformacionEquipoModal`, `UltimosResultadosEquipoModal` (`components/equipos/`) | Lo que abre el nombre de nuestro equipo en partidos: en la app, información básica + evolución mínima + enlace a la completa; en la web pública, los últimos 5 resultados. `useEquipoPulsable` decide si se puede pulsar. | #1066 |
| `GraficoEvolucion`, `ListaResultadosEquipo`, `RachaEquipo` (`components/equipos/`) | Línea jornada a jornada en SVG (puntos o posición); lista de resultados de un equipo; racha V/D. Los usan la sección y los modales. | #1066 |
| `EnlaceResultadosJornada`, `ResultadosJornadaModal` | «Resultados de la jornada» bajo «Ver acta». | #868 |
| `EnlaceActa` | «Acta» / «Ver acta» en una pestaña nueva; con `actaLiga`, abre el acta de liga en un `Modal`. **Va al lado del botón de una fila, nunca dentro.** | #860, #877 |
| `GuardarEnCalendario` | Google Calendar / Outlook / Apple `.ics`. `variante` `boton` / `icono`. | #807 |

## Ligas (`components/ligas/`)

| Componente | Uso y reglas | Origen |
|---|---|---|
| `PartidosLigaExplorer` | Partidos de las ligas. Prop `soloAsignados` (aviso «Sin partidos asignados»). | #831, #875 |
| `FilaPartidoLiga`, `EscudoPartidoLiga` | Fila (anatomía de `FilaPartidoModulo`) y escudo de un equipo de liga. | #831, #875 |
| `ModalResultadoPartidoLiga` (con `DetallePartidoLiga` y `PanelNoPresentadoLiga`) | Flujo del árbitro: detalle, set en curso, «¿Finalizar partido?» (mockup `docs/mockups/league/Referee_Match_Detail_Mobile.png`). «No presentado» solo para el organizador. | #831, #876 |
| `MarcadorSetEnCurso`, `ResumenFinalizarPartidoLiga`, `TablaSetsLiga`, `AvisoPuntosIrregulares` | Pasos del flujo del árbitro. `MarcadorSetEnCurso` lleva `invertido`/`onInvertir` (⇄, cambio de lado) y `tiemposMuertos`/`maximoTiemposMuertos`/`onTiempoMuerto` (#1019); su estado vive en `useMarcadorArbitro`. | #876, #1019 |
| `ModalActaPartidoLiga`, `ContenidoActaPartidoLiga`, `SetDelActa` | Acta del partido de liga (sets desplegables con la evolución de los puntos). `SetDelActa` admite un set sin puntos conocidos y uno empezado a mitad (`desde`), para la cronología del marcador (#1110). `ContenidoActaPartidoLiga` no usa Server Actions: sirve en la web pública. | #876, #877 |

## Pabellones, patrocinadores, cuenta y otros dominios

| Componente | Uso y reglas | Origen |
|---|---|---|
| `ChecklistCierreModal`, `AvisoCierresPendientes` (`components/pabellones/`) | Checklist de cierre de la última actividad del día en un pabellón; aviso de pendientes en el dashboard del entrenador. | #450 |
| `CarruselPatrocinadores` (`components/patrocinadores/`) | Logotipos activos: fila estática si caben, carrusel por grupos si no. `variante="pie"`. | #813, #815 |
| `PatrocinadoresLogin`, `PatrocinadoresCabecera` + `BotonPatrocinadores`, `PatrocinadoresPie`, `FranjaPatrocinadores` | Puntos de visualización; cada uno en su propio `Suspense`. `FranjaPatrocinadores` también en la web pública. | #813–#815, #823 |
| `LogoPatrocinador`, `LineasContactoPatrocinador` | Logotipo con texto si no carga; líneas de contacto (`conEnlace`). | #814, #816 |
| `components/cuenta/` (`MiCuenta`, `PaginaMiCuenta`, `DatosCuentaPropia`, `CambiarContrasenaCuenta`, `ResumenCuenta`, `GuardarCuentaPropia`, `useCuentaPropia`) | «Mi cuenta» de las cuatro áreas. | #723 |
| `components/cuenta/CerrarOtrasSesionesCuenta` | «Cerrar las demás sesiones» de Mi cuenta: bloque con título, texto y `SecondaryButton` (`LogOut`) que abre un `ModalConfirmacion` (`tono="club"`) y avisa de cuántas sesiones cerró. | #1057 |
| `components/cuenta/` (`SegundoFactorCuenta`, `AltaSegundoFactor`, `ModalCodigoSegundoFactor`, `CodigosRecuperacion`, `CampoCodigoSegundoFactor`) | Verificación en dos pasos: la sección de Mi cuenta; el alta (QR, clave, primer código y códigos de recuperación), también en `/configurar-verificacion` (`destinoAlTerminar`); el modal que pide un código; la lista de códigos con «Copiar»; y el campo del código (también en `/verificar-codigo`, con `admiteRecuperacion`). | #1056 |
| `ListaClasificaciones`, `EnlaceIrATemporada` (`components/competiciones/`) | Clasificaciones con selección múltiple; «Ir a la temporada» junto al error cuando faltan datos de un organizador. | #704, #751 |
| `SelectorSemanaCuadrante` (`components/cuadrante/`) | Selector de semana del cuadrante; `fluido`. | #810 |
| `VistaCuadrante`, `diasDelCuadrante` (`components/cuadrante/`) | Pantalla del Cuadrante de Admin y Entrenador (cabecera, semana, filtros, leyenda, rejilla); cada rol pasa sus `dias` con sus tarjetas y, si quiere, `antesDeLaRejilla` / `despuesDeLaRejilla`. Filtros y semana: `lib/calendario/parametrosCuadrante.ts`. | #909 |
| `VistaCalendarioEquipos` (`components/cuadrante/`) | Pantalla «Calendario» de Deportista y Familia; prop `sinEquipos` para el estado vacío de cada caso. | #328, #909 |
| `components/webPublica/` (`WebPublicaClub`, `ModalElegirEquipos`, `PoweredByRotamos`, `ProveedorAnalisisRivalWebPublica`) | Web pública estática: elegir equipos (recordado en el navegador), pie «Powered by» (logo importado para que se publique en `_next/static`). | #728, #743 |

## Componentes de módulo (`app/…`)

| Módulo | Componentes | Origen |
|---|---|---|
| Personas (`app/admin/personas/`) | `PersonasExplorer` (estado, filtrado y altas; una tabla por pestaña en `pestanas/`: `TablaEntrenadores`, `TablaArbitros`, `TablaDeportistas`, `TablaFamilias`, con `AccionesFila` y `CeldasPersona`; las funciones puras en `personasFiltros.ts`); `FichaDeportista` (con `PestanaInformacionDeportista`, `PestanaEquiposDeportista`, `ModalQuitarEquipo`); `BloqueFamilia` (relación familiar de una persona: como hija —tutores y hermanos— y como tutora —«Tutor de», familias y sus hijos—) y `RelacionFamiliarDeTutor` (el bloque de las fichas de entrenador y árbitro, solo si es tutora); `FormularioDeportista` (prop `onAltaCompletada`), `FormularioEntrenador` (prop `rolFijo`), `ModalAltaCompletada`; `CamposNombreApellidos` y `CampoEmailCuenta` (los 4 formularios de alta, `ModalEditarDatosPersonales` y `ModalCrearCuentaDeportista`); `BotonRestablecerContrasena` (llave `KeyRound` de lista y fichas, prop `enCabecera`; con email envía el enlace, sin él abre `ModalContrasenaTemporal`, reutilizado por `ModalOperacion`), `ContrasenaTemporalGenerada` (se muestra una vez, con «Copiar»); `ModalEquipoDeportista`; fichas `FichaDeportista`, `FichaEntrenador`, `FichaArbitro` + `ModalAsignarArbitro` | #276, #144, #646, #647, #638, #851, #875, #1073 |
| Temporadas (`app/admin/temporadas/`) | `FormularioTemporada`, `ConfiguracionTemporada`, `SelectorOrganizadores` (prop `enlaceCompeticiones` por organizador, `onCambiarActa`) + `ModalDatosOrganizador` (campos declarados por el adaptador, `camposConfiguracion` de `CompetitionProvider`, nunca por la pantalla); `BloqueEquiposTemporada`, `EquiposExplorer` + `FormularioEquipo`; `BloqueCompeticionesTemporada`, `CompeticionesExplorer`, `ModalCompeticion`; `FormularioCompeticion` con `SelectorCatalogoCompeticion` (prop `conExplorador`: sin «Buscar en toda la federación» para Clupik) y `SelectorEquipoExterno` (el equipo propio dentro del grupo, para los organizadores con `eligeEquipoExterno`) | #749, #750, #753, #754, #860, #1063 |
| Equipo (`app/admin/temporadas/[id]/equipos/[equipoId]/`) | `CamposDorsalPosiciones` + `useDorsalPosiciones` (dorsal y posiciones de un alta, también en `ModalEquipoDeportista`); `ModalDorsalPosiciones`; horarios (`FilaHorarioEquipo`, `FormularioHorarioEquipo`) con sus modales de fusión, compartición y conflicto de entrenador (`ModalFusionCanchas`, `ModalEntrenadorFusion`, `ModalCompartirEntrenamiento`, `ModalConflictoEntrenadorHabitual`), en la misma carpeta | #638, #827 |
| Ajustes (`app/admin/ajustes/`) | `BloqueImagenClub` (tipos `escudo`, `login`, `patrocinador`, `liga`, `pabellon`; props `obligatorio` y `onEliminar`); `PestanaPatrocinadores`, `ModalPatrocinador`; `PestanaAdministrador`, `BloqueProteccionDatosClub` (email de protección de datos con `Modal`; guardar publica una versión nueva de la política), `BloqueUsoAlmacenamiento` (solo lectura: base y archivos frente al plan gratuito y lo que más ocupa) | #672, #812, #879, #914 |
| Pabellones (`app/admin/pabellones/`) | `PabellonesExplorer`, `PanelPabellon` (props `atencionInicial`, `enlaceOperaciones`; el estado del formulario es suyo y las secciones están en `panel/`: `AvisoAtencionPabellon`, `ImagenPabellon`, `ListaCanchasPabellon`, `CanchasInicialesPabellon`, `CabeceraYPiePanel`), `MenuFilaPabellon`, `FilaCancha`, `FormularioCancha`, `CamposBalones` (un campo por tipo de `lib/pabellones/tiposBalon.ts`; vacío = sin configurar), `ChecklistPabellon`, `CierresPabellonModal` | #843–#847, #450, #267 |
| Torneos y Ligas (`app/admin/ligas/`) | `LigasExplorer`, `ModalLiga`, `ModalEdicionLiga`, `EdicionLigaExplorer`, `ListaJornadasLiga`, `ModalJornadaLiga`, `ClasificacionLiga`, `ModalSorteoLiga`, `ClubsParticipantesLiga`, `ModalClubLiga`, `ModalArbitrosLiga`, `ModalQuitarLiga` (props `accion`, `mensajeHecho`; sobre `ModalConfirmacion`) | #828–#832, #851, #875 |
| Entrenador (`app/entrenador/partido/[id]/`) | `PantallaPartido` | #587 |
| Login (`app/login/`) | `FormularioLogin` | #502 |

## Utilidades compartidas citadas

`lib/ordenPlantilla.ts` (orden de la plantilla por dorsal / nombre / alta),
`lib/competiciones/urlEscudo.ts` (`urlEscudo()`, nunca `/api/escudos/...` a
mano), `lib/iconoClub.ts` (escudo → icono cuadrado), `lib/obtenerPatrocinadores.ts`
y `lib/patrocinadores.ts` (`enlaceContactoPatrocinador`,
`agruparPatrocinadores`, `PatrocinadorVisible`), `lib/partidos/descanso.ts`
(`esEquipoDescanso`), `lib/partidos/actaLiga.ts` (`ActaLigaClub`),
`lib/compliance/emailProteccionDatos.ts`, `lib/formatoFecha.ts` (único punto
de formateo de fechas: instantes con la zona del club, fechas de calendario
sin zona; ningún componente formatea fechas por su cuenta) y
`lib/zonaHoraria.ts` (día de hoy, límites de rango y zonas disponibles).
