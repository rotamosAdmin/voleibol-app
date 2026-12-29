# Entrenador (dashboard)

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Entrenador (épica #506)

Dashboard `app/entrenador/page.tsx` (issue #525), mockup
`docs/mockups/Staff/VentanaEntrenador_Desktop.png`. Monta los bloques de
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

## Marcador en directo (features #1109 y #1110)

En `/entrenador/partido/[id]` y en el detalle de un partido visitante de
«Hoy», debajo de los escudos: «Anotar», o «Seguir en directo» y «Anotar yo» si
alguien lo está anotando (`AccionesMarcador`, la misma composición que en
Familia: `docs/pantallas/deportista-familia.md`). Lo ven el entrenador
principal, el segundo y quien lleva el partido por reasignación. Al terminar, en el mismo sitio salen el resultado con
«· provisional» y «Ver cronología». Un partido en casa con resultado provisional
sigue abriendo `/entrenador/partido/[id]`: falta cerrar el material.
