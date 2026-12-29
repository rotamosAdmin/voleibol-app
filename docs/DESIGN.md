# DESIGN.md · Sistema de diseño de Rotamos

> Documento maestro del sistema de diseño: principios, tokens, tipografía, iconografía, responsive y anatomía de los componentes canónicos. Las especificaciones de cada pantalla están en `docs/pantallas/` (índice en §13) y el catálogo de componentes, con dónde vive cada uno, en `docs/COMPONENTES.md`. La referencia visual es el mockup institucional del primer club (Club Voleibol Collado Villalba, épica #72); los colores de cada club salen de su paleta (Ajustes › Apariencia).

---

## Índice

- [1. Filosofía del diseño](#1-filosofía-del-diseño)
- [2. Paleta de colores](#2-paleta-de-colores)
- [3. Tipografía](#3-tipografía)
- [4. Espaciado y layout](#4-espaciado-y-layout)
- [5. Iconografía](#5-iconografía)
- [6. Componentes globales](#6-componentes-globales)
- [7. Componentes Entrenador](#7-componentes-entrenador)
- [8. Componentes Administración](#8-componentes-administración)
- [9. Responsive](#9-responsive)
- [10. Componentes reutilizables (F055)](#10-componentes-reutilizables-f055)
- [11. Reglas de implementación](#11-reglas-de-implementación)
- [12. Prioridad de la especificación](#12-prioridad-de-la-especificación)
- [ANEXO A · Índice de mockups contractuales](#anexo-a--índice-de-mockups-contractuales)
- [13. Especificaciones de pantalla](#13-especificaciones-de-pantalla)

---

# 1. Filosofía del diseño

## Objetivo

Construir una aplicación con identidad propia del club, alejada del aspecto de un dashboard SaaS genérico.

Los principios de diseño son:

* **Sencillez:** la información importante debe encontrarse en menos de 3 segundos.
* **Rapidez:** minimizar clics y navegación innecesaria.
* **Coherencia:** todos los módulos reutilizan los mismos componentes.
* **Identidad deportiva:** estética editorial e institucional.

## Principios UX

1. Jerarquía antes que decoración.
2. Espacio en blanco como elemento de diseño.
3. Colores únicamente con significado funcional.
4. Iconografía ligera (outline).
5. Los componentes se reutilizan; no se rediseñan.

---

# 2. Paleta de colores

Fuente única de verdad: bloque `@theme` de `app/globals.css` — de ahí
salen las utilidades Tailwind (`bg-club`, `text-danger`, etc.). No existe
ningún módulo TS paralelo: `lib/design/colors.ts` se eliminó (techdebt
#405) por no tener consumidores reales.

Los valores de la tabla son los **por defecto**: desde la feature #673,
Ajustes › Apariencia permite al club cambiar `club`, `competicion`, `ink`,
`marfil`, `surface`, `text-secondary` y `line` (`lima` no, sin usos; los
semánticos `success`/`warning`/`danger`/`info`, tampoco). `app/layout.tsx`
redefine sus variables CSS, así que cualquier utilidad de token (incluidas
las de opacidad, `bg-club/5`) sigue la paleta del club; un hex suelto o una
clase `gray-*`, no — otra razón para no usarlos (techdebt #716:
`tests/lib/clasesColorTokens.test.ts` falla si `app/` o `components/`
usan una clase de la paleta de Tailwind o un hex arbitrario `[#…]`; para
el gris neutro, `border-line`, `text-text-secondary`, `bg-marfil` y, en
etiquetas, `bg-line/40`). Los valores por defecto
viven también en `lib/paletaClub.ts` (un test comprueba que coinciden con
`@theme`).

Los emails HTML no pueden leer variables CSS ni clases de Tailwind: sus
colores van en línea, pero salen de la paleta del club vía
`obtenerColoresEmail()` (`lib/email/coloresEmail.ts`, feature #715),
nunca de un hex en la plantilla (`tests/lib/coloresEmail.test.ts` lo
comprueba). La estructura común (contenedor, título, bloques y pie) está en
`lib/email/plantilla.ts` (`docs/ARCHITECTURE.md` §Patrones). Los avisos mezclan `competicion` al 20 % sobre `surface` en un
hex sólido (Outlook no entiende la transparencia), como
`bg-competicion/20 text-ink` en la app.

| Token             | Clase Tailwind      | Color     | Uso                   |
| ------------------ | -------------------- | --------- | ---------------------- |
| `club`             | `bg-club`/`text-club` | `#0F5A2A` | Verde institucional    |
| `lima`             | `bg-lima`/`text-lima` | `#8CC63F` | Detalles deportivos    |
| `competicion`      | `bg-competicion`      | `#F2C230` | Acciones de competición |
| `marfil`           | `bg-marfil`           | `#F5F5F0` | Fondo general          |
| `ink`              | `text-ink`            | `#111111` | Texto principal        |
| `text-secondary`   | `text-text-secondary` | `#555555` | Texto secundario       |
| `line`             | `border-line`         | `#D8D5CF` | Líneas y bordes        |
| `surface`          | `bg-surface`          | `#FFFFFF` | Tarjetas               |
| `success`          | `bg-success`/`text-success` | `#2E7D32` | Estados positivos |
| `warning`          | `bg-warning`          | `#F2C230` | Pendiente              |
| `danger`           | `bg-danger`/`text-danger` | `#D64545` | Cancelaciones/errores |
| `info`             | `bg-info`/`text-info` | `#2563EB` | Informativo            |

---

# 3. Tipografía

## Oswald

Usos:

* H1
* H2
* Nombre de equipos
* Cabeceras de módulos

Siempre en mayúsculas.

## Inter

Usos:

* Texto
* Formularios
* Tablas
* Etiquetas
* Metadatos

---

# 4. Espaciado y layout

## Escala

| Token | px |
| ----- | -: |
| xs    |  4 |
| sm    |  8 |
| md    | 16 |
| lg    | 24 |
| xl    | 32 |
| xxl   | 40 |
| xxxl  | 48 |

## Bordes

* General: **4 px**
* Componentes: **8 px**

Nunca utilizar radios superiores, con dos excepciones que vienen de los mockups:

* **Círculos** (`rounded-full` en elementos de igual alto y ancho): avatares e iniciales, iconos en círculo de las filas y tarjetas, puntos de leyenda y de carrusel, el pulgar y la pista de `Interruptor`, la barra de arrastre de `Modal` superior.
* **Píldoras** solo donde el mockup las dibuja: `SegmentTabs` `variante="pildora"`, las insignias sólidas de `StatusBadge` y las etiquetas de rival/competición de los detalles de partido. Un control de periodo o de vista nunca es una píldora (`docs/WORKFLOW.md`).

---

# 5. Iconografía

Biblioteca oficial: **Lucide**

## Reglas

* Outline únicamente.
* Sin relleno.
* Stroke 1.5–1.75 (lo habitual, 1.75).
* Excepciones con su valor fijo: **2.25** en los iconos de `BottomNav` (legibilidad en móvil) y **2.5** en los iconos de metadatos de 14–16 px de las filas y tarjetas (`MapPin`, `User`, `Clock`, `Hash`), que con trazo fino se pierden. Ningún otro valor (lo comprueba `tests/lib/designSystemSinDesviaciones.test.ts`).
* Tamaño habitual: 16–20 px.
* Color según contexto.

Iconos oficiales:

* Calendar
* MapPin
* User
* Volleyball
* TriangleAlert
* Trash2
* Eye
* Pencil — editar; también «Anotar» un partido en el marcador en directo (feature #1109)
* Radio — «Seguir en directo» un partido (feature #1109)
* ArrowRight
* Lock — cerrar temporada (histórico inmutable, issue #361): nunca `Trash2`, no es un borrado
* ArrowLeftRight — cambiar los equipos de lado en el marcador del árbitro (feature #1019): solo interfaz, no cambia local ni visitante

---

# 6. Componentes globales

## AppHeader

Barra superior verde institucional.

Contiene:

* Escudo
* Nombre del club
* Notificaciones
* Patrocinadores (feature #814 — mockups
  `docs/mockups/ads/Ajustes_Patrocinadores_Desktop.png` y
  `Patrocinadores_Vista_Mobile.png`): justo a la izquierda del perfil, en
  Admin, Entrenador, Deportista y Familia (prop `acciones` de
  `AppLayout`/`AppHeader`). `Handshake` de 22 px con «Patrocinadores»
  debajo (Inter 12 px), blanco; en desktop/tablet ocupa el alto de la
  cabecera, sobre el mismo fondo `bg-club` (sin bloque propio). En móvil (por debajo de `md`) solo
  el icono, en un botón redondo de 36 px (nombre accesible
  «Patrocinadores»): el rótulo no cabe junto al club y el perfil.
  Sin patrocinadores activos no aparece. Abre la modal descrita en
  §"Patrocinadores en la cabecera".
* Perfil (`MenuUsuario`, feature #723 — mockups
  `docs/mockups/Player/VistaJugador_Desktop.png` y
  `docs/mockups/users/responsive/F056_Admin_Mobile_More.png`): a la
  derecha, círculo `bg-surface` con las iniciales (nombre de pila + primer
  apellido, Oswald `text-club`; 44 px en desktop, 36 px en móvil), nombre
  (Inter seminegrita, blanco) y rol principal debajo (Inter 12 px,
  `text-white/80`; el primero según `NOMBRE_ROL`) y `ChevronDown`. Nombre y
  rol se truncan a 12rem. En móvil (por debajo de `md`, feature #814) solo
  el círculo de las iniciales, sin nombre, rol ni flecha (siguen en su
  nombre accesible): no cabían junto al club y «Patrocinadores». Sustituye
  a "Hola, {nombre}" y al botón "Cerrar sesión" de la cabecera, en las
  cuatro áreas y también en móvil. Abre un popover (`border-line`, `bg-surface`,
  `shadow-md`, alineado a la derecha) con dos filas Inter 14 px e icono 18
  px `text-club`: "Mi cuenta" (`User`, enlace a `/<área>/cuenta`) y "Cerrar
  sesión" (`LogOut`, separada por un borde). "Privacidad" no está aquí:
  sigue en sidebar, "Más" y pie. Menú accesible: se cierra con Escape
  (foco de vuelta al botón), clic fuera, Tab y al elegir; flechas,
  Inicio y Fin recorren las opciones. Login, privacidad y 404 no pasan
  usuario: sin perfil. La Server Action de cerrar sesión llega en
  `usuario.cerrarSesion` (la pone `usuarioCabecera()`), nunca importada en
  `MenuUsuario`: la web pública importa `AppHeader` y su exportación
  estática no admite Server Actions en el árbol (bugfix #802, test
  `tests/lib/webPublicaSinServerActions.test.ts`).
* Botón hamburguesa (`Menu`, junto al escudo) — en Administración y, desde
  la issue #565, en Entrenador; solo desktop/tablet: pliega/expande
  `AdminSidebar` (ver más abajo). No aparece en móvil (ahí no hay sidebar)
  ni en Deportista/Familia (siguen con TopTabs).

## TopNavigation

Menú horizontal de Deportista y Familia (Entrenador lo usaba hasta la issue
#565, que lo sustituyó por `AdminSidebar` en desktop/tablet).

Fondo blanco.

Activo mediante línea verde inferior.

## BottomNavigation

Navegación móvil (`BottomNav`) de Administración y Entrenador; Deportista y Familia usan `TopTabs`. Cuatro elementos como máximo:

* Entrenador: Inicio, Cuadrante, Entreno extra, Más.
* Administración (con «Más»): Inicio, Personas, Temporadas, Más.
* Administración sin «Más» (responsable de material): sus módulos directos (Operaciones, Pabellones, Estadísticas); la secretaría, solo Personas.

El resto de entradas del sidebar van en la pantalla «Más» (ver más abajo).

## AdminSidebar

Sidebar claro de administración. Iconos de navegación (feature #853, igual
en Admin, Entrenador y accesos rápidos del Resumen): Temporadas `Layers3` y
Cuadrante `CalendarClock` (en sidebar, `BottomNav` y "Más"), para no repetir
`CalendarDays`; Torneos y Ligas sigue con `Trophy`. Reutilizado tal cual en Entrenador desde
la issue #565 (mockup `docs/mockups/Staff/VentanaEntrenador_Desktop.png`),
mismo componente y mismo tamaño de fila que en Admin — sin variante propia.
Opciones de Entrenador: las 7 que tenía TopTabs (Inicio `Home`, Cuadrante
`CalendarClock`, Entrenamiento puntual `Zap`, Partidos `Swords`, Incidencia
general `TriangleAlert`, Solicitud `Send`, Mensaje al equipo
`MessageSquare`), no las del mockup; Partidos y Mensaje usan los iconos ya
fijados en `/entrenador/mas`, no los del mockup. La caja "Cambiar equipo" y
la ilustración inferior del mockup quedan fuera (decisión explícita del
usuario). Etiquetas largas pasan a dos líneas en vez de truncarse.

Bloque "Administración" (feature #670, mockup
`docs/mockups/adjustments/Identidad_Desktop.png`): prop `seccion` — tras
la lista, separador superior gris (`border-line`) y rótulo en mayúsculas
(Inter `text-xs`, `text-text-secondary`, oculto al plegar), con sus
propios enlaces y el mismo estado activo. Hoy solo "Ajustes" (`Settings`,
solo admin). El resto del sidebar del mockup no es contractual (lista
desactualizada): se mantienen los enlaces reales.

Desde la feature #577, Admin y Entrenador cierran su lista con
"Privacidad" (`FileText`) → `/privacidad`, también en su pantalla "Más".
No se usa `ShieldCheck`, que ya identifica el bloque "Administración" de
las fichas de persona.

**Regla contractual:**

* Fondo blanco.
* Separador derecho gris.
* Elemento activo verde suave.
* Nunca utilizar sidebar oscuro.

**Plegado (desktop/tablet, issue #321):** el botón hamburguesa de
`AppHeader` alterna entre expandido (ancho completo, icono + etiqueta) y
un carril de solo iconos (~64px, se ocultan las etiquetas) — mismo fondo,
separador y estado activo que expandido, nunca un tercer estilo. No hay
mockup que cubra este estado; es una decisión de implementación, no
contractual.

**Móvil (`<768px`):** no se muestra ni en Admin ni en Entrenador (que
sigue con su `BottomNav` + "Más", sin cambios) — Admin usa `BottomNav` (Inicio /
Personas / Temporadas / Más, issue #362 — Temporadas sustituye a Equipos,
que dejó de ser una sección propia de Administración) igual que Entrenador.
Ver "Más" más abajo.

## Modal

Diálogo centrado (`components/ui/Modal.tsx`), única superficie con sombra
junto a popovers y menús flotantes. Se monta siempre en `document.body` con
un portal (bugfix #687), no dentro del componente que lo abre: así ningún
contenedor con opacidad, `transform` o `z-index` propio (p. ej. una
`TrainingCard` cancelada, con `opacity-60`) puede taparlo ni volverlo
semitransparente. No envolver un `Modal` en otro contenedor para
posicionarlo.

Accesibilidad (techdebt #905, `components/ui/useFocoModal.ts`): al abrirse el foco va al primer control del panel (el botón `X` solo si no hay otro; un `autoFocus` del contenido manda), y si no hay controles, al propio panel (`tabIndex={-1}`). Mientras está abierto, Tab y Mayús+Tab dan la vuelta dentro del panel (con varios modales apilados, solo en el de arriba) y la página de detrás no hace scroll. Al cerrarse, el foco vuelve al elemento que lo tenía, normalmente el botón que lo abrió. El diálogo siempre tiene nombre accesible: `titulo` o, con una `cabecera` propia sin título, la prop `etiqueta` (el tipo la exige). `posicion="lateral"` no es modal (el listado de detrás sigue usable): lleva foco inicial y devolución, pero ni trampa, ni bloqueo de scroll, ni `aria-modal`.

Prop `posicion="superior"` (feature #741, mockup
`docs/mockups/matches/FiltroPartidos_Expanded_Mobile.png`): panel anclado
arriba bajo la cabecera verde (72 px), a todo el ancho, con asa decorativa
y sin oscurecer el fondo (así lo dibuja el mockup); sigue cerrando con
Escape o al pulsar fuera. Prop `cabecera`: sustituye al rótulo de `titulo`
(que sigue dando el nombre accesible), p. ej. icono + "Filtros" + `X`.
Prop `conCerrar` (feature #741): botón `X` "Cerrar" (44 px, `text-ink`) en
la esquina superior derecha del panel, para paneles altos en los que en
móvil apenas queda fondo que pulsar. Quien lo usa deja `pr-8` en su primera
fila. Primer uso: los detalles de partido (`DetallePartidoJugadoModal` y
`DetalleProximoPartidoModal`, en móvil y escritorio); la `X` pasa por el
mismo cierre que Escape o el fondo (con el aviso de respuesta sin guardar).
Feature #782: la llevan ya todos los modales de la app con título —
detalles de Deportista/Familia/Entrenador, acciones del Entrenador,
Partidos, web pública, Operaciones, Personas, Temporadas, Ligas, Horarios,
Pabellones y Ajustes (también Patrocinadores)—; con `titulo`, `Modal` deja `pr-8` al rótulo cuando
hay `conCerrar`, y en los que ponen su propia cabecera o primera fila se
deja `pr-8` ahí. La `X` pasa siempre por el mismo cierre que el botón
«Cancelar»/«Volver»/«Cerrar» del modal (mismos avisos) y, si ese botón se
deshabilita mientras guarda, el `onCerrar` que se pasa a `Modal` también
ignora el cierre en ese estado (`() => !guardando && cerrar()`), de modo
que la `X`, Escape y el fondo se comportan igual que «Cancelar». Solo
quedan sin `conCerrar` los paneles con su propia `X` (`PanelFiltrosMovil`,
`posicion="lateral"`).
Prop `posicion="lateral"` y `pie` (feature #843, mockup
`docs/mockups/venues/gestionPabellones_Desktop.png`): panel fijo a la derecha
(396 px en desktop/tablet, a todo el ancho en móvil), bajo la cabecera verde, de
alto completo, borde izquierdo de 1 px, sin sombra y SIN fondo oscurecido: el
listado de detrás sigue visible y usable, así que no cierra al pulsar fuera (sí
con Escape o la `X` de su `cabecera`). `cabecera` fija arriba, contenido con su
propio scroll y `pie` (acciones) fijo abajo. Primer uso: «Editar pabellón»; desde la
feature #267 «Editar pabellón» se abre como modal centrado (`ancho="xl"`) y `pie` también
funciona en `posicion="centro"` (acciones fijas abajo del panel, solo scroll vertical).
`DataTable` admite `alPulsarFila` (la fila entera hace algo, sin ruta).
Prop `ancho="xl"` (`max-w-3xl`, feature #742): la clasificación expandida
de «Ver completa». Prop `ancho="2xl"` (`max-w-5xl`, feature #814): la
modal de patrocinadores de la cabecera en tres columnas. Con un modal abierto sobre otro (la leyenda de la
clasificación), Escape cierra solo el de arriba.

## ModalConfirmacion (techdebt #904)

Confirmación de una acción (borrar, dar de baja, desactivar, guardar a pesar de
un conflicto) en un `Modal` pequeño (`components/ui/ModalConfirmacion.tsx`):
título, pregunta, «Cancelar» y el botón que confirma, con el verbo de la acción
(«Borrar», «Dar de baja»…) y `tono="peligro"` por defecto (`club` si no destruye
nada). Nunca `confirm()` ni `alert()` del navegador: tienen el aspecto del
sistema operativo y no el de la app.

* **`useConfirmacion()`** es el sustituto directo: `if (!(await confirmar({ mensaje, accion: 'Borrar' }))) return`. Devuelve también `modal`, que quien lo usa pinta (fuera del `<form>` y del `Modal` que lo abre, como hermano). Cancelar, Escape o la `X` resuelven `false`.
* **`<ModalConfirmacion onConfirmar={…}>`** es para una acción con su propio flujo: mientras espera, el botón queda deshabilitado («Borrando…») y si devuelve `{ error }` el modal sigue abierto con el motivo (`ModalQuitarLiga` es un uso suyo).
* La única excepción es el aviso de cambios sin guardar al navegar (`lib/useAvisoCambiosSinGuardar.ts`): es síncrono por naturaleza (`beforeunload`/router) y conserva `window.confirm`.

## Clasificación compacta y expandida (feature #742)

Una sola tabla, `TablaClasificacionCompacta`
(`components/deportista/ClasificacionCard.tsx`), sin `DataTable`:

* **Compacta** (por defecto): Pos · Equipo · Pts · PJ · PG · PP. Tarjetas
  Clasificación de los dashboards de Deportista y Entrenador y columna
  derecha de Partidos (no hay sitio para más).
* **Expandida** (`expandida`): Pos · Equipo · Pts · PJ · PG · G3 · G2 · PP ·
  P1 · P0 · SF · SC · PF · PC (rótulos coherentes con la compacta, no los de
  la federación). Pestaña Clasificación (Admin y web pública), modal «Ver
  completa», detalle de competición de Temporadas y Familia.
  * Números `w-10` a la derecha (PF/PC `w-12`, llegan a 4 cifras); ancho
    mínimo de la tabla 42rem (45rem desde `md`), así Equipo tiene al menos
    9rem (12rem).
  * Si no cabe, scroll horizontal solo en los números: Pos y Equipo son
    `sticky` con fondo `bg-surface` (y el tinte `club/10` del equipo propio
    como degradado encima, porque `bg-club/10` es translúcido). Sin borde
    separador.
  * Debajo, enlace «Leyenda» (`Info` 14 px, `text-xs` `text-club`), que abre
    un `Modal` «Leyenda» con `conCerrar`: abreviatura en negrita `text-ink`
    y significado en `text-text-secondary`. Las cabeceras llevan además el
    significado como `title`.
  * Sin desglose (Manual/CSV, filas anteriores a la #742): «—».
* Nombre del equipo recortado (feature #797, compacta y expandida):
  `TextoRecortado` (ver §10) — al pasar el ratón o al tocarlo se ve entero
  en un popover. Solo si de verdad está recortado.
* El modal «Ver completa» (`DetalleClasificacionModal`) lleva `conCerrar`
  (`X` en la esquina, como los detalles de partido), con `pr-8` en el
  selector de equipo y el de competición.

---

# 7. Componentes Entrenador

## PageHeader

Referencia:

`mockups/users/components/F041_PageHeader_Desktop.png`

Estructura:

* Icono grande
* Título Oswald
* Subtítulo verde
* Fecha verde
* Línea divisoria (prop `sinSeparador` para omitirla solo donde el mockup
  de la pantalla no la tiene — hoy, el dashboard del Entrenador, issue #563)

Props de título: `tamanoTitulo` `h1` 42px / `h2` 32px (defecto) / `h3`
24px; `tipografiaTitulo` `display` (defecto, Oswald mayúsculas) / `texto`
(Inter negrita sin mayúsculas — solo el dashboard del Entrenador, issue #563,
por decisión explícita del usuario; no usar en pantallas nuevas sin mockup
que lo pida).

---

## TrainingCard

Referencia:

`mockups/users/components/F042_TrainingCard_Desktop.png`

Elementos:

* Barra lateral por competición
* Horas
* Separador vertical
* Equipo
* Lugar
* Entrenador
* Estado
* Papelera
* Flecha

---

## BloqueHoyEntrenador

Referencia:

`mockups/components/staffHoy.png` y
`mockups/Staff/VentanaEntrenador_Desktop.png` (issue #526).

Bloque "Entrenamientos y partidos de hoy" del nuevo dashboard de
Entrenador (`components/entrenador/BloqueHoyEntrenador.tsx`) — mismo
patrón que `BloqueHoyEnElClub` en el Resumen de Administración (épica
#377): cabecera propia con icono + título + `StatusBadge` de conteo, y
lista de filas dentro. Montado en `app/entrenador/page.tsx` desde la
issue #525 — el título grande "Hoy" y la fecha (`PageHeader`) son de esa
pantalla, no de este componente (ver §"Entrenador (épica #506)"). Prop
opcional `pie`: enlaces centrados bajo la lista ("Ver todo lo de hoy
(incluidos los finalizados)", "Ver solo pendientes", "Ver también tus
entrenamientos como segundo entrenador (N)"/"Ocultar…"), que conservan las
opciones de la pantalla Hoy anterior al rediseño.

Cada fila usa `TrainingCard` con `disposicion="agenda"` (mismo componente
que Cuadrante/Inicio del Entrenador, otra composición interna, no una
variante nueva):

* Icono `VolleyballIcon` (el balón oficial del club, no un icono genérico).
* Horas de inicio/fin.
* Franja lateral de color por tipo de liga (`coloresTipoLiga`, igual que
  siempre — nunca la categoría).
* Equipo + "Entrenamiento"/"Partido" en texto plano junto al nombre (no una
  pastilla de color — así lo muestra el mockup).
* Instalación y pista.
* Entrenador (`Entrenador: Nombre`) y, si aplica, la pastilla de
  reasignación ("Lleva:"/"Reasignado a"/"Sustituyes a"/"Entrenador
  temporal") — mismo dato y lógica que ya existe hoy en
  `app/entrenador/page.tsx`, sin cambios de comportamiento.
* `StatusBadge` con el estado (pendiente/en curso/finalizado/cancelado).
* Icono `Trash2` de cancelar, junto al botón.
* Botón "Abrir sesión" + flecha — visual únicamente, la fila entera es el
  enlace (igual que en `disposicion="lista"`).

Feature #599 — partido visitante (`es_local = false`) no cancelado: el
botón dice "Ver" (prop `textoAccion` de `TrainingCard`, misma flecha y
composición) y la fila, en vez de enlazar a `/entrenador/partido/[id]`
(balones, que fuera de casa no aplican), es un `button` que abre el detalle
de partido de Deportista tal cual, mismo criterio de estado que "Hoy en el
club" (issue #615): `DetallePartidoJugadoModal` si está finalizado (como
"Últimos resultados") y `DetalleProximoPartidoModal` con `sinAsistencia` y
la convocatoria (`ConvocatoriaPartidoEntrenador`, solo si entrena a su
equipo) en otro caso (como "Próximos partidos"). Finalizado, la línea del
lugar se sustituye por el marcador (`MarcadorPartido`, prop
`sustitutoLugar` de `TrainingCard`), igual que en "Hoy en el club". Sin
finalizar, bajo la convocatoria, el detalle lleva las mismas acciones que
`/entrenador/partido/[id]` — Reasignar (con "Deshacer reasignación"),
Aplazamiento e Incidencia — con el mismo `ActionRow` y diálogos
(`AccionesPartidoEntrenador`, extraído de `PantallaPartido`); finalizado,
no lleva acciones. Los partidos como local no cambian.

El mockup tiene una pastilla de color bajo la ubicación con el texto de un
equipo distinto al de la fila (p. ej. fila "Infantil A" con pastilla
"Cadete Negro") — confirmado como un error del propio mockup: ese hueco es
el entrenador, no una categoría nueva sin dato real que la respalde.

---

## MensajeEntrenadorEditable

Referencia:

`mockups/components/mensajeCreacionEntrenador.png` (tarjeta) y la
pantalla móvil "Mensaje del entrenador" de
`mockups/Staff/VentanaEntrenador_Mobile.png` (editor) — issue #527.

Tarjeta "Mensaje del entrenador" del nuevo dashboard de Entrenador
(`components/entrenador/MensajeEntrenadorEditable.tsx`). Entrega aislada,
igual que `BloqueHoyEntrenador`: se monta en el dashboard desde la issue #525.

Tarjeta (solo lectura, mismo orden que el mockup):

* Icono `Megaphone` (mismo que `MensajeEntrenadorCard` del deportista) +
  "Mensaje del entrenador".
* `PrimaryButton` "Editar mensaje" (icono `SquarePen`) — "Nuevo mensaje"
  si no hay ninguno en vigor — y `StatusBadge` "Activo" (tono `exito`),
  solo con comunicado en vigor.
* Fila "Equipos destinatarios" + `<select>` ("Todos los equipos" + uno por
  equipo, solo con más de un equipo). Con "Todos los equipos" muestra el
  comunicado vigente más reciente; con un equipo, el de ese equipo (pueden
  ser distintos).
* Caja `bg-club/5` con título (negrita), contenido y pie: `CalendarDays` +
  fecha de publicación, "· Hasta <fecha>" si tiene vigencia, "· <destinatarios>"
  ("Todos los equipos" o los nombres) y a la derecha el contador `n/300`.
* Sin comunicado: `EmptyState compacta` "Sin mensaje activo". Sin equipos:
  `EmptyState compacta` "Sin equipo asignado" y ninguna acción.

El editor no va inline: el mockup no tiene sitio para el título (que se
mantiene) ni para la vigencia opcional, así que "Editar mensaje" abre un
`Modal` (`ancho="md"`) con la composición de la pantalla móvil del mockup:
casillas de destinatarios ("Todos los equipos" + una por equipo), Título,
Contenido (máx. 300, contador `n/300`), "Válido hasta (opcional)" y, al
pie, `SecondaryButton` "Cancelar" + `PrimaryButton` "Guardar mensaje"
(icono `Send`). Se precarga con el comunicado visible y sus destinatarios.

---

## BloqueOperacionesAvisos

Referencia:

`mockups/components/operacionesAvisos.png` y
`mockups/Staff/VentanaEntrenador_Desktop.png` (issue #528).

Bloque "Operaciones / Avisos" del nuevo dashboard de Entrenador
(`components/entrenador/BloqueOperacionesAvisos.tsx`). Entrega aislada,
igual que `BloqueHoyEntrenador`: se monta en el dashboard desde la issue #525. Solo accesos
rápidos, sin conteos ni listado propio.

* Cabecera: icono `MessageSquareMore` (`text-club`) + "Operaciones /
  Avisos" (Inter, sin mayúsculas, mismo criterio que
  `MensajeEntrenadorEditable`) y, a la derecha, "Ver todas" + `ArrowRight`,
  que enlaza a la pantalla de Operaciones (`hrefOperaciones`).
* Cuatro tarjetas (4 columnas desde `sm`, 2×2 en móvil): icono centrado,
  título y subtítulo corto (máx. 2 líneas). Cada una enlaza a
  `hrefOperaciones?tipo=<tipo>`, que abre esa pestaña en
  `OperacionesExplorer`.

El mockup rotula las tarjetas Incidencia/Solicitud/Sugerencia/Historial,
pero "Sugerencia" e "Historial" no son tipos de `operaciones`. Por decisión
explícita del usuario no se crea ningún tipo nuevo: las 4 tarjetas son los
tipos reales, en el mismo orden, icono y tono que `BloqueOperacionesPendientes`
(Resumen de Admin): Incidencia `TriangleAlert`/rojo, Alerta `Bell`/ámbar,
Solicitud `Send`/gris, Tarea `ListChecks`/azul. Fondo tintado (`/5`–`/10`)
con borde del mismo tono, como en el mockup.

La visibilidad de `/admin/operaciones` para el entrenador (hoy solo admin)
queda fuera de esta issue, pendiente de un rediseño posterior.

---

## MisEquiposEntrenador

Referencia:

`mockups/components/misEquiposEntrenador.png`,
`mockups/components/detalleMiEquipo.png` (detalle) y
`mockups/Staff/VentanaEntrenador_Desktop.png` (issue #529).

Bloque "Mis equipos" del nuevo dashboard de Entrenador
(`components/entrenador/MisEquiposEntrenador.tsx`). Entrega aislada, igual
que `BloqueHoyEntrenador`: se monta en el dashboard desde la issue #525, que guarda el filtro de
equipo compartido con Asistencia (#530) y Clasificación (#531). El
componente solo lo muestra y lo cambia (`equipoSeleccionadoId`, `null` =
"Todos los equipos", y `onSeleccionar`).

* Cabecera: icono `Users` (`text-club`) + "Mis equipos" (Inter, mismo
  criterio que `BloqueOperacionesAvisos`) y, a la derecha, "Ver todos" +
  `ArrowRight` con varios equipos, o "Ver equipo" + `ArrowRight` con uno
  solo.
* Tarjetas (3 columnas desde `sm`, 2 en móvil; como mucho 3): escudo del
  club (`EscudoMiEquipo`, respaldo `Shield`) arriba a la izquierda,
  `ChevronRight` arriba a la derecha, nombre en negrita, "Categoría · Grupo"
  (el grupo se omite sin competición enlazada) y `Users` + "N jugadoras".
  El mockup usa un reloj en la 3ª tarjeta: se trata como errata y todas
  llevan `Users`.
* Seleccionada: `border-club bg-club/5` (`aria-pressed`). Si el equipo
  seleccionado quedaría fuera de las 3 visibles, ocupa la última posición.
* Sin equipos: `EmptyState compacta` "Sin equipos asignados", sin enlace
  de cabecera.

Interacción (decisión explícita del usuario): pulsar la tarjeta la
selecciona como filtro y pulsar la ya seleccionada vuelve a "Todos los
equipos" (sin chip ni selector propio de "Todos": el mockup no lo tiene).
El `ChevronRight` abre el detalle del equipo, que reutiliza tal cual
`DetalleMiEquipoModal` de la vista Deportista (jugadoras con dorsal y
posición, cuerpo técnico, información), cargado bajo demanda con
`onCargarDetalle` (Server Action `cargarDetalleEquipoEntrenador`). "Ver
todos" abre un `Modal` "Mis equipos" (`ancho="md"`) con todos los equipos
en filas horizontales (composición de la pantalla "Mis equipos" del mockup
móvil) y el mismo reparto de gestos; "Ver equipo" abre directamente el
detalle del único equipo.

Capitanía y orden (feature #640): en la pestaña Jugadores de
`DetalleMiEquipoModal` (también desde la vista Deportista), el nombre lleva
`DistintivoCapitania` a la derecha si tiene cargo, y encima de la lista hay
una fila fija (`sticky`) con los criterios Dorsal · Nombre · Alta, con el
mismo aspecto y ciclo que las cabeceras ordenables de `DataTable`
(xs/semibold/mayúsculas `text-text-secondary`, `ChevronUp`/`ChevronDown`/
`ChevronsUpDown`). Por defecto, dorsal; nunca un desplegable "Ordenar por".

Contacto (feature #605): abierto desde aquí, cada fila de la pestaña
Jugadores de `DetalleMiEquipoModal` añade, bajo la posición, una línea
`text-xs text-text-secondary` con "N años" y cada teléfono de tutor como
enlace `tel:` con `Phone` 14px (mismo patrón que `DataCard`/
`PersonHeader`), o "Sin teléfono de tutor". Solo se pinta si llega
`jugador.contacto`; la vista Deportista no cambia.

---

## AsistenciaEquipoEntrenador

Referencia:

`mockups/components/asistencia.png` (tarjeta),
`mockups/components/detalleAsistencia.png` (detalle) y
`mockups/Staff/VentanaEntrenador_Desktop.png` (issue #530).

Bloque "Asistencia del equipo" del nuevo dashboard de Entrenador
(`components/entrenador/AsistenciaEquipoEntrenador.tsx`). Entrega aislada,
igual que `MisEquiposEntrenador`: se monta en el dashboard desde la issue #525.

* Cabecera: icono `Users` (`text-club`) + "Asistencia del equipo" (Inter,
  mismo criterio que `MisEquiposEntrenador`) y, a la derecha, el selector
  "Todos los equipos" + uno por equipo (solo con más de un equipo, como en
  `MensajeEntrenadorEditable`).
* Tres recuadros tintados (3 columnas también en móvil): Confirmadas
  (`success`), No asisten (`danger`), Pendientes (`competicion`) — cifra
  en Oswald y rótulo. No es `KpiCard`: su anatomía (icono en círculo +
  título + cifra grande) no es la del mockup. En "Pendientes" el amarillo
  solo va en el icono y el tinte; la cifra y el rótulo van en `text-ink`
  (el amarillo no tiene contraste como texto — mismo criterio que el tono
  `advertencia` de `StatusBadge`). El "4" dentro de un círculo rojo de la
  tarjeta del mockup se trata como errata: la tarjeta lleva solo cifras y
  el detalle, icono sobre cada cifra (`CircleCheck`/`CircleX`/`Clock`).
* Una fila por sesión de hoy (no canceladas): punto de color por tipo de
  liga del equipo (`coloresTipoLiga().solido`, decisión explícita del
  usuario — mismo dato que la franja de `BloqueHoyEntrenador`), hora,
  "Equipo · Entrenamiento/Partido", `confirmadas/roster` y `ChevronRight`.
* Sin sesiones: `EmptyState compacta` "Sin sesiones hoy". Sin equipos:
  `EmptyState compacta` "Sin equipos asignados".

El selector es el mismo filtro compartido del dashboard que
`MisEquiposEntrenador` (decisión explícita del usuario): cambiarlo aquí
selecciona la tarjeta allí, y viceversa. Con "Todos los equipos" los
recuadros muestran el agregado.

Pulsar una sesión abre un `Modal` "Asistencia del equipo" (`ancho="md"`)
con la composición del mockup de detalle: el mismo selector, los recuadros
con icono y la sección plegable "Sesiones de hoy" (`ChevronUp`/
`ChevronDown`), con cada sesión en acordeón (la pulsada llega desplegada).
Cada jugadora: icono de estado, nombre y "Confirmada"/"No asiste"/
"Pendiente" en su tono, con "Motivo: …" debajo si no asiste y lo indicó.
La lista se carga bajo demanda la primera vez que se despliega cada sesión
(`onCargarAsistenciaEvento`, Server Action
`cargarAsistenciaEventoEntrenador`) y se descarta al cerrar el detalle.

---

## ClasificacionEntrenador

Referencia:

`mockups/components/clasificacionEntrenador.png` (tarjeta) y
`mockups/components/detalleClasificacion.png` (detalle) (issue #531).

Bloque "Clasificación" del nuevo dashboard de Entrenador
(`components/entrenador/ClasificacionEntrenador.tsx`). Entrega aislada,
igual que `AsistenciaEquipoEntrenador`: se monta en el dashboard desde la issue #525.

* Cabecera: icono `Trophy` (`text-club`) + "Clasificación" (Inter, mismo
  criterio que `AsistenciaEquipoEntrenador`) y, a la derecha,
  `SelectorEquipoEntrenador` (solo con más de un equipo).
* Tabla dentro de un recuadro con borde de 1px: la misma
  `TablaClasificacionCompacta` de la vista Deportista (Pos, escudo +
  equipo, Pts, PJ, PG, PP; equipo propio en `bg-club/10` y `text-club`
  en negrita). PG/PP no están en el mockup: la issue pide que sea idéntica
  a la de Deportista. Top 5 como en el mockup; si el equipo propio queda
  fuera, se añade detrás.
* Enlace "Ver clasificación completa" + `ArrowRight` (`text-club`), como en
  el mockup.
* Equipo sin clasificación sincronizada: `EmptyState compacta`
  "Clasificación no disponible" (mismo texto que en Deportista), sin
  enlace. Sin equipos: `EmptyState compacta` "Sin equipos asignados".

El selector es el filtro compartido del dashboard (igual que en
Asistencia). Una clasificación es siempre de un equipo, así que con "Todos
los equipos" se muestra la del primer equipo por orden alfabético, con el
selector en "Todos los equipos", como en el mockup (decisión explícita del
usuario).

El detalle reutiliza `DetalleClasificacionModal` de Deportista (pestañas
Clasificación/Resultados, desplegable de competición si el equipo tiene
varias) con el mismo selector de equipo encima (`selectorEquipo`). Si
desde ahí se elige un equipo sin clasificación, el modal sigue abierto y
muestra su propio "Clasificación no disponible".

---

## ProximosPartidosEntrenador

Referencia:

`mockups/components/proximosPartidosEntrenador.png` (issue #532).

Bloque "Próximos partidos" del nuevo dashboard de Entrenador
(`components/entrenador/ProximosPartidosEntrenador.tsx`). Entrega aislada,
igual que `ClasificacionEntrenador`: se monta en el dashboard desde la issue #525.

No es un componente nuevo: reutiliza tal cual `CalendarioPartidosCard` de
la vista Deportista (la issue lo pide "muy similar a proximosPartidos en la
vista Deportista"), así que la fila (fecha rellena `bg-club/10`, "Equipo
vs Rival", hora + instalación, badge de tipo) es la misma de
`misProximosPartidos.png`. Lo que fija el envoltorio:

* Cabecera: icono `CalendarDays` (regla de cabeceras con fechas) +
  "Próximos partidos"; enlace "Ver todas" + `ChevronRight` (mismo icono
  que "Ver todos" en Deportista).
* 2 filas, como en el mockup; "Ver todas" abre
  `DetalleCalendarioPartidosModal` con la temporada completa.
* Partidos de todos los equipos del entrenador (principal o secundario),
  en orden cronológico. Sin selector de equipo: no consume el filtro
  compartido de Mis equipos/Asistencia/Clasificación.
* Sin próximos partidos, cae a los resultados ya jugados, igual que en
  Deportista (decisión explícita del usuario). Sin ninguno, el mismo
  `EmptyState compacta` "Sin partidos".
* El detalle de un partido futuro (desde la fila o desde "Ver todas") es
  `DetalleProximoPartidoModal` sin el bloque "¿Asistirás?" (prop
  `sinAsistencia`, decisión explícita del usuario): la asistencia es del
  deportista, no del entrenador.
* Feature #546 (sin mockup): en ese hueco, `ConvocatoriaPartidoEntrenador`
  (prop `pie` de `DetalleProximoPartidoModal`, que llega por
  `pieDetalleProximo` de `CalendarioPartidosCard`/
  `DetalleCalendarioPartidosModal`) con la misma composición que
  "¿Asistirás?": `hr`, título "Convocatoria" en negrita, una línea de estado
  ("Sin convocatoria: todo el equipo puede confirmar asistencia." / "N de M
  deportistas en convocatoria.") y `SecondaryButton` con `Users`
  "Generar convocatoria"/"Editar convocatoria". Al pulsarlo, lista con
  borde `border-line` y una fila por deportista: casilla nativa, nombre y
  `StatusBadge` de su respuesta (mismo texto/tono que la tarjeta "Próximo
  partido"); debajo, el contador y `SecondaryButton` "Cancelar" +
  `PrimaryButton` "Guardar" en dos columnas. Sin anular.

---

## UltimosResultadosEntrenador

Sin mockup propio (issue #547): reproduce tal cual el bloque "Últimos
resultados" de la vista Deportista, que es lo que pide la issue.

Bloque "Últimos resultados" del nuevo dashboard de Entrenador
(`components/entrenador/UltimosResultadosEntrenador.tsx`). Entrega aislada,
igual que `ProximosPartidosEntrenador`: se monta en el dashboard desde la issue #525.

No es un componente nuevo: reutiliza `CalendarioPartidosCard` con
`soloResultados`, igual que Deportista. Lo que fija el envoltorio:

* Cabecera: icono `History` + "Últimos resultados"; enlace "Ver todos" +
  `ChevronRight`.
* Solo partidos ya jugados (`finalizado`) de todos los equipos del
  entrenador (principal o secundario), del más reciente al más antiguo.
  Sin selector de equipo: no consume el filtro compartido de Mis
  equipos/Asistencia/Clasificación.
* Fila de Deportista: fecha, "Jornada N · Equipo vs Rival", marcador en
  sets, desglose por set y badge de tipo de competición. La instalación
  no va en la fila (tampoco en Deportista): aparece en el detalle
  (`DetallePartidoJugadoModal`), decisión explícita del usuario.
* Reserva altura para 3 filas (`filasMinimas`), igual que Deportista.
* "Ver todos" abre `DetalleCalendarioPartidosModal` solo con resultados.
  Sin ninguno, `EmptyState compacta` "Sin resultados".

---

## MiSemanaEntrenador

Mockup: `docs/mockups/components/miSemanaEntrenador.png` (issue #533).

Bloque "Mi semana" del nuevo dashboard de Entrenador
(`components/entrenador/MiSemanaEntrenador.tsx`), a todo el ancho de la
parte inferior; sustituye a "Accesos rápidos". Entrega aislada, igual que
el resto de bloques de la épica #506: se monta en el dashboard desde la issue #525. No reutiliza
`MiSemanaCard` de Deportista: su anatomía (franja de estado por tipo, sin
contador) es otra.

* Cabecera: icono `CalendarDays` + "Mi semana"; enlace "Ver calendario
  completo" + `ArrowRight` → `/entrenador/cuadrante?inicio=<lunes>` (la
  semana que se está viendo).
* `ChevronLeft` · 7 tarjetas (lunes-domingo) · `ChevronRight`. Las flechas
  cambian de semana (decisión explícita del usuario) cargándola con
  `onCargarSemana` (Server Action `cargarMiSemanaEntrenador`), sin recargar
  el dashboard; si falla, se queda la semana actual y se avisa en
  `text-danger`. Por debajo del ancho de las 7 tarjetas, la fila se
  desplaza dentro del bloque (nunca la página).
* Tarjeta de día: día corto ("Lun") en `text-text-secondary` +
  `ChevronRight` arriba a la derecha; fecha "22 SEP"; punto + "N eventos".
  Toda la tarjeta es pulsable y abre el detalle del día.
* Hoy: `border-2 border-club`, textos en `text-club` y sin `ChevronRight`,
  como en el mockup.
* "N eventos" = entrenamientos y partidos activos de todos los equipos del
  entrenador; los cancelados no cuentan (decisión explícita del usuario).
  Un día sin actividad muestra "0 eventos".
* Color del punto = tipo de evento (decisión explícita del usuario, el
  mockup no lo explica): `bg-competicion` si hay algún partido,
  `bg-club` si solo hay entrenamientos, `bg-line` sin actividad.
* Detalle del día: `Modal` (`ancho="md"`) con título "Lunes 22 SEP", el
  recuento y una fila por evento (punto de tipo, hora, equipo, "Entrenamiento"
  o "Partido vs Rival"), los cancelados con `opacity-60` + `StatusBadge`
  "Cancelado". Sin eventos, `EmptyState compacta` "Descanso" (mismo texto
  que la pantalla móvil "Mi semana" del mockup de la épica). Desde el
  bugfix #618 este modal es `components/ui/DetalleDiaSemanaModal.tsx`,
  reutilizado tal cual por `BloqueResumenSemanal` (Resumen de Admin).

---

## SessionCounter

Contador de balones.

Botones circulares +/−.

Valor centrado.

---

## DistintivoCapitania

Feature #640, sin mockup. Círculo de 20px junto al nombre de un deportista:
"C" en `bg-club text-white` (capitán/a) o "SC" con borde `border-club` y
texto `text-club` (subcapitán/a) — el verde identifica. Inter 10px negrita.
`title` y nombre accesible con la etiqueta completa según el género del
equipo (Capitana/Capitán/Capitán/a). Solo en altas activas.

Ficha del equipo de Administración (`DeportistasEquipo`, feature #640): la
plantilla es un `DataTable` (columnas Dorsal, Deportista — nombre +
distintivo + posiciones —, Alta con `StatusBadge`, y acciones Editar / Dar
de baja), ordenable pulsando cualquiera de las tres cabeceras
(`ordenExterno`: las bajas siempre al final), sin paginación ni
`renderMobile` (en móvil, scroll horizontal, para conservar las cabeceras
ordenables). El modal "Editar" añade un selector Capitanía (Ninguna /
Capitán / Subcapitán) con `FormField`; si el cargo lo tiene otra persona, el
`helper` dice a quién sustituye.

---

## StatusBadge

Estados oficiales:

* En curso
* Pendiente
* Finalizado
* Cancelado

---

## Botones

* PrimaryButton
* SecondaryButton
* DangerButton — implementado como `PrimaryButton tono="peligro"`
  (`bg-danger`, issue #567), no como componente aparte: confirmar una
  acción destructiva (p. ej. eliminar) dentro de un `Modal`.

---

## FormField

Campo reutilizable para todos los formularios.

### Campos de formulario (techdebt #910)

El control (`input`, `select`, `textarea`) es siempre `CampoTexto`, `CampoSelect` o `CampoAreaTexto` de `components/ui/Campo.tsx`: 44 px de alto, ancho completo, borde de 1 px `border-line`, radio de 8 px, fondo `bg-surface`, texto Inter 14 px `text-ink`, foco con `border-club` más el contorno común `foco-campo` (techdebt #905: utilidad de `app/globals.css`, contorno de 2 px `club` separado 2 px del borde, visible también en un campo que ya tiene borde; nunca `focus:outline-none` suelto, lo comprueba `tests/lib/focoVisibleEnCampos.test.ts`) y, deshabilitado, fondo `bg-marfil` con texto `text-text-secondary`. La prop `invalido` (booleano o el texto del error) pone el borde en `danger` y `aria-invalid`; `className` solo añade (p. ej. `pl-10` bajo un icono, `min-w-0`). Para un control que no es un campo nativo, `claseCampo()` da la misma clase. La clase no se escribe a mano en ningún sitio (lo comprueba `tests/lib/utilidadesComunesSinCopias.test.ts`). Las pantallas sin sesión (login, recuperar, restablecer, aceptar invitación y cambiar contraseña inicial) también los usan, para que el campo blanco se distinga del fondo marfil; el botón «Google» del login lleva igualmente `bg-surface` (feature #1003). Quedan fuera, por ser otro control, los campos de ancho propio o de otra anatomía: el hexadecimal de `SelectorColor`, los marcadores numéricos de `BloqueResultadoManual`, `FormularioTemporada`, `MensajeEntrenadorEditable` y el modo compacto de `SelectorPabellonCancha`.

---

# 8. Componentes Administración

## AdminHeader

Header verde institucional.

## AdminPageHeader

Título + subtítulo + acciones.

## Sidebar

Siempre claro.

Nunca verde.

Desktop/tablet únicamente — ver "AdminSidebar" en §6 (plegado) y "Más" a
continuación para el equivalente en móvil.

## Más (móvil, issue #321)

Mockup: `F056_Admin_Mobile_More.png`.

Pantalla del cuarto acceso de `BottomNav` en Administración. Reúne el
resto de enlaces del sidebar que no caben en las 4 columnas del
`BottomNav` (Inicio/Personas/Temporadas ya están ahí, issue #362).

Fila: icono en círculo verde suave + título + descripción + `ChevronRight`.
Solo módulos reales de la app — el mockup incluye además Configuración,
Documentación, Comunicaciones, Material, Instalaciones y Ayuda, sin tabla
ni funcionalidad detrás (delimitado en el análisis #320): esos quedan
fuera hasta que exista el módulo real que representen. "Mi cuenta"
(`User`, feature #723) va antes de "Privacidad", en Admin y en Entrenador.
"Cerrar sesión" cierra la lista, misma fila sin `ChevronRight` (ejecuta la
acción, no entra en una pantalla); Entrenador no la tiene (está en el menú
del avatar).

## Interruptor (feature #812)

`components/ui/Interruptor.tsx`: `button role="switch"` con `aria-checked`,
pista de 36 × 20 px redondeada (`bg-club` encendido, `bg-line` apagado,
borde del mismo color) con un círculo `bg-surface`, y el texto al lado en
Inter 14 px `text-ink`. Actúa al momento (no es un campo de formulario que
se guarde después). `nombreAccesible` cuando hay uno por fila.

## Menú `⋮` (features #749 y #812)

`components/ui/MenuAcciones.tsx` (techdebt #908): botón cuadrado con borde
`border-line`, fondo `bg-surface` e icono `MoreVertical` (44 px en una
cabecera; `compacto`, 32 px, dentro de una fila) y, al pulsarlo, un menú
flotante a su derecha (`rounded-lg`, borde, `shadow-lg`: es, con el `Modal`,
una de las pocas superficies con sombra). Se cierra al pulsar fuera o
`Escape`. Cada opción es una `OpcionMenu`: icono `text-text-secondary` +
texto `text-ink`; `peligro` la pinta en `danger` (Eliminar). Lo usan
`MenuTemporada` y `MenuPatrocinador`: una pantalla nueva con un menú de
acciones lo reutiliza, no lo reescribe.

# 9. Responsive

## Breakpoints

| Dispositivo |  Anchura |
| ----------- | -------: |
| Desktop     |    ≥1280 |
| Tablet      | 768–1279 |
| Mobile      |     ≤767 |

## Reglas

### Desktop

* Sidebar plegable (issue #321), expandido por defecto
* Tablas

### Tablet

* Sidebar visible (plegable igual que desktop)
* Contenido compacto

### Mobile

* Sin sidebar (Admin incluido, desde la issue #321 — antes no tenía
  ninguna navegación pensada para móvil)
* BottomNavigation (con pantalla "Más" en Admin, ver §8)
* Tablas → DataCards

Nunca permitir scroll horizontal.

---

# 10. Componentes reutilizables (F055)

Todos los componentes de esta sección son **canónicos** y deben reutilizarse en toda la aplicación.

---

## PersonHeader

**Mockup**

`mockups/users/components/F055_PersonHeader.png`

Cabecera de fichas personales.

Contiene:

* Avatar (solo iniciales — la foto de persona se retiró en la techdebt
  #574, épica #572 Compliance RGPD, aunque el mockup muestre una foto y un
  botón de cámara)
* Nombre
* Rol
* Estado
* Información de contacto

---

## SegmentTabs

**Mockup**

`mockups/users/components/F055_SegmentTabs.png`

Pestañas segmentadas.

Usos:

* Pestañas de Personas (Entrenadores / Árbitros / Deportistas / Familias) y
  de la ficha de deportista, filtro por tipo de Operaciones y «Nueva persona /
  Persona existente» de las altas de tutor (`variante="bloque"`, como el
  resto de la app). El selector «Rol» del alta de entrenador sigue en
  `pildora`: sus hasta 6 opciones no caben en bloque dentro de un modal
* Pestañas de Ajustes (feature #670; `variante="bloque"` desde la #672)
* Selector de área de una persona con varios roles (`SelectorArea`, feature
  #613): Entrenador / Mi actividad / Familia, con `href`, encima del
  contenido; en móvil solo en la pantalla de inicio del área

Opción con `href` (feature #670): la píldora es un enlace (`Link`,
`aria-current="page"` en la activa) en vez de un botón de estado local —
para pestañas que son rutas propias (enlaces directos, "atrás"). Misma
apariencia; la activa la calcula quien llama a partir de la URL.

`variante="bloque"` (feature #672, mockups de `docs/mockups/adjustments/`):
pestañas seguidas, sin huecos ni relleno, sobre un mismo fondo `bg-club/5`
sin borde; la activa, bloque `bg-club` con radio de 8 px; las inactivas,
icono `text-club` y texto `text-ink`. Celdas de igual ancho; en móvil, 2
por fila dentro del mismo fondo.

---

## FilterBar

**Mockup**

`mockups/users/components/F055_FilterBar.png`

Incluye:

* Buscador
* Filtros
* Ordenación
* Contador de resultados

Prop `inicio` (feature #636): controles que van en la misma barra, a la
izquierda de los filtros; los filtros y el contador se agrupan entonces a
la derecha. Primer uso: Partidos (intervalo + `‹ Hoy ›`), para no gastar
una fila aparte. Sin ella, la barra queda como siempre. Los controles de
`inicio` se alinean por abajo con los filtros. Desde la feature #704,
`CampoFilterBar` (rótulo + control, con `accion` opcional a la derecha del
rótulo) y `CLASE_SELECT_FILTRO` se exportan para que esos controles tengan
la misma anatomía que los filtros. Desde la feature #741, también
`CLASE_SELECT_FILTRO_BLOQUE` (la misma, a todo el ancho de su columna, sin
ancho mínimo) para el panel de filtros de Partidos en móvil.

---

## DataTable

**Mockup**

`mockups/users/components/F055_DataTable.png`

Tabla estándar para escritorio.

Características:

* Cabecera fija
* Ordenación
* Acciones
* Paginación
* Selección múltiple opcional (issue #567, prop `seleccion`): casilla
  `accent-club` al principio de cada fila y en la cabecera (marca todas las
  filas, también las de otras páginas; indeterminada con selección
  parcial). En móvil, casilla a la izquierda de cada tarjeta y
  "Seleccionar todas" encima de la lista. Quien la monta guarda los ids y
  muestra su propia barra de acciones (primer uso: Operaciones — caja
  `border-line` con "N seleccionadas" y botones `SecondaryButton`; la acción
  destructiva lleva `Trash2` y texto `text-danger`, y se confirma en un
  `Modal` con `PrimaryButton tono="peligro"`).
* Cabecera (feature #753, prop `cabecera`): `mayusculas` por defecto
  (12 px seminegrita en mayúsculas, `text-text-secondary`) o `texto`
  (rótulos tal cual, 14 px, `text-ink`) para tablas pequeñas dentro de una
  tarjeta, como «Equipos destacados» de Temporadas en el mockup.
* Ordenación controlada opcional (feature #632, prop `ordenExterno`): quien
  monta la tabla guarda el orden y entrega las filas ya ordenadas; las
  cabeceras `ordenable` pintan el indicador y avisan al pulsarse. Primer
  uso: Partidos, que lleva el orden en la URL junto a los filtros.

---

## DataCard

**Mockup**

`mockups/users/components/F055_DataCard.png`

Conversión móvil de cualquier fila de tabla.

Elementos:

* Avatar (solo iniciales, techdebt #574)
* Información principal
* Estado
* Flecha

---

## InfoBlock

**Mockup**

`mockups/users/components/F055_InfoBlock.png`

### Propósito

Bloque reutilizable para mostrar información estructurada dentro de las fichas de Entrenadores, Deportistas y Familias.

### Estructura

1. Cabecera con icono Lucide.
2. Título Oswald.
3. Línea separadora verde clara.
4. Contenido parametrizable.

### Variantes

| Dispositivo | Distribución |
| ----------- | ------------ |
| Desktop     | 2 columnas   |
| Tablet      | 2 columnas   |
| Mobile      | 1 columna    |

### Usos

* Datos personales
* Equipos asignados
* Entrenamientos recientes
* Incidencias recientes
* Información familiar

### No hacer

* No añadir sombras.
* No anidar tarjetas.
* No cambiar la jerarquía del título.

---

## KpiCard

**Mockup**

`mockups/components/kpis.png` (issue #379, épica #377 "Resumen").

### Propósito

Tarjeta de indicador (KPI) para paneles de tipo dashboard — su primer uso
es la fila de indicadores de la nueva pantalla Resumen de Administración
(Equipos activos, Actividad hoy, Pabellones utilizados hoy,
Operaciones abiertas).

### Estructura

* Icono en círculo (tinte de fondo según estado).
* Título (Inter).
* Valor principal, grande (Oswald, mismo criterio que el contador de
  balones de Entrenador).
* Subtítulo (opcional, Inter, `text-secondary`).
* `ChevronRight` a la derecha, solo si la tarjeta es clicable (`href` u
  `onClick`) — color `text-secondary`, no verde institucional (difiere del
  chevron de `DataCard`, pero así lo marca el mockup contractual).
* El título envuelve en varias líneas si no cabe (issue #385: el mockup
  móvil, con 2 tarjetas por fila, deja "Pabellones utilizados hoy" en dos
  líneas mientras el resto de tarjetas de esa fila crecen a la misma
  altura por el propio grid) — nunca `truncate`.

### Variante compacta

Prop `compacta` (feature #753, bloque «Equipos de la temporada» del mockup
`docs/mockups/seasons/Temporadas_Desktop.png`): sin icono, subtítulo,
`ChevronRight` ni caja propia — rótulo (`text-xs text-ink`) + cifra (Oswald
`text-3xl`, color del estado) — como celda de una franja única con
divisores que pone quien la monta (`grid divide-x divide-line rounded-lg
bg-club/5`), para 3-4 KPIs dentro de una tarjeta estrecha. Clicable, la
celda se tiñe `bg-club/10` al pasar por encima.

### Estados

| Estado        | Icono/valor       |
| ------------- | ------------------ |
| `normal`      | `bg-club/10 text-club` |
| `advertencia` | `bg-competicion/20 text-ink` |
| `error`       | `bg-danger/10 text-danger` |

### No hacer

* No usar hex fuera de los tokens de `@theme` (`app/globals.css`) aunque el
  mockup use un rojo más saturado.
* No cambiar el orden icono → título → valor → subtítulo.

---

## TextoRecortado

Texto de una línea con `truncate` (`components/ui/TextoRecortado.tsx`,
feature #797; primer uso: el nombre del equipo en la clasificación). Solo
cuando el texto no cabe (se mide en el navegador y se vuelve a medir al
cambiar el ancho) muestra el texto completo en un popover con el mismo
estilo que el de `TrainingCard` en el Cuadrante: `bg-ink`, texto blanco
Inter `text-xs`, `border-line`, `rounded-lg`, `shadow-md`, máximo 14rem,
debajo del texto.

* Se abre al pasar el ratón (solo ratón), al pulsar/tocar o con
  Enter/Espacio (es enfocable y `role="button"`); se cierra al salir el
  ratón, al volver a pulsar, al pulsar fuera, al perder el foco o al hacer
  scroll.
* Si cabe entero es un `span` normal: ni cursor de pulsable ni popover.
* El popover va a `document.body` con un portal y `position: fixed` (como
  `Modal`, bugfix #687): así no lo recortan el scroll horizontal de una
  tabla ni la tarjeta o el modal que la contienen.
* No usar un `title` nativo para esto: no funciona al tocar en móvil.

## EmptyState

**Mockup**

`mockups/users/components/F055_EmptyState.png`

### Propósito

Estado reutilizable cuando una sección no contiene datos.

### Estructura

* Icono
* Título
* Descripción
* Botón primario (opcional)
* Botón secundario (opcional)

### Variantes

* Desktop
* Tablet
* Mobile
* Compacta
* Sin marco (`sinMarco`): sin borde ni fondo propios, para ir dentro de otra caja (la celda vacía de `DataTable`, un modal, una tarjeta). Se combina con `compacta`.

### Usos

* Personas sin resultados
* Equipos vacíos
* Material vacío
* Incidencias vacías
* Comunicaciones vacías
* Una tabla, lista o modal sin filas: `estadoVacio` de `DataTable` es un `EmptyState` con `sinMarco` (o `null` si la pantalla ya pinta el suyo), nunca un `<p>No hay …</p>`.

## Pantalla de error y esqueleto de carga

### Pantalla de error

`EmptyState` con `TriangleAlert` en `text-danger`, título «No se ha podido cargar esta pantalla» y un único botón primario «Reintentar». Se pinta dentro del layout del área, así la navegación sigue disponible. Un solo componente (`PantallaError`) para todos los `error.tsx`.

### Esqueleto de carga

Cabecera y bloques `bg-line/40` (los bloques de contenido con borde `line`), sin sombras ni animación, `role="status"`. Un solo componente (`EsqueletoCarga`) para los `loading.tsx` de área.

---

# 11. Reglas de implementación

## Componentes obligatorios

Nunca recrear visualmente un componente existente.

Debe reutilizarse:

* PersonHeader
* SegmentTabs
* FilterBar
* DataTable
* DataCard
* InfoBlock
* KpiCard
* EmptyState

## No hacer

* No utilizar Tailwind gris por defecto.
* No inventar colores.
* No usar iconos rellenos.
* No modificar márgenes de los mockups.
* No cambiar la disposición de un componente.
* No crear variantes visuales nuevas.

---

# 12. Prioridad de la especificación

Orden de prioridad obligatorio:

1. **Mockup PNG contractual**
2. **DESIGN.md**
3. **Historia de Usuario**
4. **Criterios de aceptación textuales**

Si existe cualquier discrepancia entre el texto y el mockup, **el mockup prevalece**.

---

# ANEXO A · Índice de mockups contractuales

## Entrenador

* F041_PageHeader_Desktop.png
* F041_PageHeader_Mobile.png
* F042_TrainingCard_Desktop.png
* F042_TrainingCard_Mobile.png
* F043_Sesion_Desktop.png
* F043_Sesion_Mobile.png
* F044_Incidencia_Desktop.png
* F044_Incidencia_Mobile.png
* F045_Puntual_Desktop.png
* F045_Puntual_Mobile.png

"Cómo llegar" en la cabecera de sesión/partido (issue #534, decisión
explícita del usuario): `TrainingSessionHeader` acepta `enlaceComoLlegar`
(URL de `lib/mapas/enlaceComoLlegar.ts`) y, si llega y el evento no está
cancelado, pinta al pie de la columna de información el mismo botón outline
"Cómo llegar" (`MapPin`, `border-club/30 bg-club/5 text-club`, alto 44px)
que `ProximoEntrenamientoCard` de Deportista, ajustado a su contenido en vez
de `flex-1`. Es un añadido sobre el mockup de sesión (`VentanaSesion_*.png`),
que no lo lleva; se usa en `/entrenador/sesion/[id]` (y lo usó
`/entrenador/partido/[id]` hasta la feature #587, que pasó esa pantalla a
`CabeceraDetallePartido`, con el "Ver en Google Maps" del detalle de
Deportista). El bloque "Hoy" del dashboard no lo lleva (su
mockup solo tiene "Abrir sesión"), y "Próximos partidos" ya lo tenía vía
`DetalleProximoPartidoModal` ("Ver en Google Maps").

## Administración

* F051_Personas_Desktop.png
* F051_Personas_Tablet.png
* F051_Personas_Mobile.png
* F052_Entrenadores_List_Desktop.png
* F052_Entrenador_Profile_Desktop.png
* F052_Entrenadores_List_Mobile.png
* F052_Entrenador_Profile_Mobile.png
* F053_Deportistas_List_Desktop.png
* F053_Deportista_Profile_Desktop.png
* F053_Deportistas_List_Mobile.png
* F053_Deportista_Profile_Mobile.png
* F054_Familias_List_Desktop.png
* F054_Familia_Profile_Desktop.png
* F054_Familias_List_Mobile.png
* F054_Familia_Profile_Mobile.png

## Componentes (F055)

* F055_PersonHeader.png
* F055_FilterBar.png
* F055_DataTable.png
* F055_DataCard.png
* F055_SegmentTabs.png
* F055_InfoBlock.png
* F055_EmptyState.png

## Responsive Administración (F056)

* F056_Admin_Desktop.png
* F056_Admin_Tablet.png
* F056_Admin_Mobile_List.png
* F056_Admin_Mobile_Profile.png
* F056_Admin_Mobile_More.png

---

# 13. Especificaciones de pantalla

Cada pantalla o módulo tiene su especificación en `docs/pantallas/`:

| Fichero | Contenido |
|---|---|
| `resumen.md` | Resumen de Administración (épica #377) |
| `entrenador.md` | Dashboard del Entrenador (épica #506) |
| `deportista-familia.md` | Deportista y Familia (épica #430, feature #580) |
| `partidos.md` | Partidos: pantalla y módulo, jornada y calendario, información adicional y detalle del Entrenador |
| `temporadas.md` | Temporadas |
| `pabellones.md` | Pabellones y canchas |
| `ajustes.md` | Ajustes: Identidad, Apariencia, General, Administración y Mi cuenta, Patrocinadores |
| `patrocinadores.md` | Patrocinadores en el login, la cabecera y el pie |
| `ligas.md` | Torneos y Ligas, área del árbitro |
| `web-publica.md` | Web pública de partidos |
| `privacidad.md` | Política de privacidad |

