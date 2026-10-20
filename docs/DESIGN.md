# DESIGN.md · Design System UI

## Club Voleibol Collado Villalba

> Documento maestro del sistema de diseño de la aplicación. Su objetivo es garantizar una interfaz coherente, reutilizable y fácilmente implementable por Claude Code.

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
comprueba). Los avisos mezclan `competicion` al 20 % sobre `surface` en un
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

Nunca utilizar radios superiores.

---

# 5. Iconografía

Biblioteca oficial: **Lucide**

## Reglas

* Outline únicamente.
* Sin relleno.
* Stroke 1.5–1.75.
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
* Pencil
* ArrowRight
* Lock — cerrar temporada (histórico inmutable, issue #361): nunca `Trash2`, no es un borrado

---

# 6. Componentes globales

## AppHeader

Barra superior verde institucional.

Contiene:

* Escudo
* Nombre del club
* Notificaciones
* Patrocinadores (feature #814 — mockups
  `public/Mocks/ads/Ajustes_Patrocinadores_Desktop.png` y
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
  `public/Mocks/Player/VistaJugador_Desktop.png` y
  `public/Mocks/users/responsive/F056_Admin_Mobile_More.png`): a la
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

Navegación móvil.

Cuatro elementos:

* Inicio
* Cuadrante
* Entrenamientos
* Más

## AdminSidebar

Sidebar claro de administración. Iconos de navegación (feature #853, igual
en Admin, Entrenador y accesos rápidos del Resumen): Temporadas `Layers3` y
Cuadrante `CalendarClock` (en sidebar, `BottomNav` y "Más"), para no repetir
`CalendarDays`; Torneos y Ligas sigue con `Trophy`. Reutilizado tal cual en Entrenador desde
la issue #565 (mockup `public/Mocks/Staff/VentanaEntrenador_Desktop.png`),
mismo componente y mismo tamaño de fila que en Admin — sin variante propia.
Opciones de Entrenador: las 7 que tenía TopTabs (Inicio `Home`, Cuadrante
`CalendarClock`, Entrenamiento puntual `Zap`, Partidos `Swords`, Incidencia
general `TriangleAlert`, Solicitud `Send`, Mensaje al equipo
`MessageSquare`), no las del mockup; Partidos y Mensaje usan los iconos ya
fijados en `/entrenador/mas`, no los del mockup. La caja "Cambiar equipo" y
la ilustración inferior del mockup quedan fuera (decisión explícita del
usuario). Etiquetas largas pasan a dos líneas en vez de truncarse.

Bloque "Administración" (feature #670, mockup
`public/Mocks/adjustments/Identidad_Desktop.png`): prop `seccion` — tras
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

Prop `posicion="superior"` (feature #741, mockup
`public/Mocks/matches/FiltroPartidos_Expanded_Mobile.png`): panel anclado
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
`public/Mocks/venues/gestionPabellones_Desktop.png`): panel fijo a la derecha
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

`../public/Mocks/users/components/F041_PageHeader_Desktop.png`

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

`../public/Mocks/users/components/F042_TrainingCard_Desktop.png`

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

