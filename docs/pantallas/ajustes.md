# Ajustes

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Ajustes (feature #670)

Mockups: `docs/mockups/adjustments/*_Desktop.png`.

`PageHeader` con `Settings` (40px, `text-club`), título "Ajustes" y
subtítulo "Personaliza la configuración de tu club", sin separador; bajo él,
las pestañas del mockup con `SegmentTabs variante="bloque"` + `href`
(una ruta por pestaña): Identidad `Shield`, Apariencia `Palette`, General
`Settings`, Administrador `User` y, desde la feature #812, Patrocinadores
`Handshake` (mockup `docs/mockups/ads/Ajustes_Patrocinadores_Desktop.png`) y, desde la feature #774, KPI `ChartColumn` (la última, sin mockup). Sin "Información": el mockup no la tiene
(retirada en la feature #672). Como en el mockup: todas seguidas, sin
huecos, sobre un mismo fondo verde claro (`bg-club/5`, radio de 8 px, sin
borde) de su misma altura; la activa, bloque `bg-club` hasta el borde (no
píldora), y las demás, icono `text-club` y texto `text-ink`. El título sigue en Oswald
mayúsculas (§3), aunque el mockup lo muestre en minúsculas. Contenido de
cada pestaña: su sub-issue de la épica #669 (mientras tanto, `EmptyState`).

### Identidad (feature #672)

Mockup `docs/mockups/adjustments/Identidad_Desktop.png`. Una sola tarjeta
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
  con `FormField`, obligatorios con "*"; «Nombre de la aplicación» es
  opcional: es el nombre con el que se instala la app en el móvil, y vacío
  usa el nombre corto). Debajo, contacto (`MapPin`,
  `Globe`, `Mail`, `Phone`), "Descripción" (`FileText`), "Datos de
  registro" (`ClipboardList`) y "Redes sociales" (`Share2`). Las redes son
  filas con icono, nombre de la red, usuario y `ChevronRight`: Lucide no
  tiene logotipos de marca, así que van `Camera` (Instagram), `AtSign` (X),
  `ThumbsUp` (Facebook) y `SquarePlay` (YouTube) con el nombre escrito, en
  vez de los logotipos en color del mockup. Las redes vacías no se pintan.
* **Versión de la aplicación** (`bg-club/5`): la versión en Oswald
  (`vX.Y.Z`, `text-lg`) a la izquierda y, en la misma línea a la
  derecha, la fecha dd/mm/aaaa (la del build en la zona del club, sin hora), sin entorno ni base de datos. Sin "Última versión" ni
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

Mockup `docs/mockups/adjustments/Apariencia_Desktop.png`. Dos columnas en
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

Mockup `docs/mockups/adjustments/General_Desktop.png`. Una sola tarjeta
(`rounded-lg border border-line bg-surface`) con "Configuración general"
(Oswald) + descripción, y debajo los parámetros en una rejilla de dos
columnas (`md`) separadas por bordes de 1 px, apilados en móvil. Cada
parámetro: icono de 24 px `text-club` (Zona horaria `Clock`, Idioma
`Globe`, Duración `CalendarDays`), título en Inter seminegrita (es la
`label` del campo), descripción en `text-text-secondary` y el campo
debajo; ayuda o error bajo el campo. Zona horaria: `select` con todas las
zonas y su desfase («Europe/Madrid (GMT+02:00)», como el mockup); guardar
un cambio de zona abre antes un `Modal` «Cambiar la zona horaria» (zona
anterior y nueva, cuántos eventos ya creados conservan su momento real;
`SecondaryButton` Cancelar + `PrimaryButton` «Cambiar zona horaria»).
Idioma: `select` deshabilitado (`bg-marfil`) con una única opción. Duración: número +
unidad "minutos" dentro del mismo borde, separada por un borde
vertical. Sin "Antelación máxima de cancelación" ni "Organizaciones de
competición" (fuera de alcance de la #674): la duración queda sola en la
columna izquierda de la segunda fila. Nota `Info` en `bg-marfil` con el
texto del mockup y el resultado del guardado; pie con borde superior y,
a la derecha, `StatusBadge` advertencia "Cambios sin guardar" (solo con
cambios) + `PrimaryButton` "Guardar cambios" (`Save`). Sin "Descartar":
el mockup no lo tiene.

«Marcador en directo» (feature #1108, sin mockup propio): parámetro a todo
el ancho bajo la duración, icono `Radio` y un `Interruptor`
(«Activado»/«Desactivado») que se aplica con "Guardar cambios". Desactivado
de entrada. Sin las variables `MARCADOR_URL` y `MARCADOR_TOKEN`, el
interruptor está deshabilitado y debajo se lee «Falta configurar la conexión
con el marcador».

### Administrador (feature #675) y Mi cuenta (feature #723)

Mockup `docs/mockups/adjustments/Administrador_Desktop.png`. La cuenta
propia se compone con piezas compartidas de `components/cuenta/`
(`useCuentaPropia`, `DatosCuentaPropia`, `CambiarContrasenaCuenta`,
`ResumenCuenta`, `AvisoCambiosCuenta` + `BotonesGuardarCuenta`), nunca
duplicadas. Panel `rounded-lg border` con dos columnas en `lg` (datos |
Resumen de 22rem) y el pie Descartar/Guardar a todo el ancho; en móvil, el
pie tras los datos y el Resumen al final.

* **Ajustes › Administración** (antes «Administrador», #879): tarjeta
  "Administrador del club" con los datos, debajo "En futuras versiones" |
  "Cambiar contraseña", el bloque "Protección de datos" (email + lápiz que
  abre un `Modal`, como `ModalDatosClub`), el bloque "Uso del
  almacenamiento" (solo lectura, mismo borde superior y título `h3`: una
  lista con "Base de datos" y "Archivos" — tamaño, límite del plan y
  porcentaje, en `text-danger` desde el 80 % — y debajo "Lo que más ocupa",
  otra lista con las tablas y los buckets) y el
  "Equipo de administración"; Resumen "del administrador" o "del usuario"
  seleccionado ("Ver el mío").
* **Mi cuenta** (`/admin/cuenta`, `/entrenador/cuenta`,
  `/deportista/cuenta`, `/familia/cuenta`, cada una en el layout de su
  área): `PageHeader` "Mi cuenta" con `User` 40 px `text-club`, sin
  separador, como Ajustes; tarjeta "Tus datos" con los mismos datos y, solo
  con contraseña local, "Cambiar contraseña" en la columna derecha bajo un
  borde. Debajo, «Sesiones en otros dispositivos» (feature #1057): mismo
  bloque que «Cambiar contraseña» (`h3`, texto y `SecondaryButton` con
  `LogOut`) para cualquier cuenta; en la columna derecha bajo un borde solo
  si no hay «Cambiar contraseña». Sin mockup propio. Sin "En futuras
  versiones" ni equipo (son del admin). Resumen "de
  tu cuenta" con la lista "Puede"; la lista "No puede" solo la ve el
  administrador (`gestionarClub`, prop `verNoPuede` de `ResumenCuenta`) —
  al resto de roles solo les interesa lo que sí pueden hacer. Sin
  privilegios de gestión, "Tu cuenta no gestiona nada del club: consultas
  tu propia información."

### KPI (feature #774)

Sin mockup: solo componentes existentes. Panel `rounded-lg border` como las
demás pestañas, con título «Visitas de la web pública» (Oswald mayúsculas) y
una línea que avisa de que el recuento es orientativo y sin cookies. Debajo,
una franja `bg-club/5` con dos `KpiCard compacta` («Últimos 7 días» y
«Últimos 30 días», total de las dos páginas) y una `DataTable`
(`cabecera="texto"`) con las filas Partidos, Clasificación y Total, y las
columnas «Últimos 7 días» y «Últimos 30 días»; en móvil, una tarjeta por fila.
Sin ninguna visita registrada, `EmptyState compacta` con `ChartColumn`
(«Todavía no hay visitas») en lugar de la franja y la tabla.

### Patrocinadores (feature #812)

Mockup `docs/mockups/ads/Ajustes_Patrocinadores_Desktop.png` (el bloque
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
