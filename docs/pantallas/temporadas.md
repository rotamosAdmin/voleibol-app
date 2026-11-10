# Temporadas

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Temporadas (feature #749)

Mockup `docs/mockups/seasons/Temporadas_Desktop.png` (épica #500). La
cabecera verde y el sidebar del mockup (lema, ilustración, opciones) no
cambian: son los globales. Las cifras y nombres del mockup son ilustrativos.

* **Cabecera** (`CabeceraTemporadas`): `PageHeader` sin separador, con
  `CalendarDays` (40px, `text-club`), "Temporadas" (Oswald, §3, aunque el
  mockup lo muestre en minúsculas) y "Configura la temporada y gestiona
  equipos y competiciones."; a la derecha, el selector y el `⋮`. No
  `AdminPageHeader`: siempre lleva buscador y el mockup no lo tiene.
  * Selector (`SelectorTemporada`): `<select>` nativo con
    `CLASE_SELECT_FILTRO` de `FilterBar` y `CalendarDays` dentro, a la
    izquierda. Opción: solo el nombre de la temporada (sin fechas ni
    estado, decisión del usuario en la #753; los muestra la franja). Elegir
    una solo navega a su ficha.
  * `⋮` (`MenuTemporada`): botón de 44px con borde, como el campo de al
    lado; menú flotante (borde + `shadow-lg`, única sombra de la pantalla
    junto a los `Modal`) con "Nueva temporada" (`Plus`), "Activar temporada"
    (`CircleCheck`) y "Cerrar temporada" (`Lock`). Cada opción abre su
    `Modal`; nada se ejecuta sin confirmar.
* **Franja** (`FranjaTemporada`): caja `bg-club/5` con borde, icono
  `CalendarDays` en un cuadrado `bg-club/10`; nombre (Oswald `text-2xl`) +
  `StatusBadge` (Activa `exito`, Inactiva/Cerrada `neutral`, siempre con
  texto); fechas y la ayuda del mockup en `text-text-secondary`. A la
  derecha, separada por `border-l` desde `md`, `CalendarDays` + "Selecciona
  otra temporada en el selector superior".
* **Rejilla**: tres cajas independientes desde `xl` (Configuración |
  Equipos | Competiciones, `items-start`, lección de
  `ResumenGridPrincipal`); en `lg`, dos columnas y Competiciones ocupa la
  fila de abajo entera; en móvil, una columna en ese orden, con
  `BottomNav`.
* **Configuración de la temporada** (`ConfiguracionTemporada`): tarjeta con
  borde; `Settings` en un cuadrado `bg-club/10`, título Oswald `text-lg`,
  "Datos generales y organizadores." y, a la derecha, `SecondaryButton`
  "Editar" con borde y texto `club` (como el mockup; no en una temporada
  cerrada). "Datos generales" (Inter seminegrita) con `FormField`: nombre a
  todo el ancho; inicio y fin en dos columnas desde `sm`, con
  `CalendarDays` dentro del campo. En solo lectura son los mismos campos
  (`readOnly`, fechas dd/mm/aaaa); "Editar" los habilita (fechas `type="date"`)
  y añade "Cancelar" + `PrimaryButton` "Guardar" al pie. Errores junto al
  campo (borde `danger` + mensaje de `FormField`).
* **Organizadores** (feature #750, `SelectorOrganizadores`, debajo de
  "Datos generales" tras un `border-t`, mismo «Editar»): "Organizadores"
  (Inter seminegrita) y "Selecciona los organizadores…" (`text-xs
  text-club`, como el mockup); lista con borde y divisores: logo del
  organizador (feature #762, 36 px, `object-contain`, sin recortar en
  círculo: el de la FMVB tiene texto hasta el borde) o, sin él (Manual,
  CSV), icono genérico `Landmark` en un círculo `bg-club/10`; nombre
  (seminegrita) y descripción
  (`text-xs text-text-secondary`) y la casilla a la derecha (`accent-club`,
  deshabilitada fuera de «Editar»). Con datos del club, una línea más
  sangrada bajo la descripción: "Etiqueta: valor · …" o `StatusBadge`
  "Faltan datos" (`advertencia`) y el enlace de texto "Ver datos" / "Editar
  datos". Al pie, la nota del mockup: `Info` + texto sobre `bg-marfil`
  (mismo patrón que las pestañas de Ajustes). Los datos se piden y editan
  en `ModalDatosOrganizador` (un `FormField` por campo del adaptador, con
  su ayuda debajo; "Cancelar" + "Aceptar", que solo los devuelve: se
  guardan con la temporada). Desmarcar uno con competiciones muestra
  debajo, en `text-danger`, cuántas tiene y "Ver competiciones". El alta
  (`ModalNuevaTemporada`, ahora `ancho="md"`) reutiliza el mismo bloque.
* **Equipos de la temporada** (feature #753, `BloqueEquiposTemporada`):
  misma cabecera de tarjeta que Configuración con `Users` y, a la derecha,
  `PrimaryButton` «Gestionar equipos» (`h-9`) en la fila del título y el
  subtítulo debajo a todo el ancho. Debajo, una franja única (`bg-club/5`,
  sin borde, `divide-x divide-line`) con tres `KpiCard compacta` (totales,
  con competición, sin competición; la última `error` y enlazada solo si es
  mayor que 0). Tras un `border-t`, «Equipos destacados» (Inter
  seminegrita) con `DataTable cabecera="texto"` sin ordenación ni
  paginación: `VolleyballIcon` + nombre (y `StatusBadge` «Sin
  competición» `advertencia` debajo, con texto), categoría (`StatusBadge`
  `info`) y género («M»/«F»/«Mixto», `StatusBadge` `neutral`) — un único
  tono para todas las categorías: el mockup colorea cada una, pero no hay
  paleta por categoría en el sistema. Al pie, «Ver todos los equipos»
  (`text-club` + `ArrowRight`). Sin equipos, `EmptyState compacta`.
* **Competiciones de la temporada** (feature #754,
  `BloqueCompeticionesTemporada`): misma cabecera de tarjeta con `Trophy`;
  como en el mockup, «Gestionar competiciones» (`PrimaryButton` `h-9`) va
  debajo del subtítulo, alineado a la derecha. Franja de cuatro `KpiCard
  compacta` como la de Equipos (2×2 en móvil y en un tercio de pantalla,
  `xl`, donde cuatro en fila no caben; en fila con divisores en `lg`): totales,
  sincronizadas, pendientes y con errores (`error` y enlazada al listado
  con `?estado=error` solo si hay alguna; el «Activas» del mockup no existe
  en el modelo). Tras un `border-t`, «Últimas competiciones configuradas»
  (Inter seminegrita): hasta 5 filas con borde (como el mockup), cada una un
  botón entero: logo del organizador (feature #762, 40 px, `object-contain`,
  sin borde ni círculo) o, sin él (Manual, CSV), `Trophy` en un círculo
  `bg-club/10`; nombre (hasta dos líneas), `StatusBadge` `neutral` con el organizador (y «Con
  errores» `error` si alguna fila falla), «N equipos» en `text-xs
  text-text-secondary`, `RefreshCw` (sincroniza esa competición, todas sus
  filas) y `ChevronRight`; la fila abre `ModalCompeticion`. A la derecha
  del título de la lista, un `RefreshCw` solo icono «Actualizar todas las
  competiciones» (sin botón con texto, decisión del usuario); ninguno de
  los dos en manuales ni en una temporada cerrada. El resultado, en una
  línea `text-success`/`text-danger` bajo el título. Al pie,
  «Ver todas las competiciones» (`text-club` + `ArrowRight`). Sin
  competiciones, `EmptyState compacta` (`Trophy`) con «Nueva competición».
* **Detalle de una competición** (`ModalCompeticion`, desde la #754 con el
  formato de los detalles de partido): `Modal ancho="lg" conCerrar` con
  cabecera propia — `Trophy` en un cuadrado `bg-club/10`, nombre (Oswald
  `text-lg`) y `StatusBadge` de organizador (`neutral`) y estado —; equipo
  (o selector «Equipo» con `FormField` si la competición agrupa varios) y
  última sincronización en dos columnas desde `sm`; el último error en un
  aviso `border-danger/40 bg-danger/10` con `CircleAlert`; acciones
  «Sincronizar ahora» (`RefreshCw`), «Editar» (`Pencil`) y «Borrar»
  (`Trash2`, texto `danger`); tras un `border-t`, «Clasificación» con
  `TablaClasificacionCompacta` (escudos y equipo propio resaltado, la de
  Partidos), no la `DataTable` antigua. Editar y Borrar sustituyen el
  contenido del propio modal (`ancho="md"`; borrar confirma con
  `PrimaryButton tono="peligro"`).
* **Listado de competiciones** (`/admin/temporadas/[id]/competiciones`,
  feature #754, `CompeticionesExplorer`, sin mockup propio): mismo patrón
  que el de equipos — «‹ temporada», `AdminPageHeader` (buscador + «Nueva
  competición»), `FilterBar` (equipo, organizador, estado) y `DataTable` con
  `DataCard compacta` en móvil. Debajo de los filtros, «Actualizar todo»
  (`SecondaryButton` + `RefreshCw`) con una línea que explica qué hace;
  «Actualizar catálogo» sigue dentro del formulario de alta, junto al
  selector del catálogo, para que no se confunda con sincronizar. Por fila,
  `RefreshCw` «Sincronizar ahora» y `ChevronRight` al detalle; el motivo de
  un error, bajo su `StatusBadge` en `text-xs text-danger`. El resultado de
  sincronizar, en una línea (`text-success`/`text-danger`) sobre la tabla.
  En una temporada cerrada, solo consulta.
* **Formulario de competición con ADS Sierra** (`FormularioCompeticion`,
  feature #1063, sin mockup propio: el formulario de siempre). Igual que con
  una federación —«Competición del catálogo» y «Actualizar catálogo»—, pero
  sin «¿No aparece tu competición? Buscar en toda la federación». Al elegir
  la competición aparece debajo `SelectorEquipoExterno`: `FormField`
  «Vuestro equipo en el grupo» con un `CampoSelect` («Cargando equipos…»
  mientras llegan, luego «Selecciona…» y los equipos de la clasificación
  subida). Si falta la clasificación, el motivo en `text-sm text-danger`;
  una clasificación sin equipos, `EmptyState sinMarco compacta` con `Users`.
  Al elegir la competición, sets por partido pasa a 3.
* **Listado de equipos** (`/admin/temporadas/[id]/equipos`, feature #753,
  `EquiposExplorer`, sin mockup propio): patrón de Personas —
  «‹ nombre de la temporada» (`ChevronLeft`, `text-text-secondary`) encima
  de `AdminPageHeader` (buscador + «+ Nuevo equipo»), `FilterBar` (tipo de
  liga, categoría, género, competición) y `DataTable` con `DataCard
  compacta` en móvil. Acciones `Pencil`/`Trash2` por fila; alta y edición
  en `Modal ancho="md"` con `FormField`; borrado confirmado con
  `PrimaryButton tono="peligro"`. En una temporada cerrada, sin acciones.
* **Sin temporada activa**: cabecera (selector sin selección) + `EmptyState`
  (`CalendarDays`) con "Nueva temporada" y, si hay no cerradas, "Activar
  temporada".

## Ficha de un equipo: Gestión y Evolución (feature #1066)

`/admin/temporadas/[id]/equipos/[equipoId]`, sin mockup propio. La cabecera
(`CabeceraFichaEquipo`: «← Volver a equipos», nombre con sus insignias) lleva
debajo `SegmentTabs variante="bloque"` con dos pestañas como enlaces
(`Users` Gestión, `TrendingUp` Evolución, `?pestana=evolucion`).

* **Gestión**: entrenadores, deportistas y horarios, como antes.
* **Evolución** (`PestanaEvolucionEquipo` → `SeccionInformacionEquipo`): la
  competición del equipo (si tiene varias, un `CampoSelect` «Competición»
  con la vigente seleccionada) y, en bloques con título (`font-display`
  mayúsculas, `text-sm`) separados por una línea de 1 px, sin tarjetas:
  1. **Resumen**: `dl` de cifras (`font-display text-xl`) en 2 columnas
     (4 desde `sm`) y la racha de los últimos 5 con `StatusBadge` V
     (`exito`) / D (`error`), la última a la derecha.
  2. **Evolución por jornada**: dos `GraficoEvolucion` (puntos acumulados y
     posición, la 1ª arriba) en SVG con `stroke-club`, una columna en móvil
     y dos desde `md`; cada uno lleva una tabla `sr-only`. Debajo, la nota
     de que la posición es orientativa y, si no coinciden con la
     clasificación oficial, el aviso de los puntos.
  3. **Resultados**: `ListaResultadosEquipo` (jornada, rival con escudo,
     «vs»/«@», marcador en sets `text-club`/`text-danger` y parciales).
  4. **Local frente a visitante**: tabla de jugados, ganados, perdidos y sets.
  5. **Próximos partidos**: jornada, rival, fecha y hora o «Fecha y hora por
     confirmar».
  Sin competición, sin clasificación ni partidos sincronizados, o sin
  partidos pendientes: `EmptyState`. Es el destino de «Ver evolución completa» del
  modal que abre el nombre del equipo en Partidos. Entrenador, Deportista y Familia ven la
  misma sección en solo lectura (`/<área>/equipo/[equipoId]`, «← Volver…»
  y el nombre del equipo).
