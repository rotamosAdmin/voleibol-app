# DESIGN.md
## Club Voleibol Collado Villalba · Sistema de diseño oficial

> Este documento define la identidad visual de toda la aplicación.
> Cualquier pantalla nueva debe parecer parte del mismo producto, no de un SaaS genérico.
>
> Fuente: épica #72. Implementado por primera vez en la issue #96
> (`lib/design/`, `components/ui/`, `layout/AppLayout`, ruta `/design-system`).

---

# 1. Principios de diseño

La aplicación debe transmitir cinco valores del club:

- Institucional
- Deportiva
- Clara
- Cercana
- Competitiva

La jerarquía visual se consigue mediante tipografía, espacio y líneas.
Nunca mediante exceso de tarjetas, sombras o colores.

---

# 2. Dirección visual

Inspiración:

- Federación deportiva
- The Athletic
- Nike Training
- Cartelería editorial

La interfaz debe sentirse como una herramienta oficial del club.

Características:

- Mucho espacio en blanco
- Bordes visibles
- Cabeceras potentes
- Tipografía condensada en títulos
- Color usado con intención

---

# 3. Paleta cromática

## Colores principales

Verde Club
#0F5A2A

Verde Lima
#8CC63F

Amarillo Competición
#F2C230

Negro Editorial
#111111

Marfil
#F5F5F0

## Neutros

Texto secundario
#555555

Línea
#D8D5CF

Superficie
#FFFFFF

## Estados

Éxito
#2E7D32

Advertencia
#F2C230

Error
#D64545

Información
#2563EB

Fuente única de verdad: `lib/design/colors.ts`. Los mismos valores están
declarados en `@theme` (`app/globals.css`) para generar las utilidades de
Tailwind (`bg-club`, `text-club`, `bg-marfil`, etc.). Si cambia un valor,
cambia en ambos sitios.

---

# 4. Tipografía

## Títulos

Anton u Oswald

Peso:
700–800

Siempre en mayúsculas.

Ejemplo:

CUADRANTE

EQUIPOS

ENTRENAMIENTO

