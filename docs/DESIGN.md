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
el motivo. Un rayo relleno junto a la hora marca los entrenamientos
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

Componente `DataTable`: se construye en la Fase 4.5 de la épica #72
(issue #206), no en esta issue.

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