`../public/components/staffHoy.png` y
`../public/Mocks/Staff/VentanaEntrenador_Desktop.png` (issue #526).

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

`../public/components/mensajeCreacionEntrenador.png` (tarjeta) y la
pantalla móvil "Mensaje del entrenador" de
`../public/Mocks/Staff/VentanaEntrenador_Mobile.png` (editor) — issue #527.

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

`../public/components/operacionesAvisos.png` y
`../public/Mocks/Staff/VentanaEntrenador_Desktop.png` (issue #528).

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

`../public/components/misEquiposEntrenador.png`,
`../public/components/detalleMiEquipo.png` (detalle) y
`../public/Mocks/Staff/VentanaEntrenador_Desktop.png` (issue #529).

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

`../public/components/asistencia.png` (tarjeta),
`../public/components/detalleAsistencia.png` (detalle) y
`../public/Mocks/Staff/VentanaEntrenador_Desktop.png` (issue #530).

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

`../public/components/clasificacionEntrenador.png` (tarjeta) y
`../public/components/detalleClasificacion.png` (detalle) (issue #531).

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

`../public/components/proximosPartidosEntrenador.png` (issue #532).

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

Mockup: `public/components/miSemanaEntrenador.png` (issue #533).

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

## Ajustes (feature #670)

Mockups: `public/Mocks/adjustments/*_Desktop.png`.

`PageHeader` con `Settings` (40px, `text-club`), título "Ajustes" y
subtítulo "Personaliza la configuración de tu club", sin separador; bajo él,
las pestañas del mockup con `SegmentTabs variante="bloque"` + `href`
(una ruta por pestaña): Identidad `Shield`, Apariencia `Palette`, General
`Settings`, Administrador `User` y, desde la feature #812, Patrocinadores
`Handshake` (la última, mockup `public/Mocks/ads/Ajustes_Patrocinadores_Desktop.png`). Sin "Información": el mockup no la tiene
(retirada en la feature #672). Como en el mockup: todas seguidas, sin
huecos, sobre un mismo fondo verde claro (`bg-club/5`, radio de 8 px, sin
borde) de su misma altura; la activa, bloque `bg-club` hasta el borde (no
píldora), y las demás, icono `text-club` y texto `text-ink`. El título sigue en Oswald
mayúsculas (§3), aunque el mockup lo muestre en minúsculas. Contenido de
cada pestaña: su sub-issue de la épica #669 (mientras tanto, `EmptyState`).

### Identidad (feature #672)

Mockup `public/Mocks/adjustments/Identidad_Desktop.png`. Una sola tarjeta
(`rounded-lg border border-line bg-surface`) con tres columnas en desktop
(`lg`), separadas por un borde vertical, y apiladas en tablet/móvil:

* **Imágenes:** "Identidad del club" (Oswald) + "Estos datos se mostrarán
  en toda la aplicación."; `BloqueImagenClub` para el escudo y la imagen del
  login: vista previa (escudo `object-contain`, foto `object-cover`; sin
  imagen, `ImageOff` + "Sin imagen"), `PrimaryButton` "Cambiar imagen"
  (`Upload`; "Subir imagen" sin imagen) y `SecondaryButton` "Eliminar"
  (`Trash2`), y la nota de formatos/tamaño. Ambas opcionales: el asterisco
  del mockup no se usa, porque el club puede no tener escudo o foto.
* **Datos del club** (solo lectura): nombre oficial (Oswald, `text-club`),
  subtítulo y `PrimaryButton` "Editar" (`Pencil`, verde; no está en el
  mockup: lo pide la issue) que abre `ModalDatosClub` (`Modal ancho="lg"`, campos
  con `FormField`, obligatorios con "*"). Debajo, contacto (`MapPin`,
  `Globe`, `Mail`, `Phone`), "Descripción" (`FileText`), "Datos de
  registro" (`ClipboardList`) y "Redes sociales" (`Share2`). Las redes son
  filas con icono, nombre de la red, usuario y `ChevronRight`: Lucide no
  tiene logotipos de marca, así que van `Camera` (Instagram), `AtSign` (X),
  `ThumbsUp` (Facebook) y `SquarePlay` (YouTube) con el nombre escrito, en
  vez de los logotipos en color del mockup. Las redes vacías no se pintan.
* **Versión de la aplicación** (`bg-club/5`): versión en Oswald grande,
  fecha de compilación, entorno y base de datos. Sin "Última versión" ni
  "Todo correcto" (no hay fuente que lo respalde); "Información del
  sistema" no se implementa (#676, no planificada).
* **Exportar / Importar configuración** (feature #677 e issue #725,
  `BloqueConfiguracionPortable`): franja bajo las tres columnas, separada
  por un borde superior, como en el mockup: `Info` + texto en una caja
  `bg-club/5` (radio 8 px, sin borde) y los `SecondaryButton` "Importar
  configuración" (`Upload`, no está en el mockup: va a la izquierda del de
  exportar, mismo estilo) y "Exportar configuración" (`Download`). Con
  cambios pendientes, el texto avisa de que se exporta lo guardado y de que
  para importar hay que guardarlos o descartarlos (importar, deshabilitado).
  Error en `text-danger` y resultado de la importación en `text-success`
  (avisos en `text-text-secondary`) debajo.
  `ModalImportarConfiguracion` (`Modal` `ancho="lg"`): nombre del archivo;
  cambios agrupados por pestaña (rótulo Oswald `text-xs` en mayúsculas) en
  filas separadas por `border-line` — campo a la izquierda, "antes → después"
  (el después en `text-ink`; los colores con su muestra de 14 px); avisos
  en caja `bg-competicion/15` con `Info`; "Cancelar" + `PrimaryButton`
  "Aplicar configuración" (`Upload`). Fichero no válido: errores en
  `text-danger` (`role="alert"`) y solo "Cerrar".
  El mismo aviso de nombre corto que no encaja con el oficial aparece en
  `ModalDatosClub`, bajo los campos de "Nombre", con la misma caja
  `bg-competicion/15` + `Info` (aviso, no error: "Aplicar" sigue activo).
* **Pie** (bajo la franja de exportar, sin borde propio): `Info` + "Los cambios no se aplicarán hasta que los guardes."
  ("Tienes cambios sin guardar." en `text-ink` mientras los haya), el
  resultado del guardado (`text-success`/`text-danger`) y `SecondaryButton`
  "Descartar cambios" (`RotateCcw`) + `PrimaryButton` "Guardar cambios"
  (`Save`), deshabilitados sin cambios.

Escudo del club en cabecera y login: `EscudoClub` (`components/ui/`) — la
imagen de `clubes.escudo_url` o, sin escudo, `Shield` `text-club` dentro
del mismo círculo blanco.

### Apariencia (feature #673)

Mockup `public/Mocks/adjustments/Apariencia_Desktop.png`. Dos columnas en
desktop (`lg`), apiladas en tablet/móvil:

* **Tarjeta principal:** "Apariencia" (Oswald) + descripción; "Paleta de
  colores" con los tres roles del mockup (primario = `club`, secundario =
  `competicion`, acento = `ink`) y, debajo, "Superficies y texto" (fondo,
  tarjetas, texto secundario, bordes). Los hex del mockup no se usan: los
  valores por defecto son los de §2. Cada color es un `SelectorColor`:
  `FormField` (etiqueta con "*", su uso como ayuda), muestra de 44 px que
  abre el selector nativo, campo hexadecimal y `Pipette` (cuentagotas del
  navegador o, sin él, el selector nativo). Error de formato o de
  contraste de texto en `text-danger`; aviso de 3:1 con `TriangleAlert`
  `text-warning` y texto `text-text-secondary`.
* **Vista previa:** `AppHeader`, `AdminSidebar`, dos `KpiCard` y
  `BloqueHoyEnElClub` reales con datos de ejemplo, en un marco de 360 px
  que redefine las variables CSS con la paleta pendiente; `inert`.
* **Pie:** nota en `bg-marfil` ("Tienes cambios sin guardar…" mientras los
  haya) y resultado del guardado; `SecondaryButton` "Restaurar paleta de
  colores" (`RefreshCcw`) a la izquierda; "Descartar cambios"
  (`RotateCcw`, no está en el mockup: lo pide la issue) + `PrimaryButton`
  "Guardar cambios" (`Save`) a la derecha.
* **Columna derecha:** "Paleta actual" (la **guardada**, con
  `StatusBadge` "Por defecto"/"Personalizada"; muestra de 36 px, nombre y
  hex) y "Ejemplos de uso" con la paleta pendiente: botón principal,
  secundario, de competición, chip (`StatusBadge` advertencia) y mensajes
  informativo/alerta/error con los colores semánticos, que no cambian.

### General (feature #674)

Mockup `public/Mocks/adjustments/General_Desktop.png`. Una sola tarjeta
(`rounded-lg border border-line bg-surface`) con "Configuración general"
(Oswald) + descripción, y debajo los parámetros en una rejilla de dos
columnas (`md`) separadas por bordes de 1 px, apilados en móvil. Cada
parámetro: icono de 24 px `text-club` (Zona horaria `Clock`, Idioma
`Globe`, Duración `CalendarDays`), título en Inter seminegrita (es la
`label` del campo), descripción en `text-text-secondary` y el campo
debajo; ayuda o error bajo el campo. Zona horaria e idioma: `select`
deshabilitado (`bg-marfil`) con una única opción. Duración: número +
unidad "minutos" dentro del mismo borde, separada por un borde
vertical. Sin "Antelación máxima de cancelación" ni "Organizaciones de
competición" (fuera de alcance de la #674): la duración queda sola en la
columna izquierda de la segunda fila. Nota `Info` en `bg-marfil` con el
texto del mockup y el resultado del guardado; pie con borde superior y,
a la derecha, `StatusBadge` advertencia "Cambios sin guardar" (solo con
cambios) + `PrimaryButton` "Guardar cambios" (`Save`). Sin "Descartar":
el mockup no lo tiene.

### Administrador (feature #675) y Mi cuenta (feature #723)

Mockup `public/Mocks/adjustments/Administrador_Desktop.png`. La cuenta
propia se compone con piezas compartidas de `components/cuenta/`
(`useCuentaPropia`, `DatosCuentaPropia`, `CambiarContrasenaCuenta`,
`ResumenCuenta`, `AvisoCambiosCuenta` + `BotonesGuardarCuenta`), nunca
duplicadas. Panel `rounded-lg border` con dos columnas en `lg` (datos |
Resumen de 22rem) y el pie Descartar/Guardar a todo el ancho; en móvil, el
pie tras los datos y el Resumen al final.

* **Ajustes › Administración** (antes «Administrador», #879): tarjeta
  "Administrador del club" con los datos, debajo "En futuras versiones" |
  "Cambiar contraseña", el bloque "Protección de datos" (email + lápiz que
  abre un `Modal`, como `ModalDatosClub`) y el
  "Equipo de administración"; Resumen "del administrador" o "del usuario"
  seleccionado ("Ver el mío").
* **Mi cuenta** (`/admin/cuenta`, `/entrenador/cuenta`,
  `/deportista/cuenta`, `/familia/cuenta`, cada una en el layout de su
  área): `PageHeader` "Mi cuenta" con `User` 40 px `text-club`, sin
  separador, como Ajustes; tarjeta "Tus datos" con los mismos datos y, solo
  con contraseña local, "Cambiar contraseña" en la columna derecha bajo un
  borde. Sin "En futuras versiones" ni equipo (son del admin). Resumen "de
  tu cuenta" con la lista "Puede"; la lista "No puede" solo la ve el
  administrador (`gestionarClub`, prop `verNoPuede` de `ResumenCuenta`) —
  al resto de roles solo les interesa lo que sí pueden hacer. Sin
  privilegios de gestión, "Tu cuenta no gestiona nada del club: consultas
  tu propia información."

### Patrocinadores (feature #812)

Mockup `public/Mocks/ads/Ajustes_Patrocinadores_Desktop.png` (el bloque
«Ideas» de `Visualizacion_Patrocinadores.png` es de las issues #813-#815).
Panel `rounded-lg border` como las demás pestañas: título «Patrocinadores»
(Oswald mayúsculas, §3) con el subtítulo del mockup y, a la derecha,
`PrimaryButton` «Añadir patrocinador» (`Plus`). Debajo, una lista con borde y
divisores, una fila por patrocinador en su orden: logotipo (`object-contain`,
caja de 9 rem × 6 rem, sin borde), nombre (Inter semibold `text-ink`),
descripción (`text-text-secondary`) y las líneas de contacto con icono de
14 px — `MapPin` dirección, `User` persona de contacto (pedida por la issue,
no está en el mockup), `Phone`, `Mail`, `Globe` web —; a la derecha,
`Interruptor` «Activo»/«Inactivo» y dos botones cuadrados de 32 px con
borde: lápiz (`Pencil`, `text-club`) y `⋮` (`MoreVertical`). En móvil la
fila se apila (logo, datos, acciones). Sin patrocinadores, `EmptyState`
con `Handshake`.

* **`⋮`:** menú flotante como el de Temporadas: «Subir» (`ArrowUp`, no en
  el primero), «Bajar» (`ArrowDown`, no en el último) y «Eliminar»
  (`Trash2`, `text-danger`), que confirma en un `Modal` con
  `PrimaryButton tono="peligro"`. El mockup no muestra ningún control de
  orden: va en el `⋮` para no añadir nada a la fila.
* **Alta/edición:** `Modal` `ancho="lg"` como `ModalDatosClub`: logotipo
  (`BloqueImagenClub` con `obligatorio`, sin «Eliminar»), secciones
  «Patrocinador», «Contacto» y «Enlaces» (dos `select`); obligatorios con
  `*`, opcionales con «(opcional)». Guarda al momento («Guardar»).
* Mensaje de guardado (`text-success`) o error (`text-danger`) bajo la
  cabecera; cada acción actúa al momento, sin «Guardar cambios» de pestaña.

## Pabellones y canchas (feature #843)

Mockup contractual `public/Mocks/venues/gestionPabellones_Desktop.png` (móvil:
`gestionPabellones_Mobile.png`). Título «Pabellones y canchas» en Inter negrita
sin mayúsculas (`PageHeader tipografiaTitulo="texto"`, como pide el mockup) con
icono `MapPin` verde a la izquierda y subtítulo. Una barra (`FilterBar`) con
buscador, Estado, Tipo y «Nuevo pabellón» (`PrimaryButton` verde); debajo, una
caja blanca con cuatro `KpiCard` (la de «Requieren atención» con `resaltada`:
fondo y borde rojos suaves) y la tabla (`DataTable cabecera="texto"`,
`unidades="pabellones"`): miniatura redondeada de 56 px, tipo con `Building2`,
dirección con `MapPin`, estado con `StatusBadge punto` y, si hay faltantes de
balones, `TriangleAlert` + «N cancha(s)»; acciones con lápiz (`Pencil`) y menú
`MoreVertical`.

Modal «Editar pabellón» (`PanelPabellon`, centrado, `ancho="xl"`, feature #267; antes panel lateral): cabecera
con `SquarePen` y `X` en verde; alerta roja «Este pabellón requiere atención»
con «Ver detalles» (cancha y tipo de balón afectados); imagen de 120 px de alto con
«Cambiar imagen» superpuesto; rótulos de campo en verde seminegrita
(`FormField tonoEtiqueta="club"`); «Canchas del pabellón (n)» con «Añadir cancha» y
una fila por cancha (icono `LayoutGrid`, estado «Correcto» / «Necesita revisión» /
«Cerrada» / «Sin comprobar», `ChevronRight`); «Eliminar» (`Trash2`, contorno
rojo) y «Guardar cambios» (`Save`, verde) fijos al pie. Los estados siempre
tienen texto o icono además del color.

Del mockup no se reproducen las notificaciones ni el sello «Patrocinadores» de la
cabecera (son de `AppHeader`, ya resuelto), ni el segundo renglón de la dirección
(«Collado Villalba (Madrid)»): la dirección es un único campo de texto. En móvil
el detalle es el mismo panel, a pantalla completa bajo la cabecera, no una página
aparte; la gestión de balones del mockup móvil es el `FilaCancha` existente.

## Interruptor (feature #812)

`components/ui/Interruptor.tsx`: `button role="switch"` con `aria-checked`,
pista de 36 × 20 px redondeada (`bg-club` encendido, `bg-line` apagado,
borde del mismo color) con un círculo `bg-surface`, y el texto al lado en
Inter 14 px `text-ink`. Actúa al momento (no es un campo de formulario que
se guarde después). `nombreAccesible` cuando hay uno por fila.

## Temporadas (feature #749)

Mockup `public/Mocks/seasons/Temporadas_Desktop.png` (épica #500). La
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

## Módulo Partidos (feature #704)

Mockup `../public/Mocks/matches/Partidos_Entrenador_Desktop.png` (épica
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

  A la derecha los filtros Equipo, Jornada y Sede
  (Admin también Entrenador) y el contador. No hay búsqueda ni filtro de
  Estado, Competición o Temporada del mockup: la usuaria pidió estos
  filtros, y la temporada es siempre la activa.
* **Móvil (`<768px`, feature #741, mockups
  `public/Mocks/matches/FiltroPartidos_Collapsed_Mobile.png` y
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
    (`EscudoEquipo grande`, `Shield` sin escudo real) y el propio en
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
  desde `lg` (18rem + resto). Sin píldoras, decisión de la usuaria:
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
  `text-text-secondary` tras el marcador de las listas compactas.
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

## Web pública de partidos (feature #728)

`rotamos.github.io/<slug>/`, sin usuario. Sin mockup propio: es la vista de
Administración › Partidos (§"Módulo Partidos") con los componentes de la
app, sin variantes visuales nuevas:

* `AppLayout` sin navegación (ni `TopTabs`, ni sidebar, ni `BottomNav`):
  * cabecera con nombre y escudo del club;
  * en `acciones`, el botón "Cambiar equipos" (`Users`, texto oculto en
    móvil);
  * en `pie`, "Actualizado el dd/mm/aaaa a las hh:mm" (hora de Madrid) y,
    debajo, solo el logo de Rotamos, sin texto (40 px de alto,
    `PoweredByRotamos`, feature #743), enlazado a
    `mailto:rotamos.sin.falta@gmail.com`.
* Colores: los de Ajustes › Apariencia, inyectados con `cssPaleta`. Hasta
  cargar `datos.json` solo se ve "Cargando…" sobre marfil, sin cabecera,
  para que no aparezcan un instante los colores por defecto.
* `CabeceraPartidos` como en Admin (`VolleyballIcon`, pestañas Partidos /
  Clasificación).
* Pestaña Partidos: `PartidosExplorer modo="publico"`. Es como Entrenador
  (sin filtro Entrenador ni "Actualizar resultado"), pero un partido
  pendiente abre `DetalleProximoPartidoModal` sin "¿Asistirás?", como Admin.
* Pestaña Clasificación: `ListaClasificaciones`, como Admin.
* `ModalElegirEquipos` (`Modal ancho="md"`, "¿Qué quieres consultar?"):
  * dos radios con borde de 1 px: "Todo el club" y "Uno o varios equipos";
  * con la segunda, la lista de equipos con las mismas casillas que la
    tarjeta "Equipos" de `ListaClasificaciones`;
  * nota "Se recordará en este dispositivo";
  * `PrimaryButton` "Ver partidos", desactivado sin ningún equipo marcado.
* Sin datos (`EmptyState`): "Datos en actualización" (`RefreshCw`, otra
  versión del formato) y "No se han podido cargar los datos" (`CloudOff`).
  404: `EmptyState` con `Compass`, como la de la app.

## Política de privacidad (feature #577)

Sin mockup: página editorial. `/privacidad` es una única ruta pública,
para usuarios con y sin sesión, así que no monta la navegación de ningún
rol:

* `AppHeader` sin acciones;
* columna de lectura (`max-w-3xl`) sobre marfil;
* enlace "Volver" (`ArrowLeft`);
* `PageHeader` con "Última actualización · Versión N" como subtítulo.

El Markdown del texto versionado se pinta con Oswald mayúsculas en los
`h2` e Inter en el cuerpo, con tablas de borde `line` de 1px, sin tarjetas
ni sombras (`ContenidoTextoLegal`). Sin versión publicada se muestra un
`EmptyState`.

`EnlacePrivacidad` (Inter `text-xs`, `text-text-secondary`) es el enlace
discreto donde no hay menú en el que ponerlo:

* bajo el formulario de `AuthLayout`, en una línea con el nombre de la
  aplicación como texto plano, mismo tamaño y color: "Política de
  privacidad · Rotamos" (feature #733). Es la única pantalla con "Rotamos":
  la cabecera, el sidebar y el resto de la app son solo del club;
* en el `pie` de `AppLayout` de Deportista y Familia, separado del
  contenido por una línea `border-line`.

Modal (feature #863): desde dentro de la app y desde el login la política
no sustituye a la pantalla, se abre en un `Modal` `ancho="xl"` con `X`
(`conCerrar`), de modo que se ve que la aplicación "sigue ahí". Lo hace
`BotonPrivacidad` → `ModalPrivacidad` (`components/ui/`): `EnlacePrivacidad`,
la entrada «Privacidad» de `AdminSidebar` y `BottomNav` (prop `modal:
"privacidad"` del item, botón en vez de `Link`), `FilaPrivacidadMas` (las
pantallas «Más» de Admin y Entrenador) y «Leer la política de privacidad
completa» de la pantalla de acuse. El texto lo carga la ruta pública
`GET /api/privacidad` (no una Server Action: ver bugfix #802). `/privacidad` se conserva para el
enlace del email de invitación y el acceso directo.

## Patrocinadores en el login (feature #813)

Mockup `public/Mocks/ads/Patrocinadores_Login.png`: los logotipos van en
una fila justo bajo el formulario (tras «Google»), dentro de la columna
`max-w-sm` y por encima de la línea de privacidad; sin título, tarjetas,
bordes ni fondo. La monta `app/login/page.tsx` (`PatrocinadoresLogin`), no
`AuthLayout`: solo el login los muestra.

`CarruselPatrocinadores` (`components/patrocinadores/`):

* cada logotipo ocupa una casilla de igual ancho (`100% / visibles`) y
  56 px de alto (80 px desde `sm`, para que se lean en escritorio),
  `object-contain` (mantiene la proporción), sin borde; con
  menos patrocinadores que casillas, centrados;
* visibles a la vez según el ancho real del contenedor (80 px mínimo por
  logotipo), hasta 4, y 2 por debajo de `sm`;
* si no caben todos, carrusel por grupos: cada 5 s desliza al siguiente
  (`translateX`, 500 ms) dentro de una caja `overflow-hidden`, y debajo
  los puntos (8 px, `bg-club` el actual, `bg-line` el resto, botones con
  `aria-current`). No es una cinta continua;
* se pausa con el ratón encima o el foco dentro, se detiene al elegir un
  punto o al tocarlo, y con «reducir animaciones» ni avanza ni anima;
* en pantallas táctiles, deslizar el dedo en horizontal (40 px o más) va
  al grupo siguiente o al anterior, sin dar la vuelta; el scroll vertical
  sigue funcionando (`touch-pan-y`) y el deslizamiento no abre el enlace
  que haya debajo;
* el enlace (`target="_blank" rel="noopener noreferrer"`) lleva el nombre
  como `alt` y «(se abre en una pestaña nueva)» para lectores de pantalla;
  los grupos que no se ven son `inert`.

## Patrocinadores en el pie (feature #815)

Opción «Footer en todas las pantallas» de
`public/Mocks/ads/Visualizacion_Patrocinadores.png` (y la «En modo móvil»
para el número de logotipos): una franja con los logotipos, sin título,
tarjeta ni fondo. `PatrocinadoresPie` la pinta en la prop `patrocinadores`
de `AppLayout` de las cuatro áreas, al final de `<main>`, tras el contenido
y antes del `pie` de privacidad: `mt-10`, línea `border-t border-line` y
`pt-4` (como el `pie`). En el flujo de la página, nunca fija ni flotante; en
móvil, el `pb-24` de `<main>` la deja por encima del `BottomNav`. Sin
patrocinadores activos no pinta nada, tampoco la línea.

La franja es `FranjaPatrocinadores` (línea + carrusel), extraída de
`PatrocinadoresPie` en el bugfix #823 y reutilizada tal cual en la web
pública, en la misma posición (antes de "Actualizado el …" y el logo de
Rotamos). La web pública solo tiene la franja: ni el botón de la cabecera
ni su modal de contacto.

Es `CarruselPatrocinadores` con `variante="pie"` (§"Patrocinadores en el
login" para el comportamiento, que es el mismo): logotipos de 40 px de alto
(48 px desde `sm`, 32 px con `max-height: 500px` — móvil en horizontal),
96 px mínimo por logotipo, hasta 8 a la vez y 3 por debajo de `sm`.

## Patrocinadores en la cabecera (feature #814)

Botón descrito en §AppHeader. La modal sigue el mockup
`public/Mocks/ads/Patrocinadores_Vista_Mobile.png`: `Modal` con
`conCerrar` (`X`); cabecera con `Handshake` 28 px `text-club`, título
«Patrocinadores» (Oswald mayúsculas, §3) y el subtítulo «Nuestros
patrocinadores hacen posible el desarrollo del club.», separada por una
línea. Los patrocinadores activos, en su orden, en una lista vertical
como la del mockup si son hasta 3 (`ancho="md"`); de 4 a 6, en dos columnas
(`ancho="xl"`), y desde 7 en tres (`ancho="2xl"`), filas y columnas
separadas por 32 px y cada patrocinador con su línea inferior
(`disposicionPatrocinadores`). En móvil siempre una columna; dos desde
`md` y tres desde `lg`. Cada patrocinador:
logotipo a la izquierda (caja de 96×64 px, 112 px de ancho desde `sm`,
`object-contain`), y nombre (Inter seminegrita), descripción
(`text-text-secondary`) y las líneas de contacto con icono 14 px
(`LineasContactoPatrocinador`, las mismas de Ajustes: dirección, persona de
contacto, teléfono, email y web). La línea de la «Acción de contacto»
configurada es el enlace — `text-club`, subrayado al pasar el ratón; web en
pestaña nueva (`rel="noopener noreferrer"`), `mailto:` o `tel:` —; el resto
es texto, y con «Ninguna» no hay enlace. El logotipo enlaza a la web salvo
con «Al pulsar el logotipo: Nada». Al pie, `PrimaryButton` «Cerrar» a todo
el ancho. Se cierra con la `X`, «Cerrar», Escape o pulsando fuera; al
abrirse el foco va al título y al cerrarse vuelve al botón. Con muchos
patrocinadores la modal hace scroll dentro (la de siempre de `Modal`).

## Logotipo de patrocinador que no carga (feature #816)

El logotipo es obligatorio, pero su archivo puede no cargar (borrado del
bucket, URL rota). `LogoPatrocinador` (`components/patrocinadores/`, en el
carrusel del login y del pie, la modal de la cabecera y Ajustes ›
Patrocinadores) pinta entonces un texto en la misma caja, en vez del
icono de imagen rota del navegador: el nombre del patrocinador (Inter
seminegrita 14 px, `text-text-secondary`, centrado, hasta dos líneas) —
el enlace a la web conserva su nombre accesible — y, en Ajustes, «Logotipo
no disponible», para que el administrador sepa que debe sustituirlo.
Mismo patrón `onError` que `EscudoEquipo`. Los iconos de las líneas de
contacto (`LineasContactoPatrocinador`) son `role="img"` con su etiqueta
(«Teléfono», «Email»…), para que los lectores de pantalla los anuncien.

---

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

`../public/Mocks/users/components/F055_PersonHeader.png`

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

`../public/Mocks/users/components/F055_SegmentTabs.png`

Pestañas segmentadas.

Usos:

* Entrenadores
* Deportistas
* Familias
* Pestañas de Ajustes (feature #670; `variante="bloque"` desde la #672)

Opción con `href` (feature #670): la píldora es un enlace (`Link`,
`aria-current="page"` en la activa) en vez de un botón de estado local —
para pestañas que son rutas propias (enlaces directos, "atrás"). Misma
apariencia; la activa la calcula quien llama a partir de la URL.

`variante="bloque"` (feature #672, mockups de `public/Mocks/adjustments/`):
pestañas seguidas, sin huecos ni relleno, sobre un mismo fondo `bg-club/5`
sin borde; la activa, bloque `bg-club` con radio de 8 px; las inactivas,
icono `text-club` y texto `text-ink`. Celdas de igual ancho; en móvil, 2
por fila dentro del mismo fondo.

---

## FilterBar

**Mockup**

`../public/Mocks/users/components/F055_FilterBar.png`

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

`../public/Mocks/users/components/F055_DataTable.png`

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

`../public/Mocks/users/components/F055_DataCard.png`

Conversión móvil de cualquier fila de tabla.

Elementos:

* Avatar (solo iniciales, techdebt #574)
* Información principal
* Estado
* Flecha

---

## InfoBlock

**Mockup**

`../public/Mocks/users/components/F055_InfoBlock.png`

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

`../public/components/kpis.png` (issue #379, épica #377 "Resumen").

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
`public/Mocks/seasons/Temporadas_Desktop.png`): sin icono, subtítulo,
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

`../public/Mocks/users/components/F055_EmptyState.png`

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

### Usos

* Personas sin resultados
* Equipos vacíos
* Material vacío
* Incidencias vacías
* Comunicaciones vacías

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

* public/components/kpis.png (KpiCard, issue #379)
* public/components/hoyEnElClub.png (BloqueHoyEnElClub, issue #380): cabecera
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
  (`ETIQUETA_ESTADO_PARTIDO`/`TONO_ESTADO_PARTIDO`). Entrenamientos y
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
* public/components/operacionesPendientes.png (`BloqueOperacionesPendientes`,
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
* public/components/proximos_partidos.png (`BloqueProximosPartidos`, issue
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
  libre si es visitante) y el badge de tipo al final. Solo los dos próximos
  partidos del club (sin filtrar por equipo), excluyendo `estado =
  'cancelado'` — `obtenerProximosPartidos` (`lib/resumen/`) ya acota el
  límite, el componente no filtra nada por su cuenta. Integrado en
  `app/admin/page.tsx` (issue #385): cada fila enlaza además a la semana
  del partido en `/admin/partidos?inicio=<día>` (feature #755; antes a la
  ficha de su temporada) — ahí vive "Gestionar partido" (`ModalPartido`),
  sin auto-abrir el detalle, decisión explícita del usuario. Sin `ChevronRight`
  en la fila (a diferencia de `BloqueOperacionesPendientes`), el mockup no
  lo muestra ahí.
* public/components/resumenSemanal.png (`BloqueResumenSemanal`, issue #383):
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
* public/components/accesosRapidos.png (`BloqueAccesosRapidos`, issue #384):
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

## Deportista (épica #430)

Componentes en `components/deportista/` (no en `components/ui/`: no son de
uso genérico en el resto de la app, mismo criterio que `components/resumen/`
de la épica #377). Integrados en `app/deportista/page.tsx` desde la issue
#433 (siguen también visibles en `/design-system`).

* public/components/proximoEntrenamiento.png / detalleProximoEntrenamiento.png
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
  respuesta sin guardar pide confirmación con `confirm()` (mismo patrón que
  el resto de confirmaciones de la app, sin diálogo propio).
* public/components/proximoPartido.png / detalleProximoPartido.png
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
* public/components/miSemana.png (`MiSemanaCard`, issue #439): resumen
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
* public/components/miEquipo.png / detalleMiEquipo.png (`MiEquipoCard`/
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
* public/components/clasificacion.png / detalleClasificacion.png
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
* public/components/misProximosPartidos.png / calendarioPartidos.png /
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
  `text-club`, no bordeada con `text-ink`/`text-text-secondary`
  (`BloqueProximosPartidos` sí lleva borde) — corregido en la issue #481
  (el mock la establece rellena, la implementación original la dejó con el
  mismo fondo que la tarjeta). El badge de cada fila (y las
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
  No es la acta de partido (issue #281, épica #24, pendiente: dorsal de
  juego e introducción manual por el entrenador) — solo el desglose que un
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
* public/components/accesosRapìdosPlayer.png (`AccesosRapidosCard`, issue
  #445): bloque de navegación estática, sin datos de base de datos, mismo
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
  de Admin y Entrenador (CLAUDE.md, issue #565). Responsive de detalle (orden/breakpoints de móvil)
  queda para la #446.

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

### Familia: asistencia de los hijos (feature #580)

Sin mockup propio: la issue pide reutilizar los modales de detalle de
Deportista con su "¿Asistirás?". En `/familia`, bajo los equipos de cada
hijo (antes de su bloque de Clasificación), dos filas de 2 columnas en
desktop (1 en móvil): `ProximoEntrenamientoCard` | `ProximoPartidoCard` y
`MiSemanaCard` ("Su semana", vía la prop `titulo`) | `CalendarioPartidosCard`
("Próximos partidos", 2 filas). Son los mismos componentes sin variante
visual; solo reciben `deportistaId`, que el modal envía para responder por
ese hijo. Los textos del modal ("¿Asistirás?", "Sí asistiré") se mantienen
tal cual.

## Entrenador (épica #506)

Dashboard `app/entrenador/page.tsx` (issue #525), mockup
`public/Mocks/Staff/VentanaEntrenador_Desktop.png`. Monta los bloques de
`components/entrenador/` sin cambiar su anatomía:

* `PageHeader` "Hoy" compacto como el mockup (issue #563): `tamanoTitulo="h3"`
  (24px), `tipografiaTitulo="texto"` (Inter negrita, sin mayúsculas —
  **excepción explícita del usuario** a la regla de títulos en Oswald
  mayúsculas, solo en esta cabecera, porque así lo muestra el mockup),
  `CalendarDays` 36px `text-club` y `sinSeparador` (el mockup no tiene línea
  divisoria). Separación cabecera→bloques de 16px (`gap-4`, la misma que
  entre bloques). Subtítulo "Tus entrenamientos y partidos de hoy"; a la
  derecha, `CalendarDays` + fecha larga y "Temporada X" en `text-club`. El saludo del mockup móvil es de la
  issue #535.
* Grid `xl:grid-cols-3`: columna izquierda (`xl:col-span-2`) con
  `BloqueHoyEntrenador` y, debajo, `BloqueEquiposEntrenador` (dos columnas
  `md:`: Mis equipos + Clasificación | Asistencia del equipo); columna
  derecha con Mensaje del entrenador, Operaciones / Avisos, Próximos
  partidos y Últimos resultados. `MiSemanaEntrenador` a todo el ancho al
  final.
* Cada columna es su propia caja (nunca filas compartidas con `row-span`,
  ver §"Resumen (épica #377)"). Las alturas se igualan solo con CSS: el
  grid estira las columnas y el último bloque de cada una (Clasificación,
  Asistencia, Últimos resultados) se envuelve en `flex-1 [&>*]:flex-1` para
  ocupar el sobrante — sin `ResizeObserver`, a diferencia de Resumen y
  Deportista, porque aquí no hay filas que sincronizar entre columnas.
* Navegación: `AdminSidebar` en desktop/tablet (issue #565, ver §6
  AdminSidebar), `BottomNav` en móvil.
* Por debajo de `xl` (tablet incluido: con el sidebar, 1024px no dan para
  3 columnas — issue #565) los bloques se apilan en el orden del DOM; el orden y
  las pantallas propias del mockup móvil son de la issue #535.

## Torneos y Ligas (feature #828)

Sin mockup propio: se compone con piezas ya existentes, con el mismo lenguaje
que Temporadas y Ajustes › Patrocinadores.

* `PageHeader` («Torneos y ligas») con «+ Nueva liga» (`PrimaryButton tono="accion"`: el amarillo es de competición). No lleva buscador: hay pocas ligas, así que no se usa `AdminPageHeader`.
* Una caja por liga (`rounded-lg border border-line`, sin sombra): logotipo (48 px, `object-contain`; `Trophy` sin él), nombre en Oswald mayúsculas, lápiz (mismo botón de 32 px que en Patrocinadores) y «+ Nueva edición» (`SecondaryButton`; en móvil pasa debajo del título, a todo el ancho).
* Dentro, `DataTable` con `cabecera="texto"` de sus ediciones (Temporada y Reglas, con un lápiz por fila); sin ediciones, `EmptyState` `compacta`. Sin ligas, `EmptyState` con «Nueva liga».
* Alta y edición en `Modal` (`ModalLiga` con `BloqueImagenClub tipo="liga"`; `ModalEdicionLiga` con `FormField`). Mensaje de guardado en `text-success`/`text-danger` bajo la cabecera.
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

### Área del árbitro y resultado de un partido de liga (feature #831)### Área del árbitro y resultado de un partido de liga (feature #831)

Sin mockup propio; se compone con la ventana de Partidos (`PartidosExplorer`, mockup `public/Mocks/matches/Partidos_Entrenador_Desktop.png`), sin clasificación.

* `/arbitro`: `CabeceraPartidos` (balón, sin pestañas), `FilterBar` (Liga, Jornada, Estado; «Por jugar» al entrar) en `md+` y `FiltrosPartidosMovil` en móvil, y una caja `border-line rounded-lg bg-surface` con `CalendarDays` y «Partidos de liga». Sidebar y `BottomNav` con «Partidos» (balón) y «Privacidad» (`FileText`).
* `FilaPartidoLiga`: misma anatomía que `FilaPartidoModulo` (casilla de fecha `bg-club/10`, «LIGA · Jornada N», local – marcador – visitante, hora y lugar o parciales, `StatusBadge` y `ChevronRight`), con el escudo del club de cada equipo (feature #875: `EscudoPartidoLiga`, `Shield` sin él; `h-7 w-7` en la fila, caja de `h-14 w-14` con borde en el detalle) y sin posición. El marcador es `bg-marfil` en `text-club`, visible también en curso.
* `ModalResultadoPartidoLiga` (`Modal` `md` con `conCerrar`, título = la liga; feature #876, mockup `public/Mocks/league/Referee_Match_Detail_Mobile.png` — referencia **funcional**: colores, botones y tipografía son los de la app, sin sombras y con radio de 8 px, así que −/+ son cuadrados de 44 px y no círculos). Tres vistas:
  * **Detalle** (pendiente, finalizado, anulado): «Jornada N · Cancha» en `text-text-secondary`, escudos (`EscudoPartidoLiga` `detalle`), nombre en Oswald mayúsculas, puntos del último set en `font-display text-4xl` y «N Sets» debajo, `TablaSetsLiga` (columnas «Set 1…N», `-` en los que no existen, filas separadas por `border-line`), `StatusBadge` del estado. Acciones apiladas: «Iniciar partido» (`PrimaryButton`) o «Corregir resultado» / «Reabrir partido» (`SecondaryButton`), «Ver acta» si el partido empezó y «Ver detalles» (fecha, pabellón, cancha y temporada, `aria-expanded`).
  * **Set en curso** (`MarcadorSetEnCurso`): banda `bg-club/10` «● En juego» con «Inicio: hh:mm». Rejilla de tres columnas y cuatro filas para que todo quede en el mismo eje: en cada equipo, escudo, nombre en Oswald mayúsculas, «N sets» y, en la fila de abajo, los puntos del set elegido como −, un campo de 44 px editable a mano (`font-display text-2xl`) y +; en el centro, en esa misma fila, una caja `bg-marfil` con el número del set. Sin modos: se anota con − y + o escribiendo directamente. Selector de set 1-N (cuadrados de 44 px, el elegido `bg-club`; los aún no abiertos, deshabilitados). «Finalizar set» (`PrimaryButton`) y «Finalizar partido» (`SecondaryButton` con `Clock`); con ganador, «Terminar partido» (`PrimaryButton tono="accion"`, acción de competición) sustituye a ambos. «No presentado» (solo el organizador) abre el bloque de siempre.
  * **Resumen** (`ResumenFinalizarPartidoLiga`): `Check` en caja `bg-club/10`, «¿Finalizar partido?» en Oswald mayúsculas, una caja con «Inicio del partido» y «Fin del partido» (`Clock`), otra con el escudo, el nombre y los sets de cada equipo separados por una línea, «Confirmar» (`tono="accion"`) y «Cancelar» (`SecondaryButton`).
* `EnlaceActa` con `actaLiga` y `ContenidoActaPartidoLiga` (feature #877): el acta de un partido de liga se ve en el club y en la web pública. «Acta» (fila) / «Ver acta» (detalle) con `FileText` es un botón con el mismo texto, icono y estilo que el enlace de las federaciones, y abre un `Modal` `md` con `conCerrar` (título «Acta del partido», equipos en `text-text-secondary`) con el mismo contenido que `ModalActaPartidoLiga`: datos, sets desplegables (`SetDelActa`) con todos los puntos uno a uno. Sin árbitro ni correcciones (web pública) esas líneas no salen. Sin componentes nuevos genéricos.
* `ModalActaPartidoLiga` (`Modal` `md` con `conCerrar`, feature #876): lista de datos con `border-b border-line` (árbitro, quién lo finalizó si es otra persona, inicio y fin del partido, quién no se presentó), los sets (`SetDelActa`) y las correcciones («Resultado corregido por …»). Cada set es una fila «Set N · marcador final en Oswald · horas»; si se anotó punto a punto, la fila es un botón con `ChevronDown`/`ChevronUp` (`aria-expanded`) que despliega la evolución: una leyenda y el marcador tras cada anotación en fichas `rounded-lg` de `text-xs` — `bg-club/10` si puntúa el local, `bg-marfil` si puntúa el visitante, `text-danger` con «−» para una corrección y borde discontinuo con `Pencil` para puntos escritos a mano —, con la hora con segundos en el `title`. Sin anotaciones, la fila no se despliega y solo muestra el contaje final.
* Pestaña Jornadas de la edición: columna «Resultado» de `ListaJornadasLiga` con el marcador y un enlace «Resultado» que abre el mismo modal.

### Asignaciones de árbitros (feature #875)

Sin mockup propio (el mock `public/Mocks/league/Referee_Main*.png` es de la lista del árbitro, que sigue siendo la ventana de Partidos); se compone con Personas y la pestaña Jornadas.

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