**Decisión de implementación (issue #96):** se usa **Oswald**, ya integrada
en el proyecto (`--font-oswald`, `app/layout.tsx`). La migración a Anton se
evalúa por separado en la tech debt #201 — hasta que se resuelva, todo el
sistema de diseño usa Oswald.

## Texto

Inter

Pesos:

400 Regular

500 Medium

600 Semibold

Escala:

H1 42

H2 32

H3 24

Body 16

Small 13

Caption 11

Nunca utilizar tres tipografías distintas.

---

# 5. Espaciado

Sistema de 8 px.

4
8
12
16
24
32
40
48
64

No usar valores arbitrarios. Coincide con la escala por defecto de Tailwind
(múltiplos de 4px) — no hace falta redefinirla en `@theme`.

---

# 6. Bordes y radios

Radio base:
8 px (`rounded-lg` en Tailwind v4)

Radio pequeño:
4 px (`rounded`)

Nunca usar 16, 20 o 24 px.

Bordes:

1 px sólido #D8D5CF

Las sombras están desactivadas por defecto.

Solo pueden existir en:

- diálogos modales
- menús flotantes
- popovers

Y siempre muy sutiles.

Componente: `components/ui/Modal.tsx` (issue #203) — diálogo centrado,
cierra con Escape o clic fuera. Usado por `BotonCancelarCuadrante` y
`BotonDeshacerCuadrante` para el selector de motivo, en vez de expandirlo
inline (no cabía en una tarjeta de cuadrante estrecha).

---

# 7. Layout

Fondo global:
#F5F5F0

Las pantallas se estructuran en tres zonas:

1. Cabecera verde institucional
2. Navegación horizontal
3. Contenido blanco o marfil

Evitar tarjetas flotando sobre fondos grises.

Componente: `layout/AppLayout`.

---

# 8. Cabecera

Altura aproximada: 72 px

Incluye:

- Escudo
- Nombre del club
- Usuario
- Notificaciones

Fondo verde oscuro.

Nunca usar degradados.

Componente: `components/ui/AppHeader`. El icono de notificaciones solo se
muestra si el llamador pasa un manejador real — no existe todavía ninguna
funcionalidad de notificaciones en la aplicación (ver `docs/CURRENT_STATE.md`).

---

# 9. Navegación

Horizontal bajo la cabecera.

Tabs con:

- texto negro
- indicador inferior verde

Sin píldoras.

Correcto:

CUADRANTE | ENTRENAMIENTOS | EQUIPOS

Incorrecto:

[ Cuadrante ]

Componente: `components/ui/TopTabs`. Solo se usa en las pantallas de
Entrenador — el panel de Administrador mantiene su navegación lateral
(sidebar), ya existente antes de esta épica y confirmada como parte del
alcance del rediseño (ver la épica #72). Incluye un tab "Inicio" (issue
#203, comprobación manual: no había forma de volver al `/entrenador` de
antes de entrar en Cuadrante/Entrenamiento puntual/Incidencia — `AppHeader`,
a diferencia de la cabecera anterior, no enlaza el escudo a ningún sitio).
El tab activo es el de **href más largo** que encaje con la ruta actual,
no el primero que haga match por orden de aparición — si no, un tab raíz
como `/entrenador` se marcaría activo también en `/entrenador/cuadrante`,
que también empieza por `/entrenador/`.

---

# 10. Tarjetas de entrenamiento

Una tarjeta representa un entrenamiento.

**Decisión de implementación (issue #203, sobre `public/NuevoCuadrante.png`):**
posicionada por `WeekGridDesktop`/`WeekGridMobile` sobre el eje horario real
(no agrupada por pabellón), la tarjeta muestra **siempre** hora de inicio,
equipo y pabellón/pista — recortados con "…" si el carril es muy estrecho
(varios entrenamientos a la vez), nunca ocultos del todo: un hueco vacío en
el cuadrante debe significar que no hay entrenamiento, no que el texto
de una tarjeta real haya desaparecido (issue #203, comprobación manual —
una primera versión reducía la tarjeta a solo un icono en cuanto
coincidía con otra, y eso dejaba la mayoría del cuadrante sin texto
visible: en un club real, que varios pabellones entrenen a la vez en
franja punta es lo habitual, no la excepción). El detalle **completo**
(horario desde–hasta, equipo, pabellón/pista, entrenador, motivo de
cancelación) aparece en un popover aparte, no solo el entrenador (issue
#203, comprobación manual: con varias tarjetas compartiendo franja, la
cara de cada una puede quedar tan recortada que ese popover es la única
forma de leerla entera — no basta con quién la dirige), al pasar el ratón
**o** al pulsar/tocar (hover y click a la vez: el hover no existe en
móvil, así que ambos mecanismos tienen que funcionar). La
única acción visible es cancelar/deshacer (o borrar, en Admin, para los
puntuales), como icono (nunca texto: no cabe cuando varias tarjetas
comparten franja horaria) que abre `components/ui/Modal.tsx` para elegir
el motivo. El icono de cancelar es `Trash2` (issue #204, revisión de UI de
Inicio del Entrenador) — antes era `X`; ver la tabla de iconografía de
CLAUDE.md. Un rayo relleno junto a la hora marca los entrenamientos
puntuales — también icono y no texto, por el mismo motivo, y porque con
la mayoría de entrenamientos planificados, la palabra "Puntual" dejaba de
notarse entre el resto del texto de la tarjeta (issue #203, comprobación
manual). Siempre en `text-ink` (nunca un color de categoría): con 4
fondos de tarjeta distintos posibles, cualquier color fijo coincide con
alguno de ellos tarde o temprano y el rayo se pierde sobre su propio
fondo — `ink` es el único tono que contrasta con los 4 a la vez.

Cuando dos o más entrenamientos coinciden en el tiempo (ver
`lib/calcularCarrilesEventos.ts`, usado por `components/ui/DiaColumnaCuadrante.tsx`
en el §11), las tarjetas se reparten en carriles y **nunca se superponen** — ninguna
tarjeta fuerza un ancho mínimo por encima de lo que le toca; si no cabe el
texto entero, se recorta con "…", no se agranda por encima de su vecina.
El ancho de cada tarjeta no es "1 entre el total de carriles del grupo" a
secas: se expande hacia la derecha mientras los carriles siguientes sigan
libres durante todo su propio intervalo (issue #203, comprobación manual:
un evento que solapa de refilón dos franjas por lo demás independientes —
p. ej. uno de 20:30 a 22:15 que roza tanto un tramo tranquilo de 17:00 a
21:00 como uno muy cargado a partir de las 22:00 — las fusiona en un
mismo grupo conectado; sin esta expansión, TODAS las tarjetas del grupo
heredarían el ancho estrecho del tramo más cargado, aunque la mayoría no
coincida realmente con esa zona). No es perfecto — dentro de un mismo
grupo, dos tarjetas igual de "libres" pueden acabar con anchos distintos
según qué carril les tocara de entrada — pero nunca superpone nada, y
nunca deja una tarjeta más estrecha de lo que ya estaba. Radio de esquina
**pequeño** (4px, `rounded`), no el radio base de 8px de las demás
tarjetas de la aplicación — así lo pide el mockup de referencia.

El color de fondo identifica el **tipo de liga** (nunca la categoría) y
tiñe la tarjeta entera — excepción deliberada a la regla general de otras
tarjetas de la aplicación ("nunca colorear toda la tarjeta"), admitida
aquí porque el color es la única marca de pabellón/cancha una vez
fusionados sobre el eje horario; necesita su leyenda
(`components/cuadrante/LeyendaTiposLiga.tsx`) para que el código de color
se entienda sin memorizarlo. El fondo debe quedar **opaco** — nunca un
`bg-*/N` de Tailwind (alfa por definición): se vería la cuadrícula del
cuadrante por detrás. Se construye con `color-mix()` contra
`--color-surface` (ver `coloresTipoLiga()` en
`lib/clasificacionEquipos.ts`), aplicado por `style`, no por clase. Con
solo 4 tipos de liga, se usan los 4 tonos de la paleta que de verdad se
distinguen entre sí — azul (`info`), amarillo (`competicion`), rojo
(`danger`) y un neutro oscuro (`ink`) — nunca dos verdes entre sí (`club` y
`lima` quedan casi iguales una vez aclarados a fondo de tarjeta) ni verde
en general (issue #203, comprobación manual: la cabecera y la marca de
toda la app ya son verdes, así que una tarjeta verde no destaca del resto
de la interfaz).

Nunca colorear la tarjeta por un dato que no tenga leyenda visible.

Componente `TrainingCard`: construido en la Fase 4.2 de la épica #72
(issue #203). Tiene estado propio (`'use client'`) por el hover/click del
popover del entrenador.

**Cuidado con `overflow-hidden` en la raíz de la tarjeta:** el popover del
entrenador es un hijo posicionado `absolute` (`top-full`, fuera de la caja
de la propia tarjeta) — un `overflow-hidden` en el contenedor raíz (puesto,
en su momento, pensando que hacía falta para el `truncate` del texto) se
lo traga entero: sigue en el DOM pero no se ve nunca, con o sin hover
(issue #203, comprobación manual). `truncate` no necesita que el
contenedor tenga `overflow-hidden` — cada línea (`<p className="truncate">`)
ya lo lleva puesto por su cuenta.

**Decisión de implementación (issue #204, Inicio del Entrenador — Fase 4.3):**
`app/entrenador` (la pantalla "Hoy") reutiliza `TrainingCard` fuera del
cuadrante, sin eje horario ni carriles — cada tarjeta ocupa el ancho
completo de una lista vertical en vez de una franja estrecha, así que la
disposición interna cambia bastante respecto a Cuadrante. En lugar de crear
un componente nuevo, `TrainingCard` acepta una prop `disposicion`:
`"cuadrante"` (por defecto, sin cambios de comportamiento — Cuadrante no
pasa esta prop) o `"lista"`:

- Fondo blanco fijo (`bg-surface`) en vez del `colorFondo` teñido por tipo
  de liga — `colorFondo` se sigue aceptando como prop (Cuadrante la sigue
  usando) pero `"lista"` la ignora.
- Borde fino de 1px en los cuatro lados (`border-line`) más una franja
  lateral de 6px con el color de `colorBorde` (`border-l-[6px]`, en vez del
  `border-l-4` de Cuadrante) — mismo color por **tipo de liga**, no por
  categoría (ver más abajo).
- Padding de 12px (`p-3`) y separador vertical (`bg-line`, 1px de ancho,
  56px de alto, centrado con `self-center` dentro de la fila) entre la
  columna de hora y el contenido — es una línea real, no espacio en
  blanco.
- Columna izquierda de ancho fijo (72px) con hora de inicio y fin en
  vertical (4px de separación entre ambas), en `text-club` (verde
  institucional, no `text-ink`: es el segundo elemento más importante de
  la pantalla después del nombre del equipo), 18px, semibold.
- Columna derecha: equipo (`text-2xl` = 24px, bold, mayúsculas, una sola
  línea con `truncate` — el elemento dominante de la tarjeta), pabellón/
  pista (icono `MapPin`) y entrenador (icono `User`) siempre visibles —
  nunca recortados ni escondidos detrás del popover, que no existe en
  esta disposición: a diferencia de Cuadrante, aquí nunca hace falta
  recortar contenido, así que no hay nada que el popover necesite
  revelar. Icono en `text-ink` con `strokeWidth={2.5}` (más grueso que el
  trazo por defecto de lucide) y texto en `text-secondary`, 12px — el
  icono más oscuro que el texto que acompaña, para que destaque un poco
  más sin dejar de ser una línea secundaria.
- `estadoBadge` (un `StatusBadge` con `solido`, ver más abajo) en la
  esquina superior derecha, junto al nombre del equipo.
- `esPuntual` (rayo, 14px) y un `ChevronRight` (18px), en `text-club` — a
  diferencia de Cuadrante, donde ambos van en `text-ink` porque tienen que
  contrastar con 4 fondos de tarjeta posibles (ver más arriba); en
  `"lista"` el fondo es siempre blanco, así que no hace falta ese
  contraste universal. El `ChevronRight` no aparece si `cancelada` es
  `true` (esas tarjetas no están envueltas en un `next/link` en Inicio,
  así que no prometen una navegación que no existe).
- `contenidoExtra`: slot para badges secundarios propios de Inicio (sesión
  cedida/cubierta, "como segundo entrenador", entrenador temporal) entre la
  línea de entrenador y `acciones`.
- `motivoCancelacion`, si `cancelada`, se muestra directamente en la cara
  (sin popover que lo revele).
- `acciones`: `BotonCancelarCuadrante` (icono `Trash2`, no `X` — ver la
  tabla de iconografía de CLAUDE.md) o `BotonDeshacerCancelacion` si la
  sesión ya está cancelada.

Las tarjetas de la lista van separadas 12px entre sí (`space-y-3` en
`app/entrenador/page.tsx`), igual que el resto de listas de tarjetas de la
aplicación.

`StatusBadge` gana una prop `solido` (fondo opaco — `bg-success`/
`bg-competicion`/etc., más un punto blanco solo para el tono `exito` — en
vez del fondo suave por defecto al 10-20%, y con esquinas `rounded-full` en
vez del `rounded` de 4px habitual) que solo usa Inicio del Entrenador; el
resto de usos existentes (el "Hoy" de Cuadrante, el showcase de
`/design-system`, el listado de `admin/cuadrante/importar`) no la pasan y
siguen con el fondo suave y esquinas de 4px de siempre.

`PageHeader` gana dos props: `contenidoInferior` (contenido opcional bajo
`subtitulo`, todavía dentro del bloque con el borde inferior) — la usa
Inicio del Entrenador para la fecha completa del día (icono `CalendarDays`
de 16px + fecha en español, ambos en `text-club`), de forma que el
separador quede después de la fecha, no entre el subtítulo y la fecha — e
`icono` (a la izquierda del título, centrado con el bloque título+subtítulo
vía `items-center`; Inicio del Entrenador pasa un `CalendarDays` de 44px en
verde) y `tamanoTitulo` (`'h2'` por defecto, 32px, sin cambios para el
resto de páginas; `'h1'`, 42px — el token H1 de la escala tipográfica de
docs/DESIGN.md §4 — para Inicio del Entrenador, que lo necesita más grande
que el resto; el subtítulo no cambia de tamaño ni color según
`tamanoTitulo`, sigue siendo `text-sm text-text-secondary` en los dos
casos).

El color lateral sigue siendo por **tipo de liga** (`coloresTipoLiga()`), el
mismo criterio que Cuadrante — no por categoría del equipo, pese a que
tanto una versión anterior del criterio de aceptación de la #204 como una
revisión posterior de la implementación pedían colorear por categoría
(confirmado dos veces con el usuario: es el mismo dato que ya usa el
cuadrante, ADS/Federada/Nacional/Adultos — no Infantil/Cadete/Juvenil).
Inicio no repite `LeyendaTiposLiga.tsx`: es el mismo código de color que el
entrenador ya usa a diario en Cuadrante, y añadir la leyenda aquí sería
exactamente la "información secundaria que distrae" que pide evitar la
#204 — a diferencia de Cuadrante, donde el color es la única marca de
pabellón/cancha tras fusionar tarjetas sobre el eje horario.

**Nunca forzar una altura mínima por encima de la franja horaria real —
ni en la caja de `components/ui/DiaColumnaCuadrante.tsx` ni en la propia
tarjeta:** hubo dos intentos de esto, los dos con el mismo fallo. Primero un
`Math.max(alto, mínimo)` en la caja que posiciona cada tarjeta dentro de
`DiaColumnaCuadrante`; después, al quitarlo, un `min-height` en la propia
`TrainingCard` (compensado con `h-full`) para que seguirse viendo legible
en franjas cortas. Ambos inflan la altura por encima de la duración real
sin mover el `top`, así que se comen el hueco (o llegan a superponerse)
con el entrenamiento siguiente — y no hace falta que la franja sea "muy"
corta para notarlo: una de 60 minutos ya basta (issue #203, comprobación
manual: un ADS seguido de un Federado sin separación entre ellos —
nada que ver con el color, era cuestión de duración). `TrainingCard` usa
`h-full` a secas, sin ningún mínimo — la altura de la tarjeta es siempre
exactamente la de su franja, nunca más. La legibilidad en franjas cortas
se consigue ajustando el contenido (`p-1.5`, `leading-tight`, sin `gap`
entre líneas), no reservándole más espacio del que tiene.

**Entrenador necesita más alto que Admin para la misma tarjeta:** Admin
solo pasa `acciones` en los puntuales (`BotonBorrarPuntual`) — nunca en un
planificado; Entrenador pasa `acciones` (cancelar/deshacer/candado) en
prácticamente cualquier entrenamiento propio, planificado o puntual. Esa
fila de más es exactamente lo que puede hacer que una franja ajustada
encaje en Admin y no en Entrenador para el mismo entrenamiento real
(issue #203, comprobación manual) — no es que la vista de Entrenador
tenga ningún error de CSS propio, es que de verdad necesita más alto.

---

# 11. Cuadrante semanal

Debe parecer una agenda deportiva.

Reglas:

- cuadrícula visible (columnas = días de la semana)
- líneas finas
- categorías por color suave
- fines de semana diferenciados con trama ligera

**Decisión de implementación (issue #203, sobre `public/NuevoCuadrante.png`):**
eje horario real y compartido por toda la semana (columna de horas a la
izquierda, común a los 7 días) — no una fila por pabellón. El eje es fijo,
16:30–01:00 (por la mañana no hay entrenamientos), no calculado a partir
de los datos. Dentro de cada columna de día, los entrenamientos se
posicionan por su hora real: un hueco sin entrenamientos se ve como
espacio vacío en su franja horaria. Cuando dos entrenamientos coinciden
total o parcialmente en el tiempo — sean del mismo pabellón (distinta
cancha) o de pabellones distintos — se reparten en carriles verticales
lado a lado dentro de esa misma columna de día, igual que en la vista de
día de un calendario de eventos (`lib/calcularCarrilesEventos.ts`) — ver
§10 para cómo evita TrainingCard superponerse con su vecina sin dejar de
mostrar texto.

Sábado y domingo se ocultan por defecto (no hay entrenamientos en fin de
semana) — un check "Mostrar partidos" en el filtro los revela, pensado
para cuando los partidos (fuera de alcance del #203, ver
`docs/TODO.md`) empiecen a aparecer también en este cuadrante.

Filtros de Pabellón, Cancha y Entrenador, más el check "Mostrar partidos"
(`components/cuadrante/FiltrosCuadrante.tsx`): se aplican al momento con
cada cambio, sin botón "Filtrar" (issue #203, comprobación manual).
Pabellón y Cancha van encadenados: con un pabellón elegido, Cancha solo
ofrece las suyas (no las de todo el club); elegir un pabellón distinto
limpia la cancha elegida, para no dejar un filtro imposible (cancha de un
pabellón distinto al elegido) que devolvería el cuadrante vacío sin
explicación.

No usar bloques muy saturados.

Componente `WeekGridDesktop` (renombrado de `GridCalendar` en la issue
#219): construido en la Fase 4.2 de la épica #72 (issue #203). Es el único
CSS específico permitido fuera de `components/ui`.

**Vista móvil (issue #219, Fase 4.2b):** por debajo del breakpoint `md`
(mismo que ya usa `layout/AppLayout.tsx`), `app/entrenador/cuadrante` no
reproduce la cuadrícula de 7 columnas — no cabe sin scroll horizontal ni
zoom. En su lugar, `WeekGridMobile` muestra **un único día** a pantalla
completa, con la misma franja horaria fija (16:30–01:00) a la izquierda que
la vista de escritorio, compartida vía `lib/ejeHorarioCuadrante.ts` para
que ambas usen exactamente el mismo eje. El cambio de día es mediante
flechas o swipe horizontal (umbral 40px, sin librería — solo se compara la
posición táctil de inicio y fin), siempre dentro de los días de la semana
ya cargada: no cruza a la semana anterior/siguiente, eso lo sigue haciendo
`WeekSelector` por encima. Empieza mostrando el día de hoy si está entre
los días recibidos (semana actual), si no el primero. Cada día sin
entrenamientos usa el mismo "Sin entrenamientos." de escritorio — nunca una
columna vacía sin explicación (criterio de aceptación de la #219).
`WeekGrid` (el contenedor que decide qué mostrar) monta `WeekGridDesktop` y
`WeekGridMobile` a la vez, uno oculto por CSS (`hidden md:block`/`md:hidden`)
según el ancho — nunca por JS (`matchMedia`): el servidor no conoce el
viewport, así que decidir por JS parpadearía al hidratar. Ambos reciben
exactamente los mismos `dias`, calculados una sola vez por la página
(desktop y móvil comparten fuente de datos). Solo `app/entrenador/cuadrante`
usa `WeekGrid` — `app/admin/cuadrante` sigue usando `WeekGridDesktop`
directamente, sin vista móvil, fuera de alcance de la #219 (panel de
administración).

`components/ui/DiaColumnaCuadrante.tsx` concentra la lógica de un día
(líneas de hora + reparto en carriles) para que `WeekGridDesktop` (7
columnas) y `WeekGridMobile` (1 columna) no la dupliquen.

---

# 12. Tablas administrativas

Las tablas son el componente principal del administrador.

Cabecera:

Fondo marfil

Texto 12 px semibold

Filas:

44–52 px

Hover muy suave

Acciones alineadas a la derecha.

No convertir tablas en tarjetas.

Componente `DataTable`: construido en la issue #276 (épica #24,
F-005.1 · Módulo Personas), no en la Fase 4.5 de la épica #72
(issue #206) como se planeó originalmente — ver detalle en §20.13.

---

# 13. Formularios

Label encima del campo.

Espaciado:

8 px

Estados:

Normal → borde gris

Focus → borde verde

Error → borde rojo

Helper → gris

Nunca usar sombras interiores.

Componente: `components/ui/FormField`.

---

# 14. Botones

## Primario

Fondo verde

Texto blanco

Altura 44 px

Radio 8

## Acción

Fondo amarillo

Texto negro

Para:

Crear entrenamiento

Nuevo equipo

Guardar

## Secundario

Blanco

Borde gris

Texto negro

## Texto

Sin borde.

**Decisión de implementación (issue #226, mockups `CrearEntrenoPuntual_*`):**
el botón "Crear entrenamiento" de la pantalla de entrenamiento puntual usa el
botón Primario (verde/blanco), no Acción (amarillo/negro) como dice la regla
general de esta sección — el mockup aprobado lo muestra en verde, y la propia
issue da prioridad a la imagen sobre cualquier interpretación del Design
System. La lista "Para: Crear entrenamiento / Nuevo equipo / Guardar" de
Acción sigue aplicando al resto de pantallas que no tengan mockup propio que
la contradiga.

Color verde.

Componentes: `components/ui/PrimaryButton` (con `tono="club"` para el
primario y `tono="accion"` para el amarillo) y
`components/ui/SecondaryButton`. El botón "Texto" no se ha construido
todavía — ninguna pantalla lo necesita aún; se añade cuando haga falta
(no crear variantes sin uso real).

**Cuidado al pasar `className` a estos dos:** llevan su propio `h-11`
incluido en la cadena de clases del componente. Como Tailwind genera el
CSS en un orden fijo (no en el orden en que aparecen las clases en el
JSX), un `className="h-9 ..."` pasado desde fuera no gana esa pugna de
forma fiable — el botón se queda en 44px aunque el className "parezca"
llevar la última palabra. Si de verdad hace falta otra altura, no lo
intentes por `className`: escribe un `<button>` a mano con la altura que
toque (issue #203, comprobación manual: así acabó el "OK" de
`BotonCancelarCuadrante` midiendo 36px mientras su "Volver" —
`SecondaryButton` — se quedaba en 44px).

---

# 15. Badges

Pequeños y funcionales.

Federado → Azul

Pendiente → Amarillo

Cancelado → Rojo claro

Planificado → Gris

Nunca usar badges decorativos.

Componente: `components/ui/StatusBadge`, con `tono` explícito — no traduce
el texto del estado de negocio al color por su cuenta, para no acoplarlo a
ningún vocabulario de dominio.

---

# 16. Iconografía

Lucide únicamente (`lucide-react`).

Tamaño habitual:

18–20 px

Los iconos acompañan acciones.

Nunca repetir un icono delante de todos los títulos.

## 16.1 Iconografía de acciones

La iconografía forma parte del lenguaje visual de la aplicación. Cada acción debe utilizar siempre el mismo icono y color para que el usuario no tenga que reinterpretar su significado entre pantallas.

| Acción | Icono Lucide | Color | Uso |
|---------|--------------|-------|-----|
| Abrir / Entrar | `ChevronRight` | Verde institucional | Acceder a una pantalla o sesión |
| Entrenamiento puntual | `Zap` | Verde institucional | Identificar entrenamientos extraordinarios |
| Cancelar entrenamiento | `Trash2` | Rojo destructivo | Cancelación rápida desde tarjetas y sesión |
| Reasignar | `ArrowRight` | Verde institucional | Cambiar el entrenador asignado |
| Reportar incidencia | `TriangleAlert` | Azul informativo (punto de entrada) / Verde institucional (pantalla propia) | Informar de un problema |
| Enviar incidencia general | `Send` | Blanco (sobre botón verde) | Confirmar el envío del formulario de incidencia general |
| Calendario | `CalendarDays` | Verde institucional | Cabeceras de páginas relacionadas con fechas |
| Ubicación | `MapPin` | Gris oscuro | Pabellón y pista |
| Entrenador | `User` | Gris oscuro | Entrenador responsable |
| Equipo | `VolleyballIcon` | Verde institucional | Cabecera de la sesión de entrenamiento |
| Editar | `Pencil` | Gris secundario | Fila de `DataTable` — abre el modal de edición |
| Restablecer contraseña | `KeyRound` | Gris secundario | Fila de `DataTable` — envía el enlace de restablecimiento |
| Activar / Desactivar | `Trash2` / `RotateCcw` | Rojo destructivo / Verde éxito | Fila de `DataTable` — alterna `usuarios.activo`; mismo `Trash2` que "Cancelar entrenamiento" (acción destructiva reversible por el propio icono `RotateCcw`, no un segundo `Trash2`) |

### Reglas

- No sustituir estos iconos por variantes equivalentes.
- No utilizar emojis.
- Los iconos de acción no llevan fondo ni contenedor.
- `Trash2` es la única representación visual de una acción destructiva.
- `ChevronRight` es la única representación de navegación hacia una pantalla.
- `Zap` solo aparece cuando `isPuntual === true`.

**Decisión de implementación (issue #225, mockups `ReportarIncidencia*`):**
`TriangleAlert` cambia de color según la pantalla, confirmado con el
usuario — no es una excepción a la regla de "mismo icono, mismo color en
todas partes", sino que el color depende de si el icono actúa como **punto
de entrada** a la acción (`ActionRow` en la Sesión de entrenamiento,
`text-info`, ya implementado en la #224) o como **cabecera de la propia
pantalla** de `IncidentForm` (`text-club`, verde, los 4 mockups de la #225).
El icono del botón "Enviar incidencia" también difiere por mockup pese a
ser la misma acción: `TriangleAlert` en `mode="training"`, `Send` en
`mode="general"` — ambos confirmados como criterio de aceptación aprobado,
no una inconsistencia a corregir.

---

# 17. Imágenes

Fotografía real del club.

Uso exclusivo en:

- Login
- Portada
- Vacíos de contenido

Aplicar overlay verde oscuro al 65–75%.

Nunca usar ilustraciones de IA.

**Implementado en la Fase 4.1 (issue #202):** `layout/AuthLayout.tsx` usa
`public/login-hero.png` (foto real de jugadoras/jugadores del club, aportada
como adjunto en la issue #202) como fondo del panel foto de login,
recuperación, restablecimiento y aceptación de invitación, con overlay
`bg-club/70`. Si ese archivo no existe en `public/`, el panel cae a
`bg-club` sólido (sin icono de imagen rota) — no depende de una imagen
genérica ni generada por IA.

---

# 18. Lo que NO debemos hacer

❌ rounded-2xl

❌ shadow-xl

❌ bg-green-50

❌ tarjetas dentro de tarjetas

❌ degradados

❌ glassmorphism

❌ iconos decorativos

❌ píldoras de navegación

❌ saturar con verde

---

# 19. Regla de oro

La información importante destaca por:

1. Tamaño tipográfico
2. Peso
3. Espacio
4. Líneas
5. Color

Nunca por añadir otra tarjeta.

---

# 20. Componentes canónicos

Estos componentes constituyen la identidad visual de la aplicación.

Su composición es **obligatoria** y no debe reinterpretarse entre pantallas.

Cualquier nueva pantalla debe reutilizarlos o ampliarlos mediante `props`; nunca crear variantes visuales que alteren su anatomía.

---

## 20.1 PageHeader

Cabecera estándar de las pantallas del entrenador.

### Anatomía

- Icono Lucide a la izquierda (`CalendarDays` por defecto).
- Título en **Oswald**, mayúsculas.
- Subtítulo en Inter.
- Fecha opcional debajo del subtítulo.
- Separador horizontal inferior de 1 px.

### Jerarquía

1. Icono
2. Título
3. Subtítulo
4. Fecha

---

## 20.2 TrainingCard (Lista)

Componente oficial utilizado en la pantalla **Hoy**.

### Anatomía obligatoria

| Zona | Regla |
|-------|-------|
| Fondo | Blanco |
| Borde | 1 px gris |
| Radio | 8 px |
| Franja lateral | 6 px según tipo de liga |
| Columna horas | 72 px fijos |
| Separador | Línea vertical gris |
| Equipo | Oswald, mayúsculas |
| Estado | Badge superior derecho |
| Datos | MapPin + User |
| Acciones | Trash2 · Zap · ChevronRight |

### Orden del contenido

1. Hora inicio
2. Hora fin
3. Equipo
4. Pabellón · Pista
5. Entrenador
6. Acciones

### Reglas

- Nunca colorear el fondo completo.
- El color identifica el **tipo de liga**, no la categoría.
- `Zap` solo aparece cuando `isPuntual === true`.
- `ChevronRight` es siempre verde institucional.
- `Trash2` representa la cancelación del entrenamiento.

---

## 20.3 StatusBadge

Indicador oficial de estado.

### Variantes

| Estado | Color |
|----------|--------|
| En curso | Verde |
| Pendiente | Amarillo |
| Cancelado | Rojo claro |
| Planificado | Gris |

### Reglas

- Forma de píldora.
- Altura aproximada de 20 px.
- Nunca utilizar badges decorativos.

---

## 20.4 FormField

Campo estándar de formulario.

### Estructura

1. Label encima.
2. Campo.
3. Helper o error debajo (opcional).

### Estados

- Normal
- Focus (verde)
- Error (rojo)
- Disabled

### Reglas

- Fondo blanco.
- Borde gris de 1 px.
- Radio de 6–8 px.

---

## 20.5 ActionRow

Fila de acciones secundarias.

Utilizada en la sesión de entrenamiento.

### Componentes

- Reasignar (`ArrowRight`)
- Reportar incidencia (`TriangleAlert`)

### Reglas

- Ambos botones tienen exactamente el mismo peso visual.
- Fondo blanco.
- Borde del color de la acción.
- Nunca convertirlos en botones primarios.

---

## 20.6 CounterField

Contador oficial para balones.

### Estructura

- Título.
- Botón menos.
- Valor.
- Botón más.

### Regla funcional

Los cambios permanecen **en memoria** y únicamente se guardan al pulsar **Finalizar entrenamiento**.

Nunca guardar automáticamente.

---

## 20.7 PrimaryActionArea

Zona inferior de acciones.

### Orden

1. Botón principal verde.
2. Acción destructiva secundaria.

### Ejemplo

- Finalizar entrenamiento
- Cancelar entrenamiento

### Reglas

- El botón principal utiliza el icono **Stop (Square)**.
- La acción destructiva utiliza `Trash2`.
- Nunca invertir la jerarquía.

---

## 20.8 IncidentForm

Formulario canónico de incidencias.

### Modos

#### Training

Mostrar:

- Equipo
- Pabellón
- Pista
- Entrenador

No mostrar selector de pabellón.

#### General

Mostrar:

- Selector de pabellón

No mostrar información de equipo.

### Campos comunes

- Tipo de incidencia
- Descripción
- Fotografía (opcional)
- Botón Enviar incidencia

Ambos modos deben reutilizar el mismo componente `IncidentForm`.

**Decisión de implementación (issue #225):** `components/ui/IncidentForm.tsx`
contiene la tarjeta completa (cabecera con `PageHeader`, banda de equipo en
`mode="training"`, campos y botón), no solo los campos — así lo componen los
4 mockups, con título+banda dentro de la misma tarjeta blanca.
`app/entrenador/incidencia/nueva/FormularioIncidencia.tsx` se queda solo con
la orquestación (`searchParams`, llamadas a `actions.ts`, enlace "Volver a…"
fuera de la tarjeta, pantalla de confirmación tras enviar).

El subtítulo de `PageHeader` ("Desde el entrenamiento de hoy") solo aparece
en `mode="training"` — `mode="general"` no lleva subtítulo (comprobación
manual sobre el mockup: sobraba, "Reportar incidencia" ya es suficiente
título). Al no pasar `subtitulo`, el bloque de título vuelve a tener una
sola línea y el `flex items-center` de `PageHeader` centra el icono contra
esa única línea — no hace falta ningún ajuste aparte para que icono y
título queden alineados.

La banda de `mode="training"` (equipo, `MapPin` + pabellón/pista, `User` +
entrenador, fondo `bg-club/10`) necesita el nombre del entrenador, que
`cargarContextoIncidencia()` no seleccionaba todavía — se amplía su query con
el mismo patrón de `left join perfiles` que ya usa
`app/entrenador/sesion/[id]/page.tsx` (`entrenador_real_id` con fallback a
`entrenador_asignado_id`; `entrenador_id` directo en partidos). Cambio mínimo
de una consulta ya existente, no una Server Action nueva.

El selector de "Cancha" (opcional, solo si el pabellón elegido tiene más de
una) no aparece en el mockup de `mode="general"` pero se mantiene — es
comportamiento ya existente antes del rediseño, fuera del alcance visual de
la #225 (confirmado con el usuario).

---

## 20.9 TrainingSessionHeader

Cabecera canónica de la **Sesión de entrenamiento**.

Este componente es exclusivo de la pantalla de entrenamiento activo y **no reutiliza `TrainingCard`**, ya que su anatomía y jerarquía visual son diferentes.

### Anatomía obligatoria

| Zona | Regla |
|------|-------|
| Fondo | Blanco |
| Borde | Ninguno (lo aporta la tarjeta contenedora) |
| Fecha | Inter 14 px · Color secundario |
| Balón | `VolleyballIcon` 40 px · Verde institucional |
| Separación | 12 px entre balón y nombre del equipo |
| Equipo | Oswald · Mayúsculas · Elemento principal |
| Ubicación | `MapPin` + Pabellón · Pista |
| Entrenador | `User` + Entrenador principal |
| Estado | `StatusBadge` alineado con el nombre del equipo |

### Distribución

Dos columnas.

**Columna izquierda**

1. Fecha y hora ("Hoy, 17:00")
2. Fila con `VolleyballIcon` + nombre del equipo
3. Pabellón · Pista
4. Entrenador principal

**Columna derecha**

- `StatusBadge` ("En curso"), alineado verticalmente con el nombre del equipo.

### Iconografía

| Elemento | Icono |
|----------|-------|
| Equipo | `VolleyballIcon` |
| Ubicación | `MapPin` |
| Entrenador | `User` |

`VolleyballIcon` es un componente propio del proyecto y constituye la única excepción a la librería Lucide. Su geometría procede del archivo institucional `public/Mocks/BalonVoley.svg`.

### Reglas

- No mostrar columna de horas.
- No mostrar franja lateral de color.
- No incluir `ChevronRight`.
- No incluir acciones.
- El nombre del equipo es el elemento con mayor peso visual del encabezado.
- La fecha siempre aparece encima del nombre del equipo.
- El `StatusBadge` nunca se alinea con la fecha, sino con el nombre del equipo.
- `MapPin` y `User` utilizan `strokeWidth={2.5}`.

### Uso

Se utiliza únicamente en la pantalla **Sesión de entrenamiento**.

No debe emplearse en la pantalla **Hoy** ni en el **Cuadrante**, donde el componente oficial continúa siendo `TrainingCard`.

---

## 20.10 AdminPageHeader

Cabecera de las pantallas de listado del Administrador — construida en la
issue #276 (épica #24, F-005.1 · Módulo Personas), mockup
`F051_Personas_*.png`. Envuelve `PageHeader` (§20.1): título, subtítulo y
borde inferior son los mismos, con el buscador y el botón de alta
contextual pasados como `acciones`.

### Anatomía

- Título (Oswald, mayúsculas) + subtítulo, igual que `PageHeader`.
- Buscador con icono `Search`, placeholder contextual según la pantalla
  (p. ej. "Buscar entrenador…").
- Botón de alta contextual (tono `accion`, amarillo — DESIGN.md §14):
  etiqueta según el contexto ("+ Nuevo entrenador"/"+ Nuevo deportista"/
  "+ Nueva familia").

### Reglas

- Sin desplegable de "Estado" en la cabecera, pese a que el mockup lo
  muestra en desktop/tablet junto al buscador (decisión confirmada con el
  usuario en la issue #276): el único filtro de Estado vive en
  `FilterBar`, para no tener dos controles gobernando el mismo filtro.

---

## 20.11 SegmentTabs

Control segmentado tipo píldora — issue #276, mockup
`F055_SegmentTabs.png`. Cambia estado local dentro de la misma pantalla
(p. ej. las pestañas Entrenadores/Deportistas/Familias de
`/admin/personas`), a diferencia de `TopTabs` (§9), que navega por `href`.

### Reglas

- Pestaña activa: fondo verde institucional sólido, texto blanco.
- Pestañas inactivas: fondo blanco, borde gris, texto secundario.
- Forma de píldora (`rounded-full`), nunca el indicador inferior de
  `TopTabs`.

---

## 20.12 FilterBar

Barra de filtros por pestaña — issue #276, mockup `F055_FilterBar.png` /
`F051_Personas_*.png`. Cada pantalla decide sus propios filtros (columnas
distintas por pestaña, ver la propia issue #276): Entrenadores y Familias
usan Equipo/Temporada/Estado; Deportistas usa Temporada/Categoría/Equipo/
Estado.

### Anatomía

- Un `<select>` por filtro, con su etiqueta encima.
- Contador de resultados a la derecha ("N resultados").

### Reglas

- Cada cambio se aplica al momento, sin botón "Filtrar" (mismo criterio
  que `FiltrosCuadrante`, §11).
- No incluye "Ordenar por" ni "Limpiar filtros" salvo que una pantalla
  concreta los necesite de verdad — el mockup de componente (F055) los
  muestra como variante posible, no como parte obligatoria.

---

## 20.13 DataTable

Tabla administrativa — issue #276 (primera implementación; referencia
para las Fases 4.5/4.6 de la épica #72, issues #206/#207), mockup
`F055_DataTable.png`. Ver también DESIGN.md §12.

### Anatomía

| Zona | Regla |
|-------|-------|
| Cabecera | Fondo marfil, texto 12px semibold, ordenable por columna (`ChevronUp`/`ChevronDown`/`ChevronsUpDown`) |
| Filas | 44–52px de alto, hover suave |
| Acciones | Alineadas a la derecha, iconos sin fondo ni contenedor |
| Paginación | Client-side, pie de tabla con página actual y flechas |
| Móvil (`md:hidden`) | Tarjetas (una por fila) en vez de tabla — nunca scroll horizontal de una tabla completa |

### Reglas

- Nunca convertir la tabla en tarjetas en desktop (§12).
- La vista de tarjetas móvil se monta a la vez que la tabla, oculta por
  CSS (`hidden md:table` / `md:hidden`) — mismo patrón que
  `WeekGridDesktop`/`WeekGridMobile` (§11) y `TopTabs`/`BottomNav` (§21):
  nunca decidir por `matchMedia` para no parpadear al hidratar.
- Ordenación y paginación son enteramente client-side — sin llamada a
  servidor; pensado para listados de escala de club, no miles de filas.

---

## 20.14 PersonHeader

Cabecera de ficha de persona (deportista, entrenador, etc.) — issue #282
(épica #24, F-005.5), mockup `F055_PersonHeader.png`. Solo implementa la
pestaña "Datos personales": Rendimiento/Entrenamientos/Material/
Documentación no tienen Feature que las respalde todavía y no se
renderizan, ni como placeholder.

### Anatomía obligatoria

| Zona | Regla |
|-------|-------|
| Foto | Círculo con iniciales de respaldo si no hay `foto`; botón `Camera` superpuesto solo si se pasa `onCambiarFoto` |
| Estado | `StatusBadge` (`exito`/`neutral` según `activo`) |
| Identidad | Nombre (Oswald, mayúsculas) + subtítulo ya compuesto por quien llama (categoría/edad, rol…) |
| Contacto | Teléfono (`Phone`, enlace `tel:`), email (`Mail`, enlace `mailto:`), dirección (`MapPin`, texto) |
| Información deportiva | Equipo (`VolleyballIcon`), fecha de nacimiento (`CalendarDays`), DNI (`FileText`) en columna central; dorsal (caja verde, `VolleyballIcon`) y posición (`Users`) en columna propia |
| Acciones | `Editar` (`Pencil`) y menú de opciones (`MoreHorizontal`), arriba a la derecha |

### Reglas

- Todos los campos de contacto e información deportiva son opcionales — una
  ficha de Entrenador o Familia no tiene dorsal ni posición, y reutiliza el
  mismo componente sin variantes.
- Fila "Equipo": si se pasa `equipoHref`, navega ahí con `ChevronRight`
  (mismo criterio que `TrainingCard#equipoHref`); sin `equipoHref` es texto
  plano, sin icono de navegación — no prometer un destino que no existe.
- Móvil: ninguna otra fila lleva `ChevronRight` (confirmado con el usuario)
  porque ninguna despliega ni navega a nada — el mockup lo dibuja en todas
  las filas, pero ese icono está reservado (CLAUDE.md) para "entrar en una
  pantalla o sesión", así que solo la fila que realmente navega (Equipo) lo
  lleva.
- Sin consumidor real todavía: ninguna ficha de Entrenador/Deportista/
  Familia existe aún (F-005.2/3/4), así que hoy solo se muestra con datos
  de prueba en `/design-system`.

---

# 21. Navegación responsive

La navegación principal depende del dispositivo, no de la pantalla.

## Desktop (≥ md)

Se utiliza siempre `TopTabs`.

Estructura:

AppHeader
TopTabs
Contenido

## Mobile (< md)

Se utiliza siempre `BottomNav`.

Estructura:

AppHeader
Contenido
BottomNav (fija)

TopTabs no debe renderizarse en móvil.

## Ámbito

| Módulo | Desktop | Mobile |
|---------|----------|---------|
| Entrenador | TopTabs | BottomNav |
| Jugador | TopTabs | BottomNav |
| Coordinador | TopTabs | BottomNav |
| Administrador | Sidebar | Sidebar |

La lógica de rutas es única.
Solo cambia la representación visual.

---

## Regla de implementación

Si una Historia de Usuario hace referencia a un componente canónico, Claude Code debe implementar exactamente esta composición.

No está permitido reinterpretar su disposición visual aunque se reutilicen los mismos datos.

---

# 21. Navegación responsive

La navegación principal depende del dispositivo, no de la pantalla.

## Desktop (≥ md)

Se utiliza siempre `TopTabs` (§9).

Estructura:

1. AppHeader
2. TopTabs
3. Contenido

## Mobile (< md)

Se utiliza siempre `BottomNav`.

Estructura:

1. AppHeader
2. Contenido
3. BottomNav (fija al borde inferior)

`TopTabs` no debe renderizarse en móvil.

## Ámbito

| Módulo | Desktop | Mobile |
|---------|----------|---------|
| Entrenador | TopTabs | BottomNav |
| Administrador | Sidebar | Sidebar |

La fila de Entrenador es la única implementada por ahora (issue #228). Los
módulos de Jugador y Familia (`app/jugador`, ver `docs/CURRENT_STATE.md`)
todavía no tienen navegación propia — una única pantalla sin tabs ni
sidebar — así que no forman parte de esta tabla hasta que la tengan.

La lógica de ruta activa es única (`lib/design/useHrefActivo.ts`, extraída
de la implementación original de `TopTabs`): el href más específico que
encaje con la ruta actual, no el primero que haga match por orden de
aparición. Solo cambia la representación visual — `TopTabs` y `BottomNav`
la reutilizan igual.

**Decisión de implementación (issue #228):** `BottomNav` no repite los 4
tabs de escritorio con las mismas etiquetas — usa un texto más corto por
columna (p. ej. "Entreno extra" en vez de "Entrenamiento puntual",
"Incidencias" en vez de "Incidencia general") para que ninguno se parta en
dos líneas en una columna de ~90px, pero apunta exactamente a las mismas 4
rutas que `TopTabs` ya usa en Entrenador — nunca rutas nuevas ni un menú
"Más" todavía (confirmado con el usuario: se añade cuando haya más
funcionalidades que agrupar en él, no antes). El icono de cada acceso
reutiliza el mismo icono ya asignado a esa acción en el resto de la app
(§16.1) — `Zap` para entrenamiento puntual, `TriangleAlert` para
incidencia — en vez de un icono genérico sin relación con la acción real
a la que apunta.

`layout/AppLayout.tsx` monta `TopTabs` y `BottomNav` a la vez cuando la
pantalla los necesita, uno oculto por CSS (`hidden md:block` /
`md:hidden`) según el ancho — igual que ya hace `WeekGrid` con
`WeekGridDesktop`/`WeekGridMobile` (§11) — nunca por JS (`matchMedia`): el
servidor no conoce el viewport, así que decidir por JS parpadearía al
hidratar. `sidebar` (Admin) sigue siendo excluyente con ambas: si se pasa
`sidebar`, ni `TopTabs` ni `BottomNav` se montan, aunque también se pase
`tabsMobile` por error.

Componente `components/ui/BottomNav.tsx`: fondo blanco, borde superior de
1px, 64px de alto, 4 columnas iguales, fija (`fixed bottom-0`), respeta
`env(safe-area-inset-bottom)`. Cada acceso: icono Lucide de 20px
(`strokeWidth={2.25}`) sobre el texto (Inter 11px medium, centrado).
Activo en verde institucional (`text-club`); inactivo en `text-secondary`.
Sin píldoras, sin fondo en el icono, sin sombras.