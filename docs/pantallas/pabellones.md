# Pabellones y canchas

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Pabellones y canchas (feature #843)

Mockup contractual `docs/mockups/venues/gestionPabellones_Desktop.png` (móvil:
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
