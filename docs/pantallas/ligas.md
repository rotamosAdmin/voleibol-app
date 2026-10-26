# Torneos y Ligas

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Torneos y Ligas (feature #828)

Sin mockup propio: se compone con piezas ya existentes, con el mismo lenguaje
que Temporadas y Ajustes › Patrocinadores.

* `PageHeader` («Torneos y ligas») con «+ Nueva liga» (`PrimaryButton tono="accion"`: el amarillo es de competición). No lleva buscador: hay pocas ligas, así que no se usa `AdminPageHeader`.
* Una caja por liga (`rounded-lg border border-line`, sin sombra): logotipo (48 px, `object-contain`; `Trophy` sin él), nombre en Oswald mayúsculas, lápiz (mismo botón de 32 px que en Patrocinadores) y «+ Nueva edición» (`SecondaryButton`; en móvil pasa debajo del título, a todo el ancho).
* Dentro, `DataTable` con `cabecera="texto"` de sus ediciones (Temporada y Reglas, con un lápiz por fila); sin ediciones, `EmptyState` `compacta`. Sin ligas, `EmptyState` con «Nueva liga».
* Alta y edición en `Modal` (`ModalLiga` con `BloqueImagenClub tipo="liga"` y dos `SelectorColor obligatorio={false}` —primario y secundario del acta pública, feature #1026; vacío = el de serie, con las mismas comprobaciones de formato y contraste que Apariencia—; `ModalEdicionLiga` con `FormField`). Mensaje de guardado en `text-success`/`text-danger` bajo la cabecera.
* Icono: `Trophy`, ya el de «Competición» en Equipos. En móvil, entrada en «Más».

### Edición de una liga (feature #829)

Sin mockup propio; se compone con lo que ya tiene Equipos de la temporada.

* Enlace «‹ Torneos y ligas» (`ChevronLeft`, mismo que «‹ temporada» en Equipos), `PageHeader` con el nombre de la liga, la temporada como subtítulo y el alta de la pestaña activa (`PrimaryButton tono="accion"`), y `SegmentTabs` (variante píldora, con `href`) con `Users` y `MapPin`.
* Cada pestaña es un `DataTable` (sin sombras) con lápiz (`Pencil`, solo en lo externo) y `Trash2` en `text-danger` para «Quitar de la liga» — el mismo par que Equipos —, y `StatusBadge` «Del club» (`exito`) / «Externo» (`neutral`). Sin datos, `EmptyState` con el alta.
* Altas y ediciones en `Modal` `md` con `FormField`; el «Tipo» (equipo del club / externo, pabellón del club / externo) es un `select` del formulario, no una píldora. Quitar pide confirmación en un `Modal` `sm` con `PrimaryButton tono="peligro"`.


### Clasificación de una edición de liga (feature #832)

Sin mockup propio; se compone con la tabla expandida de Deportista/web pública y la caja por jornada de #830.

* Cuarta pestaña de `SegmentTabs`: «Clasificación», con `BarChart3`. No tiene botón de alta en la cabecera.
* Una caja (`border-line`, `rounded-lg`, `bg-surface`, sin sombra) con el título «Clasificación» en Oswald mayúsculas (`text-xl font-bold tracking-wide`), «Provisional · N partidos finalizados» en `text-text-secondary` y `TablaClasificacionCompacta` con `expandida` y `significados` (leyenda de la liga). Solo las columnas de la clasificación completa: los criterios de desempate no se muestran.
* Empates sin resolver: comparten posición y, bajo la tabla, una línea por empate con `Dices` (`text-club`, no `TriangleAlert`, que es de incidencias) y el enlace «Fijar sorteo» en `text-club`.
* `ModalSorteoLiga` (`Modal` `sm`): lista numerada con la posición en Oswald `text-club` y botones `ChevronUp`/`ChevronDown` por equipo; «Cancelar» y «Guardar sorteo».

### Área del árbitro y resultado de un partido de liga (feature #831)

Sin mockup propio; se compone con la ventana de Partidos (`PartidosExplorer`, mockup `docs/mockups/matches/Partidos_Entrenador_Desktop.png`), sin clasificación.

* `/arbitro`: `CabeceraPartidos` (balón, sin pestañas), `FilterBar` (Liga, Jornada, Estado; «Por jugar» al entrar) en `md+` y `FiltrosPartidosMovil` en móvil, y una caja `border-line rounded-lg bg-surface` con `CalendarDays` y «Partidos de liga». Sidebar y `BottomNav` con «Partidos» (balón) y «Privacidad» (`FileText`).
* `FilaPartidoLiga`: misma anatomía que `FilaPartidoModulo` (casilla de fecha `bg-club/10`, «LIGA · Jornada N», local – marcador – visitante, hora y lugar o parciales, `StatusBadge` y `ChevronRight`), con el escudo del club de cada equipo (feature #875: `EscudoPartidoLiga`, `Shield` sin él; `h-7 w-7` en la fila, caja de `h-14 w-14` con borde en el detalle) y sin posición. El marcador es `bg-marfil` en `text-club`, visible también en curso.
* `ModalResultadoPartidoLiga` (`Modal` `md` con `conCerrar`, título = la liga; feature #876, mockup `docs/mockups/league/Referee_Match_Detail_Mobile.png` — referencia **funcional**: colores, botones y tipografía son los de la app, sin sombras y con radio de 8 px, así que −/+ son cuadrados de 44 px y no círculos). Tres vistas:
  * **Detalle** (pendiente, finalizado, anulado): «Jornada N · Cancha» en `text-text-secondary`, escudos (`EscudoPartidoLiga` `detalle`), nombre en Oswald mayúsculas, puntos del último set en `font-display text-4xl` y «N Sets» debajo, `TablaSetsLiga` (columnas «Set 1…N», `-` en los que no existen, filas separadas por `border-line`), `StatusBadge` del estado. Acciones apiladas: «Iniciar partido» (`PrimaryButton`) o «Corregir resultado» (solo el admin, `puedeCorregir`, y tras un `ModalConfirmacion` «¿Seguro que quieres corregirlo?»; feature #1019) / «Reabrir partido» (`SecondaryButton`), «Ver acta» si el partido empezó y «Ver detalles» (fecha, pabellón, cancha y temporada, `aria-expanded`).
  * **Set en curso** (`MarcadorSetEnCurso`): banda `bg-club/10` «● En juego» con «Inicio: hh:mm». Rejilla de tres columnas y cuatro filas para que todo quede en el mismo eje: en cada equipo, escudo, nombre en Oswald mayúsculas, «N sets» y, en la fila de abajo, los puntos del set elegido como −, un campo de 44 px editable a mano (`font-display text-2xl`) y +; en el centro, en esa misma fila, una caja `bg-marfil` con el número del set. Encima, en la fila de los escudos, un botón cuadrado de 44 px con `ArrowLeftRight` (`text-club`, borde `border-line`, `aria-pressed`) que cambia los equipos de lado (feature #1019): solo interfaz, recordado por partido en ese navegador (`lib/ligas/ladoMarcador.ts`). En una quinta fila, bajo los puntos de cada equipo, sus tiempos muertos del set elegido (feature #1019): − cuadrado de 44 px (como el de los puntos) y un botón de 44 px de alto (88 px de ancho en móvil, 98 desde `sm`) con borde `border-line`, `bg-surface` y «T. muerto n/máx.» en Inter `text-xs` semibold, en una línea; con el máximo alcanzado se deshabilita, y con máximo 0 la fila no sale. Cambian de lado con su equipo. Para que el marcador quepa a 390 px, en móvil el campo de puntos mide 40 px de ancho, los huecos se estrechan y la vista del set en curso no lleva `pr-8` (la X va en la fila del título). Sin modos: se anota con − y + o escribiendo directamente. Selector de set 1-N (cuadrados de 44 px, el elegido `bg-club`; los aún no abiertos, deshabilitados). «Finalizar set» (`PrimaryButton`) y «Finalizar partido» (`SecondaryButton` con `Clock`); con ganador, «Terminar partido» (`PrimaryButton tono="accion"`, acción de competición) sustituye a ambos. «No presentado» (solo el organizador) abre el bloque de siempre.
  * **Resumen** (`ResumenFinalizarPartidoLiga`): `Check` en caja `bg-club/10`, «¿Finalizar partido?» en Oswald mayúsculas, una caja con «Inicio del partido» y «Fin del partido» (`Clock`), otra con el escudo, el nombre y los sets de cada equipo separados por una línea, «Confirmar» (`tono="accion"`) y «Cancelar» (`SecondaryButton`).
* `EnlaceActa` con `actaLiga` y `ContenidoActaPartidoLiga` (feature #877): el acta de un partido de liga se ve en el club y en la web pública. «Acta» (fila) / «Ver acta» (detalle) con `FileText` es un botón con el mismo texto, icono y estilo que el enlace de las federaciones, y abre un `Modal` `md` con `conCerrar` (título «Acta del partido», equipos en `text-text-secondary`) con el mismo contenido que `ModalActaPartidoLiga`: datos, sets desplegables (`SetDelActa`) con todos los puntos uno a uno. Sin árbitro ni correcciones (web pública) esas líneas no salen. Sin componentes nuevos genéricos.
* `ModalActaPartidoLiga` (`Modal` `md` con `conCerrar`, feature #876): lista de datos con `border-b border-line` (árbitro, quién lo finalizó si es otra persona, inicio y fin del partido, quién no se presentó), los sets (`SetDelActa`) y las correcciones («Resultado corregido por …»). Cada set es una fila «Set N · marcador final en Oswald · horas», con sus tiempos muertos debajo en `text-xs text-text-secondary` («Tiempos muertos: equipo (hora), …», feature #1019); si se anotó punto a punto, la fila es un botón con `ChevronDown`/`ChevronUp` (`aria-expanded`) que despliega la evolución: una leyenda y el marcador tras cada anotación en fichas `rounded-lg` de `text-xs` — `bg-club/10` si puntúa el local, `bg-marfil` si puntúa el visitante, `text-danger` con «−» para una corrección y borde discontinuo con `Pencil` para puntos escritos a mano —, con la hora con segundos en el `title`. Sin anotaciones, la fila no se despliega y solo muestra el contaje final.
* Pestaña Jornadas de la edición: columna «Resultado» de `ListaJornadasLiga` con el marcador y un enlace «Resultado» que abre el mismo modal.

### Acta pública de un partido (feature #966)

Sin mockup propio; se compone como `/privacidad`: página pública (`/liga/acta/<id>`), sin sesión ni navegación de ningún rol.

* Fondo marfil y, en una columna de `max-w-3xl`, `PageHeader` «Acta del partido» con `FileText` y la liga, la jornada y el día y la hora del partido como subtítulo.
* Una caja (`border-line`, `rounded-lg`, `bg-surface`, sin sombra) con «LOCAL - VISITANTE» en Oswald mayúsculas, el pabellón y la cancha en `text-text-secondary`, y debajo `ContenidoActaPartidoLiga` sin árbitro ni correcciones, el mismo que en la web pública.
* **Marco de la liga (feature #1026).** La página es de la liga, no del club que la organiza: el `AppHeader` lleva el logotipo y el nombre de la liga (sin línea pequeña) y una regla `:root` redefine solo `--color-club` (primario) y `--color-competicion` (secundario) con los colores de la liga; el resto es la paleta de serie (`paletaDeLiga`, `lib/ligas/coloresLiga.ts`), también cuando el club tiene la suya en Apariencia. Sin colores, los de serie. Referencia de identidad: la web de la Liga Super Senior (marino y naranja, logotipo circular), sin mockup propio.
* Un partido que no está finalizado o no existe: la página 404 de la app.

### Asignaciones de árbitros (feature #875)

Sin mockup propio (el mock `docs/mockups/league/Referee_Main*.png` es de la lista del árbitro, que sigue siendo la ventana de Partidos); se compone con Personas y la pestaña Jornadas.

* Personas: pestaña «Árbitros» de `SegmentTabs` con `Whistle`, entre Entrenadores y Deportistas; misma anatomía que Entrenadores (`DataTable`, `FilterBar` con Competición y Estado, `DataCard` en móvil con el dato «Arbitra») y alta «Nuevo árbitro» en un `Modal`.
* Ficha del árbitro (`FichaArbitro`): la del entrenador (`PersonHeader`, «Datos personales», «Administración», `BloqueProteccionDatos`) con un `InfoBlock` «Competiciones que arbitra» en lugar de equipos e historial. Cada asignación es una fila con el título (equipos, «Jornada N» o «Edición completa»), un `StatusBadge` neutral con su nivel y la competición en `text-text-secondary`; `Trash2` en `text-danger` para quitarla; sin asignaciones, `EmptyState compacta`. «Asignar» es la `accion` del `InfoBlock`.
* `ModalAsignarArbitro` (`Modal`, `FormField`): edición, «Qué arbitra» (edición completa / una jornada / partidos concretos), jornada y casillas de 44 px con los partidos.
* Pestaña Jornadas: una línea con `Whistle` (`text-text-secondary`) y el enlace «Árbitros de la edición» sobre la lista; por jornada, otra con los árbitros propios y «Árbitros» (`text-club`); en la tabla de partidos, columna «Árbitros» con los efectivos y un botón `Whistle` por fila. `ModalArbitrosLiga` (`Modal`): casillas de 44 px con borde (como la lista de equipos de `ModalJornadaLiga`) y «Ya lo cubren» aparte, solo informativo.
* `/arbitro` sin asignaciones: `EmptyState compacta` «Sin partidos asignados».

### Jornadas de una edición (feature #830)

Sin mockup propio; se compone con `EdicionLigaExplorer` y la caja por liga de `LigasExplorer`.

* Tercera pestaña de `SegmentTabs`: «Jornadas», con `CalendarDays`. El alta es «+ Añadir jornada» (`PrimaryButton tono="accion"`), que no aparece sin al menos dos participantes y un pabellón (`EmptyState` que lo explica) ni en una temporada cerrada.
* `ListaJornadasLiga`: una caja por jornada (`border-line`, `rounded-lg`, `bg-surface`, sin sombra) con el título «Jornada N» en Oswald mayúsculas (`text-xl font-bold tracking-wide`, como el nombre de cada liga), la fecha larga, y pabellón · hora · duración · partidos por equipo en `text-text-secondary`; `Trash2` en `text-danger` para eliminar. Dentro, un `DataTable` de sus partidos (hora, cancha, local, visitante, `StatusBadge` de estado).
* `ModalJornadaLiga` (`Modal` `xl`, `FormField`), en dos pasos: formulario de datos con la lista de equipos en casillas de 44 px de alto, y propuesta editable. Cada partido es una fila con hora, cancha, local, «vs», visitante y `Trash2`, en campos de 44 px con borde (como `FilterBar`, sin píldoras); los errores de validación van en `text-danger` bajo la lista y bloquean «Confirmar jornada». Los avisos de conflicto con el cuadrante, tras confirmar, salen como texto bajo la cabecera de la pantalla (no en amarillo: ese color es de acciones de competición).
