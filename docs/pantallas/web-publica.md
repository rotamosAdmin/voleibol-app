# Web pública de partidos

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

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
* Visitas (feature #774): sin ningún elemento visible. Al cargar `datos.json`
  la página avisa una vez (`enviarVisitaWebPublica`) a `appUrl`, sin cookies
  ni almacenamiento; ver `docs/ARCHITECTURE.md` §"Web pública de partidos".
* Nuestro equipo en el detalle de un partido (feature #1066): su escudo y
  nombre abren `UltimosResultadosEquipoModal` (`Modal ancho="md"`) con sus
  últimos 5 resultados, sin evolución, clasificación ni próximos partidos
  (eso es solo de la app). Sale de los partidos finalizados de `datos.json`
  (`ultimosResultadosEquipoWebPublica`), sin datos de personas.
* Sin datos (`EmptyState`): "Datos en actualización" (`RefreshCw`, otra
  versión del formato) y "No se han podido cargar los datos" (`CloudOff`).
  404: `EmptyState` con `Compass`, como la de la app.
