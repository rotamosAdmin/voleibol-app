# Patrocinadores

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Patrocinadores en el login (feature #813)

Mockup `docs/mockups/ads/Patrocinadores_Login.png`: los logotipos van en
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

---

## Patrocinadores en el pie (feature #815)

Opción «Footer en todas las pantallas» de
`docs/mockups/ads/Visualizacion_Patrocinadores.png` (y la «En modo móvil»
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

---

## Patrocinadores en la cabecera (feature #814)

Botón descrito en §AppHeader. La modal sigue el mockup
`docs/mockups/ads/Patrocinadores_Vista_Mobile.png`: `Modal` con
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

---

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
