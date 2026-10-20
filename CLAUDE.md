# Voleibol App · Claude Code

## Stack tecnológico

- Next.js (App Router)
- React + TypeScript
- PostgreSQL / Supabase
- Recursos gratuitos únicamente

## Fuentes de verdad

En caso de contradicción, prevalece siempre este orden:

1. Código del repositorio
2. docs/schema.sql
3. Documentación sincronizada

Nunca inventes tablas, funciones SQL, RLS, endpoints ni comportamiento que no exista en el código.

---

## Diseño (obligatorio)

Antes de modificar cualquier componente visual, lee `docs/DESIGN.md`.

### Referencia visual

La referencia oficial es el mockup institucional del Club Voleibol Collado
Villalba (épica #72). No diseñes como un dashboard SaaS. Diseña como una
aplicación deportiva editorial.

### Reglas obligatorias

- Fondo global marfil (`#F5F5F0`).
- Cabecera verde institucional.
- Títulos en Oswald, mayúsculas (Anton evaluado por separado en la tech
  debt #201 — hasta que se resuelva, todo el sistema de diseño usa Oswald).
- Texto en Inter.
- Radio máximo 8px.
- Bordes visibles de 1px.
- Sin sombras salvo modales y popovers.
- Navegación mediante sidebar (`AdminSidebar`) en Admin y, desde la issue
  #565, en Entrenador, en desktop/tablet; tabs con línea inferior solo en
  Deportista/Familia. En móvil (issue #321, épica #24) Admin y Entrenador
  usan `BottomNav` + pantalla "Más" — el sidebar no aparece ahí.
- El verde identifica; el amarillo representa acciones de competición.

### Al crear una pantalla nueva

Comprueba siempre:

- ¿La jerarquía depende de la tipografía?
- ¿Puedo eliminar alguna tarjeta?
- ¿Hay suficiente espacio en blanco?
- ¿El color tiene significado?
- ¿Se parece al mockup oficial?

Si la respuesta es no, rediseña antes de implementar.

### Componentes reutilizables

Priorizar siempre la reutilización de lo que ya existe en `components/ui/`
y `layout/` antes de crear nada nuevo:

- AppHeader
- TopTabs
- PageHeader
- AppLayout
- PrimaryButton
- SecondaryButton
- StatusBadge
- FormField
- WeekSelector

Y, a partir de la Fase 4.2/4.5 de la épica #72: TrainingCard, GridCalendar,
DataTable, Modal (issue #203 — diálogo para selectores que no caben inline
en una tarjeta estrecha).

Y, desde la issue #276 (épica #24, F-005.1 · Módulo Personas — construyó
`DataTable` por primera vez, antes de lo previsto en la Fase 4.5):
AdminPageHeader, SegmentTabs, FilterBar.

Y, desde la issue #321 (épica #24, F-005.6 · Navegación responsive de
Administración): `AdminSidebar` (ya no pendiente); `BottomNav` reutilizado
tal cual en Admin (antes solo Entrenador). Desde la issue #565,
`AdminSidebar` se reutiliza tal cual también en Entrenador (sustituye a
TopTabs en desktop/tablet).

Y, desde la issue #379 (épica #377 · Reconstrucción de Resumen): `KpiCard`
(tarjeta de indicador, primer uso en la fila de KPIs del nuevo Resumen).

Y, desde la issue #380 (épica #377 · Reconstrucción de Resumen):
`BloqueHoyEnElClub` (agenda resumida del día, en `components/resumen/`;
componentes de esta épica que no son de uso genérico en toda la app viven
ahí, no en `components/ui/`).

Y, desde la issue #408 (techdebt, Fase 1 de la auditoría técnica #402 ·
migración de `estadisticas`/`reasignaciones` al Design System V2):
`RankingBar` (fila de ranking — etiqueta + valor + barra de progreso —,
triplicada de forma idéntica en ambas pantallas antes del refactor).

Y, desde la issue #427 (bugfix, Resumen): `ResumenGridPrincipal`
(`components/resumen/`) — cada columna del Resumen es una única caja
independiente (nunca dos columnas de un mismo grid compartiendo filas por
`row-start`/`row-span`, eso deja huecos) y sincroniza con `ResizeObserver`
la altura de "Hoy en el club" con la columna derecha — primer uso de
`ResizeObserver` en la app; ver `docs/DESIGN.md` §"Resumen (épica #377)"
para el porqué de ambas decisiones.

Y, desde la issue #526 (feature, nuevo dashboard de Entrenador —
componente construido en aislado, sin montar todavía en
`app/entrenador/page.tsx`): `BloqueHoyEntrenador` (bloque "Entrenamientos
y partidos de hoy", en `components/entrenador/`) y una nueva `disposicion`
de `TrainingCard` (`"agenda"`) para sus filas.

Y, desde la issue #527 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`MensajeEntrenadorEditable` (tarjeta "Mensaje del entrenador", en
`components/entrenador/`) — muestra solo el comunicado vigente y edita en
un `Modal`, no inline.

Y, desde la issue #528 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`BloqueOperacionesAvisos` (bloque "Operaciones / Avisos", en
`components/entrenador/`) — accesos rápidos a los 4 tipos reales de
`operaciones`, cada uno a su pestaña de Operaciones (`?tipo=`).

Y, desde la issue #529 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`MisEquiposEntrenador` (bloque "Mis equipos", en `components/entrenador/`)
— tarjeta = filtro de equipo compartido (lo guarda quien lo monta), `›` =
detalle reutilizando `DetalleMiEquipoModal` de la vista Deportista.

Y, desde la issue #530 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`AsistenciaEquipoEntrenador` (bloque "Asistencia del equipo", en
`components/entrenador/`) — su selector es el mismo filtro compartido que
`MisEquiposEntrenador`; el detalle por sesión va en un `Modal`.

Y, desde la issue #531 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`ClasificacionEntrenador` (bloque "Clasificación", en
`components/entrenador/`) — reutiliza la tabla y el detalle de la vista
Deportista; y `SelectorEquipoEntrenador` (selector del filtro compartido,
extraído de `AsistenciaEquipoEntrenador` para no duplicarlo).

Y, desde la issue #532 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`ProximosPartidosEntrenador` (bloque "Próximos partidos", en
`components/entrenador/`) — envoltorio de `CalendarioPartidosCard` de
Deportista con los partidos de todos los equipos, sin selector de equipo;
detalle sin "¿Asistirás?" (`sinAsistencia`).

Y, desde la issue #547 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`UltimosResultadosEntrenador` (bloque "Últimos resultados", en
`components/entrenador/`) — envoltorio de `CalendarioPartidosCard` con
`soloResultados`, igual que Deportista, con los partidos jugados de todos
los equipos; sin selector de equipo.

Y, desde la issue #533 (feature, nuevo dashboard de Entrenador —
construido en aislado como `BloqueHoyEntrenador`, lo monta la #525):
`MiSemanaEntrenador` (bloque "Mi semana", en `components/entrenador/`) —
sustituye a "Accesos rápidos"; detalle del día en un `Modal`, `‹`/`›`
cambian de semana con una Server Action, sin recargar el dashboard.

Y, desde la issue #525 (feature, monta el nuevo dashboard de Entrenador en
`app/entrenador/page.tsx` con los bloques de las #526-#533 y #547):
`BloqueEquiposEntrenador` (zona Mis equipos + Clasificación | Asistencia,
en `components/entrenador/`) — dueño del filtro de equipo compartido por
esos tres bloques; y la prop `pie` de `BloqueHoyEntrenador` (enlaces de
finalizados / segundo entrenador).

Y, desde la issue #577 (feature, épica #572 · página de privacidad):
`EnlacePrivacidad` (enlace discreto a `/privacidad`, pie de `AuthLayout` y
de Deportista/Familia) y la prop `pie` de `AppLayout` (línea final bajo el
contenido, para lo que no cabe en una navegación sin "Más").

Y, desde la issue #198 (techdebt, unificación de selectores de horario):
`SelectorPabellonCancha` (selector pabellón→cancha en cascada) — cubre las
3 combinaciones visuales que ya existían en distintas pantallas (`variante`:
`formulario`/`con-etiqueta`/`sin-etiqueta`; `ocultarCanchaSiUnica`;
`disposicion="en-fila"`), en vez de imponer una única composición nueva,
porque el propio protocolo de techdebt de `docs/WORKFLOW.md` exige no
alterar el comportamiento funcional existente de cada pantalla. Usado por
los formularios de horario de equipo, partidos y entrenamiento puntual.

Y, desde la feature #587 (entrenador responsable de un partido):
`CabeceraDetallePartido` (`components/deportista/`) — cabecera del detalle
de un partido (fecha, escudos, Maps, "Información del partido"), extraída
de `DetalleProximoPartidoModal` y reutilizada tal cual en
`/entrenador/partido/[id]`.

Y, desde la feature #546 (convocatoria de partido):
`ConvocatoriaPartidoEntrenador` (`components/entrenador/`) — bloque
"Convocatoria" del detalle de un próximo partido del Entrenador, como prop
`pie` de `DetalleProximoPartidoModal` (llega por `pieDetalleProximo` de
`CalendarioPartidosCard`).

Y, desde el bugfix #618 ("Esta semana" del Resumen sin partidos por día):
`DetalleDiaSemanaModal` (`components/ui/`) — detalle de un día de semana
(entrenamientos y partidos), extraído de `MiSemanaEntrenador` y
reutilizado tal cual por `BloqueResumenSemanal`.

Y, desde la feature #599 (detalle de partidos visitantes en Hoy del
Entrenador): `MarcadorPartido` (`components/deportista/`) — marcador en sets
de un partido finalizado en una fila de agenda, extraído de
`BloqueHoyEnElClub` y reutilizado tal cual en `BloqueHoyEntrenador`; y
`AccionesPartidoEntrenador` (`components/entrenador/`) — Reasignar /
Aplazamiento / Incidencia de un partido, extraído de `PantallaPartido` y
reutilizado tal cual en el detalle de un visitante de `BloqueHoyEntrenador`.

Y, desde la feature #637 (alta masiva de deportistas por CSV):
`ResultadoImportacionCSV` (`components/ui/`) — recuento y detalle fila a
fila de una importación CSV, extraído de `/admin/cuadrante/importar` y
reutilizado tal cual en `/admin/personas/importar`; y la prop
`accionSecundaria` de `AdminPageHeader` ("Importar CSV" junto al alta).

Y, desde la feature #638 (equipo desde la ficha del deportista):
`CamposDorsalPosiciones` + `useDorsalPosiciones`
(`app/admin/temporadas/[id]/equipos/[equipoId]/`) — campos de dorsal y
posiciones de un alta en equipo, extraídos de `ModalDorsalPosiciones` y
reutilizados tal cual en `ModalEquipoDeportista` (asignar/cambiar equipo).

Y, desde la feature #640 (capitanía de equipo): `DistintivoCapitania`
(`components/ui/`) — "C"/"SC" junto al nombre de un deportista, en la ficha
del equipo y en `DetalleMiEquipoModal`; y `lib/ordenPlantilla.ts`, orden de
la plantilla por dorsal/nombre/alta compartido por ambos (la ficha del
equipo pasa a `DataTable` con `ordenExterno`).

Y, desde la feature #636 (filtros de Partidos): la prop `inicio` de
`FilterBar` (controles a la izquierda de los filtros en la misma barra —
intervalo y `‹ Hoy ›` en `/admin/partidos`).

Y, desde la feature #646 (recuperación de contraseña sin email):
`BotonRestablecerContrasena` (`app/admin/personas/`) — llave `KeyRound` de
lista y fichas (prop `enCabecera` en `PersonHeader`); con email de destino
envía el enlace, sin él abre `ModalContrasenaTemporal` (confirmar y mostrar
la contraseña una vez), reutilizado tal cual por `ModalOperacion`.

Y, desde la feature #647 (alta solo-usuario sin "PASSWORD"):
`ContrasenaTemporalGenerada` (`app/admin/personas/`) — contraseña temporal
mostrada una vez con "Copiar", extraída de `ModalContrasenaTemporal` y
reutilizada tal cual en los formularios de alta, "Añadir tutor" y "Crear
cuenta"; y el campo opcional `contrasena` de cada fila de
`ResultadoImportacionCSV`.

Y, desde la feature #144 (nombre y apellidos, usuario nominal):
`CamposNombreApellidos` (`app/admin/personas/`) — nombre, primer apellido
y segundo apellido, en los 4 formularios de alta y en
`ModalEditarDatosPersonales`; y `CampoEmailCuenta` (email opcional de la
cuenta, sustituye a `SelectorMetodoAutenticacion`: el usuario lo genera la
base de datos) en esos formularios y en `ModalCrearCuentaDeportista`.

Y, desde la feature #670 (acceso y navegación de Ajustes, épica #669):
la prop `seccion` de `AdminSidebar` (bloque "Administración" al pie,
con rótulo) y el `href` por opción de `SegmentTabs` (pestañas que son
rutas propias — las de `/admin/ajustes`).

Y, desde la feature #672 (Ajustes › Identidad): `EscudoClub`
(`components/ui/`) — escudo de `clubes.escudo_url` o `Shield` sin él, en
`AppHeader` y `AuthLayout`, que ahora reciben el club (`club`) en vez de
solo su nombre (`nombreClub`); y la `variante="bloque"` de `SegmentTabs`
(pestañas de Ajustes, como en el mockup).

Y, desde la feature #675 (Ajustes › Administrador): `LogoGoogle`
(`components/ui/`) — logo "G" de Google, extraído de `FormularioLogin` y
reutilizado tal cual en el método de acceso de la pestaña Administrador.

Y, desde la feature #879 (email de protección de datos editable; pestaña
renombrada «Administración»): `BloqueProteccionDatosClub`
(`app/admin/ajustes/administrador/`) — email de contacto del club con lápiz y
`Modal`; guardar publica una versión nueva de la política de privacidad
(`lib/compliance/emailProteccionDatos.ts`); sin componentes genéricos nuevos
(reutiliza `Modal`, `FormField`, `PrimaryButton` y `SecondaryButton`).

Y, desde la feature #704 (módulo Partidos, épica #703):
`PartidosExplorer` (`components/partidos/`, antes en `app/admin/partidos/`)
— vista general de partidos de Admin y Entrenador (`modo`), con
`FilaPartidoModulo` (fila del mockup), `PanelClasificacionPartidos`
(clasificación de un equipo, columna derecha), `CabeceraPartidos` y
`PestanasPartidos` (pestañas solo en Admin); `ListaClasificaciones`
(`components/competiciones/`, clasificaciones con selección múltiple) y
`EscudoEquipo` exportado de `ClasificacionCard` (prop `grande`).

Y, desde la feature #728 (web pública de partidos, `rotamos.github.io`):
`modo="publico"` y la prop `actualizarResultado` de `PartidosExplorer`
(la Server Action ya no se importa dentro: impedía la exportación
estática); `urlEscudo()` (`lib/competiciones/urlEscudo.ts`) en lugar de
escribir `/api/escudos/...` a mano; y `ModalElegirEquipos`
(`components/webPublica/`, todo el club o unos equipos, recordado en el
navegador).

Y, desde la feature #741 (filtros de Partidos en móvil):
`FiltrosPartidosMovil` (`components/partidos/`, barra "Filtros (n)" y
panel con "Aplicar", en lugar de la `FilterBar` por debajo de `md`); las
props `posicion="superior"` y `cabecera` de `Modal`, `fluido` de
`WeekSelector` (`campo` que encoge en media columna) y
`CLASE_SELECT_FILTRO_BLOQUE` de `FilterBar`; y la prop `conCerrar` de
`Modal` (`X` en la esquina, en los detalles de partido).

Y, desde la feature #743 (fecha de jornada, Clasificación en móvil y pie
de la web pública): `BarraFiltrosMovil` + `PanelFiltrosMovil`
(`components/ui/`, barra plegada y panel de filtros en móvil, extraídos de
`FiltrosPartidosMovil` y reutilizados tal cual en la tarjeta "Equipos" de
`ListaClasificaciones`); y `PoweredByRotamos` (`components/webPublica/`,
pie de la web pública, logo importado para que se publique en
`_next/static`).

Y, desde la feature #755 (partidos manuales en el módulo Partidos):
`FormularioPartido` y `ModalPartido` (`components/partidos/`, antes en
`app/admin/temporadas/[id]/`, con las Server Actions por la prop
`acciones`), `NuevoPartido` («+ Nuevo partido» de la cabecera, prop
`acciones` de `CabeceraPartidos`), la prop `gestion` de `PartidosExplorer`
y la prop `pie` de `DetallePartidoJugadoModal` («Gestionar partido»).

Y, desde la feature #750 (organizadores de la temporada):
`SelectorOrganizadores` + `ModalDatosOrganizador` (`app/admin/temporadas/`)
— bloque «Organizadores» de `ConfiguracionTemporada`, reutilizado tal cual
en el alta (`FormularioTemporada`); los campos del modal los declara cada
adaptador (`camposConfiguracion` de `CompetitionProvider`), nunca la
pantalla.

Y, desde la feature #751 (adaptadores sin variables de entorno):
`EnlaceIrATemporada` (`components/competiciones/`) — «Ir a la temporada»
junto al error cuando faltan los datos del club de un organizador, en
«Hoy en el club», Partidos y la importación de dirección de Pabellones.

Y, desde la feature #753 (equipos de la temporada): la prop `compacta`
de `KpiCard` (rótulo + cifra sin icono ni caja, como celda de una franja
única con divisores) y la prop `cabecera="texto"` de `DataTable` (rótulos
sin mayúsculas, en `text-ink`, para tablas pequeñas dentro de una tarjeta);
`BloqueEquiposTemporada` (`app/admin/temporadas/[id]/`) y `EquiposExplorer`
(`app/admin/temporadas/[id]/equipos/`, listado con `AdminPageHeader` +
`FilterBar` + `DataTable`; alta y edición con `FormularioEquipo` en un
`Modal`).

Y, desde la feature #754 (competiciones de la temporada):
`BloqueCompeticionesTemporada` (`app/admin/temporadas/[id]/`) y
`CompeticionesExplorer` (`app/admin/temporadas/[id]/competiciones/`), que
sustituyen a `CompeticionesDeTemporada`; `ModalCompeticion` pasa al formato
de los detalles de partido y reutiliza `TablaClasificacionCompacta` de
Deportista; la prop `enlaceCompeticiones` de `SelectorOrganizadores` es
ahora una función por organizador.

Y, desde la feature #742 (clasificación completa): la prop `expandida` de
`TablaClasificacionCompacta` (`components/deportista/ClasificacionCard.tsx`,
todas las columnas con Pos y Equipo fijos al hacer scroll y enlace
«Leyenda») donde hay sitio — pestaña Clasificación, web pública, «Ver
completa», detalle de competición y Familia; compacta en las tarjetas de
los dashboards y la columna derecha de Partidos —; `ancho="xl"` de `Modal`
(Escape cierra solo el modal de arriba). `TablaClasificacion` (sobre
`DataTable`, solo Familia) desaparece.

Y, desde la feature #723 ("Mi cuenta" desde el avatar): `MenuUsuario`
(`components/ui/`, perfil de `AppHeader` — iniciales, nombre, rol y menú
"Mi cuenta"/"Cerrar sesión" — por la prop `usuario` de `AppHeader`/
`AppLayout`, que sustituye a `nombre`; desaparecen `BotonCerrarSesion` y
`BotonCerrarSesionAdmin`); y `components/cuenta/` (`useCuentaPropia`,
`DatosCuentaPropia`, `CambiarContrasenaCuenta`, `ResumenCuenta`,
`GuardarCuentaPropia`, `MiCuenta`, `PaginaMiCuenta`; "No puede" del
Resumen solo para el administrador), extraídos de `PestanaAdministrador` y
reutilizados tal cual en "Mi cuenta" de las cuatro áreas.

Y, desde la feature #797 (nombre de equipo en la clasificación):
`TextoRecortado` (`components/ui/`) — texto con «…» que, solo si no cabe,
se lee entero en un popover (estilo del de `TrainingCard`) al pasar el
ratón o al tocarlo; primer uso, el nombre del equipo en
`TablaClasificacionCompacta`.

Y, desde la feature #799 (información adicional del partido):
`EquipoDetallePartido` (`components/partidos/`, escudo + nombre + «3º en
la tabla» de cada equipo en los detalles de partido, extraído de
`CabeceraDetallePartido` y `DetallePartidoJugadoModal`; el rival abre
`AnalisisRivalModal`), `ProveedorAnalisisRival` (de dónde sale el
análisis: Server Action en los layouts de la app, `datos.json` en la web
pública con `ProveedorAnalisisRivalWebPublica`), `BloqueResultadoManual`
(bloque «Resultado» de `ModalPartido`) y la prop `conPosicion` de
`FilaPartidoModulo`.

Y, desde la feature #807 (Jornada, jugados y calendario en Partidos):
`GuardarEnCalendario` (`components/partidos/`, `variante` `boton`/`icono`
— pregunta Google Calendar / Outlook / Apple `.ics`), en las filas y el
detalle de un partido pendiente (prop `conCalendario` de
`CabeceraDetallePartido` y `DetalleProximoPartidoModal`); las props
`unidad="Jornada"`, `sinAnterior` y `sinSiguiente` de `WeekSelector`
(selector `‹ Jornada N ›`).

Y, desde la feature #810 (favicon de la web pública y periodo fuera del
panel de filtros en móvil): `iconoClub()` (`lib/iconoClub.ts`, escudo →
icono cuadrado, compartido por `/api/club/icono` y la web pública), la
prop `periodo` de `FiltrosPartidosMovil` (selector de periodo como rótulo
y navegación bajo la barra, fuera del panel) y `fluido` de
`SelectorSemanaCuadrante`.

Y, desde la feature #812 (Ajustes › Patrocinadores): `Interruptor`
(`components/ui/`, `role="switch"`, «Activo» de cada patrocinador; actúa al
momento) y las props `obligatorio` y `onEliminar` opcional de
`BloqueImagenClub` (logotipo del patrocinador en `ModalPatrocinador`, tipo
de imagen `patrocinador` en el bucket `club`); `obtenerPatrocinadores()`
(`lib/obtenerPatrocinadores.ts`) y `enlaceContactoPatrocinador()`
(`lib/patrocinadores.ts`) para los puntos de visualización (#813-#815).

Y, desde la feature #813 (patrocinadores en el login):
`CarruselPatrocinadores` (`components/patrocinadores/`, logotipos de los
patrocinadores activos: fila estática si caben, carrusel por grupos si no;
para reutilizar en el footer de la #815) y `PatrocinadoresLogin` (lo carga
aparte, en su propio `Suspense`, sin bloquear el login);
`agruparPatrocinadores()` y el tipo `PatrocinadorVisible`
(`lib/patrocinadores.ts`).

Y, desde la feature #814 (patrocinadores en la cabecera):
`BotonPatrocinadores` + `PatrocinadoresCabecera`
(`components/patrocinadores/`, «Patrocinadores» a la izquierda del perfil
en las cuatro áreas, por la prop `acciones` de `AppLayout` en su propio
`Suspense`, y su modal) y `LineasContactoPatrocinador` (líneas de contacto
de un patrocinador, extraídas de `PestanaPatrocinadores` y reutilizadas
tal cual en la modal; `conEnlace` hace enlace de la acción de contacto).

Y, desde la feature #815 (patrocinadores en el pie): `PatrocinadoresPie`
(`components/patrocinadores/`, franja al final del contenido en las cuatro
áreas, por la nueva prop `patrocinadores` de `AppLayout` en su propio
`Suspense`) y la prop `variante="pie"` de `CarruselPatrocinadores`
(logotipos más bajos y más a la vez).

Y, desde el bugfix #823 (patrocinadores en la web pública):
`FranjaPatrocinadores` (`components/patrocinadores/`, línea + carrusel del
pie, extraída de `PatrocinadoresPie` y reutilizada tal cual en
`WebPublicaClub`).

Y, desde la feature #816 (responsive, accesibilidad y estados de
patrocinadores): `LogoPatrocinador` (`components/patrocinadores/`,
logotipo con texto en su lugar si el archivo no carga — el nombre, o
«Logotipo no disponible» en Ajustes —; en el carrusel, la modal de la
cabecera y Ajustes › Patrocinadores).

Y, desde la feature #828 (Torneos y Ligas, analysis #826): `app/admin/ligas/`
(`LigasExplorer`, `ModalLiga`, `ModalEdicionLiga`) — ligas organizadas por el
club como un organizador más; sin componentes genéricos nuevos (reutiliza
`PageHeader`, `DataTable`, `Modal`, `EmptyState` y `BloqueImagenClub`, que
admite el tipo de imagen `liga`).

Y, desde la feature #829 (participantes y pabellones de una edición de
liga): `EdicionLigaExplorer` y sus modales en `app/admin/ligas/`, también sin
componentes genéricos nuevos (`SegmentTabs` con `href`, `DataTable`,
`StatusBadge`, `Modal`, `FormField`, `EmptyState`).

Y, desde la feature #830 (jornadas de liga): `ModalJornadaLiga` y
`ListaJornadasLiga` (`app/admin/ligas/`, pestaña «Jornadas» de la edición;
propuesta editable de enfrentamientos en un `Modal` `xl`), sin componentes
genéricos nuevos (reutiliza `SegmentTabs`, `DataTable`, `StatusBadge`,
`Modal`, `FormField` y `EmptyState`).

Y, desde la feature #831 (rol árbitro y resultados de liga): `/arbitro` y
`components/ligas/` — `PartidosLigaExplorer` (ventana de Partidos para las
ligas: `FilterBar`/`FiltrosPartidosMovil`, `FilaPartidoLiga` con la anatomía
de `FilaPartidoModulo` y `EmptyState`) y `ModalResultadoPartidoLiga` (sets
set a set, empezar, finalizar, corregir y «No presentado» solo para el
organizador), reutilizado en la pestaña Jornadas de la edición; sin
componentes genéricos nuevos.

Y, desde la feature #832 (clasificación de la liga): la prop `significados`
de `TablaClasificacionCompacta` (significado propio por columna en la
leyenda: los marcadores de la liga, 2-0/2-1/1-2/0-2), y `ClasificacionLiga`
+ `ModalSorteoLiga` (`app/admin/ligas/`, pestaña Clasificación de la
edición y sorteo manual de los empates); sin componentes genéricos nuevos.

Y, desde la feature #851 (clubs participantes de la liga):
`ClubsParticipantesLiga` y `ModalClubLiga` (`app/admin/ligas/`, pestaña
«Clubs participantes»: una caja por club con su escudo, contacto y equipos),
y las props `accion` y `mensajeHecho` de `ModalQuitarLiga` («Borrar» clubs,
partidos y ligas); sin componentes genéricos nuevos.

Y, desde la feature #843 (listado de pabellones con indicadores de atención):
`PabellonesExplorer` (`app/admin/pabellones/`) — `PageHeader` + `FilterBar` +
`KpiCard` + `DataTable`, con `PanelPabellon` (alta y edición) y `MenuFilaPabellon`
(⋮ de cada fila); sin componentes genéricos nuevos: ampliaciones por props de
`Modal` (`posicion="lateral"` y `pie`: panel derecho fijo bajo la cabecera, sin
fondo oscurecido), `FilterBar` (`fin`), `DataTable` (`unidades`), `KpiCard`
(`resaltada`), `StatusBadge` (`punto`) y `FormField` (`tonoEtiqueta`).

Y, desde la feature #841 (los partidos en pabellones del club ocupan
cancha): `SelectorOcupacionPartido` (`components/partidos/`, pabellón +
«Pabellón completo»/«Solo algunas canchas» de un partido local; sustituye a
`SelectorPabellonCancha` en `FormularioPartido` y `ModalPartido`); sin
componentes genéricos nuevos.

Y, como seguimiento de la #851 (fin del alta de un deportista):
`ModalAltaCompletada` (`app/admin/personas/`) — «Alta completada» con
usuario y/o email y, sin email, la contraseña temporal
(`ContrasenaTemporalGenerada`); `FormularioDeportista` lo entrega con la prop
`onAltaCompletada` y `PersonasExplorer` cierra el alta y lo muestra.

Y, desde la feature #845 (cantidades esperadas de balones por cancha):
`CamposBalones` (`app/admin/pabellones/`) — un campo por tipo del catálogo
`lib/pabellones/tiposBalon.ts`, vacío = «sin configurar»; reutilizado tal
cual en `FilaCancha`, `FormularioCancha` y el alta de `PanelPabellon`; sin
componentes genéricos nuevos.

Y, desde la feature #844 (alta y edición de pabellones): sin componentes
nuevos — `PanelPabellon` muestra los errores de validación junto a cada campo
con el `error` de `FormField`.

Y, desde la feature #860 (acta del partido): `EnlaceActa`
(`components/partidos/`, «Acta»/«Ver acta» con `FileText`, en una pestaña
nueva) en las filas de resultado y en `DetallePartidoJugadoModal`; va al lado
del botón de una fila, nunca dentro (`actaUrl` de `PartidoCalendarioDeportista`);
la prop `onCambiarActa` de `SelectorOrganizadores` («Ofrece acta» con
`Interruptor`).

Y, desde la feature #863 (política de privacidad como modal):
`BotonPrivacidad` + `ModalPrivacidad` (`components/ui/`) — botón que abre la
política en un `Modal` `xl` con `X`, usado por `EnlacePrivacidad`,
`FilaPrivacidadMas` y la prop `modal: "privacidad"` de los items de
`AdminSidebar` y `BottomNav`; la ruta pública `GET /api/privacidad` carga el
texto (no una Server Action: la web pública estática no las admite).

Y, desde la feature #847 (pruebas, accesibilidad y responsive de
Pabellones): sin componentes nuevos — solo tests; las canchas iniciales del
alta de `PanelPabellon` se llaman «Cancha única» / «Cancha 1» / «Cancha 2».

Y, desde la feature #875 (asignaciones de árbitros, épica #871): sin
componentes genéricos nuevos — `ModalArbitrosLiga` (`app/admin/ligas/`) y
`FichaArbitro` + `ModalAsignarArbitro` (`app/admin/personas/arbitros/[id]/`);
la pestaña «Árbitros» de `PersonasExplorer`, la prop `rolFijo` de
`FormularioEntrenador` («Nuevo árbitro») y la prop `soloAsignados` de
`PartidosLigaExplorer` (aviso «Sin partidos asignados»), y
`EscudoPartidoLiga` (`components/ligas/`) — escudo de un equipo de un partido
de liga en `FilaPartidoLiga` y `ModalResultadoPartidoLiga`.

Y, desde la feature #877 (acta visible en el club y en la web pública): sin componentes
genéricos nuevos — `EnlaceActa` admite la prop `actaLiga` (botón que abre el acta de un
partido de liga en un `Modal`, en lugar del enlace a la web de la federación) y
`ContenidoActaPartidoLiga` (`components/ligas/`, extraído de `ModalActaPartidoLiga` y
compartido con él; sin Server Actions, sirve en la web pública); `ActaLigaClub`
(`lib/partidos/actaLiga.ts`) es el acta guardada en `partidos.acta_liga`.

Y, desde la feature #450 (checklist de cierre del pabellón):
`ChecklistCierreModal` y `AvisoCierresPendientes`
(`components/pabellones/`) — la checklist que se pasa al cerrar la última
actividad del día en un pabellón (entrenamiento, o partido local con el botón
«Finalizar partido») y el aviso del dashboard de Entrenador de las
pendientes —, y `ChecklistPabellon` + `CierresPabellonModal`
(`app/admin/pabellones/`, sección del panel «Editar pabellón» y su «Ver
cierres»: histórico de cierres y de entrenamientos cerrados por el sistema); sin componentes genéricos nuevos (reutilizan
`Modal`, `PrimaryButton`, `SecondaryButton`, `FormField` e `Interruptor`).

Y, desde la feature #868 (resultados del resto de la jornada y del rival):
`EnlaceResultadosJornada` + `ResultadosJornadaModal` (`components/partidos/`)
— «Resultados de la jornada» bajo «Ver acta» en `DetallePartidoJugadoModal`,
con el resto de encuentros de la jornada en un `Modal` (escudos, «vs» sin
resultado si no se han jugado) — y `ResultadosRival` (desplegable «Resultados
del rival (N)» en `AnalisisRivalModal`); `ProveedorAnalisisRival` recibe la
segunda función de carga `cargarJornada`; sin componentes genéricos nuevos
(reutilizan `Modal`, `EmptyState`, `StatusBadge` y `EscudoEquipo`).

Y, desde la feature #870 (equipos que descansan): sin componentes nuevos —
`lib/partidos/descanso.ts` (`esEquipoDescanso`) y la fila de
`FilaPartidoModulo` y `ResultadosJornadaModal` (con `TextoRecortado`) para
el rival «DESCANSA…» en todas las pantallas que muestran partidos
(`textoContraRival`, `textoEnfrentamiento`, detalles de partido).

Y, desde la feature #876 (flujo del partido del árbitro y acta): `MarcadorSetEnCurso`, `ResumenFinalizarPartidoLiga`, `TablaSetsLiga`, `ModalActaPartidoLiga` y `SetDelActa` (set desplegable con la evolución de los puntos) y `AvisoPuntosIrregulares` (aviso que el árbitro debe aceptar para anotar puntos que incumplen las reglas de la edición) (`components/ligas/`) — los tres pasos del mockup `public/Mocks/league/Referee_Match_Detail_Mobile.png` (detalle, set en curso, «¿Finalizar partido?») y el acta («Ver acta»), dentro de `ModalResultadoPartidoLiga`, que sustituye al formulario de sets; sin componentes genéricos nuevos (reutiliza `Modal`, `PrimaryButton`, `SecondaryButton`, `StatusBadge` y `EscudoPartidoLiga`).

Y, desde la feature #267 (incidencia de balones y Pabellones): sin componentes
genéricos nuevos — la prop `pie` de `Modal` también en `posicion="centro"` (acciones fijas
abajo), `alPulsarFila` de `DataTable` y, en `PanelPabellon`, las props `atencionInicial` y
`enlaceOperaciones`; «Editar pabellón» deja de ser un panel lateral.

No crear variantes nuevas si una existente puede adaptarse. Todos los
colores deben proceder de los tokens de `@theme` en `app/globals.css`
(clases Tailwind `bg-club`, `text-danger`, etc. — ver `docs/DESIGN.md` §2),
nunca de un hex suelto. Iconos: únicamente `lucide-react`.

## Componentes contractuales

Cuando DESIGN.md defina la anatomía de un componente canónico (TrainingCard, PageHeader, BottomNav, etc.), Claude Code no puede reinterpretar su composición.

Debe respetar:

- iconos
- orden
- tamaños
- grosor del trazo
- espaciados
- alineaciones
- jerarquía tipográfica

Si existe un mockup, el mockup prevalece sobre cualquier criterio de diseño.

### Consistencia de iconografía

Si un icono está definido en `docs/DESIGN.md`, debe reutilizarse exactamente en todas las pantallas.

Reglas obligatorias:

- `Trash2` → Cancelar entrenamiento.
- `ChevronRight` → Entrar en una pantalla o sesión.
- `Zap` → Entrenamiento puntual.
- `ArrowRight` → Reasignar entrenador.
- `TriangleAlert` → Reportar incidencia.
- `CalendarDays` → Cabeceras de páginas relacionadas con fechas.
- `Lock` → Cerrar temporada (histórico inmutable).

No sustituir estos iconos por `X`, flechas alternativas u otros símbolos similares.

### Tokens visuales

Está prohibido utilizar clases `text-gray-*` o `text-slate-*` directamente para elementos de identidad visual.

Cabeceras, fechas e iconografía institucional deben utilizar exclusivamente los tokens de `@theme` en `app/globals.css` (`text-ink`, `text-text-secondary`, `text-club`, etc. — ver `docs/DESIGN.md` §2), nunca `text-gray-*`/`text-slate-*` ni un hex suelto.

---

## EMPTY STATES

Todos los estados sin datos deben reutilizar exclusivamente el componente `EmptyState`.

Nunca diseñar un estado vacío específico para una pantalla.

El componente debe admitir:

- icono
- título
- descripción
- botón primario (opcional)
- botón secundario (opcional)

Referencia visual obligatoria: public/Mocks/users/components/`F055_EmptyState.png`.

---

## Ejecución de SQL y migraciones

Regla dura, sin excepciones implícitas: **Claude Code NUNCA ejecuta scripts SQL ni
comandos de migración** (`npm run migrate:club`, `npm run esquema:club`,
`supabase db push`, `node-pg-migrate` directo, `psql`, o cualquier otra vía que
aplique cambios sobre una base de datos — local, `.env.test`, o la de cualquier
club). El usuario los ejecuta personalmente. Esto incluye explícitamente el club
"local" (`.env.local.desa`): no asumas que "en local" es seguro. Desde la
feature #785, `npm run migrate`/`migrate:down` a secas ya no existen (abortan):
aplicaban en lo que apuntara `.env.local`, normalmente Producción.

Claude Code SÍ puede: crear el archivo de migración con `node-pg-migrate create`,
escribir su contenido (`-- Up Migration` / `-- Down Migration`), y hacer
`--dry-run` (de solo lectura, no aplica nada) para informar al usuario de qué
está pendiente.

La única excepción es que el usuario pida expresamente, en ese mismo turno, que
Claude ejecute un comando concreto contra un entorno concreto — esa autorización
no se extiende a turnos futuros ni a otros entornos.

(Incidente: 2026-09-08, techdebt #31 — `npm run migrate` se ejecutó pensando que
apuntaba a local y en realidad aplicó el rename directamente en Producción.)

---

# Documentación del proyecto

| Documento | Cuándo leerlo |
|-----------|---------------|
| docs/ARCHITECTURE.md | Estructura del código y componentes |
| docs/CURRENT_STATE.md | Funcionalidades actualmente implementadas |
| docs/DATABASE.md | Esquema SQL, RLS y funciones |
| docs/TODO.md | Backlog pendiente |
| docs/INSTALACION_CLUB.md | Dar de alta un club nuevo y mantener todos los clubes al día con cada migración |
| docs/PROJECT_HISTORY.md | Solo cuando el contexto histórico sea relevante |
| compliance/README.md | Protección de datos (RGPD): registro de actividades, política de privacidad, contratos, conservación — al tocar datos personales, proveedores o permisos |

No leer nunca `docs/HANDOFF_PROMPT.md` como fuente de contexto.

## Lectura eficiente

Lee únicamente la documentación necesaria para la tarea actual.

No consultes `docs/PROJECT_HISTORY.md` salvo que el usuario solicite contexto histórico o la tarea dependa de decisiones de diseño anteriores.

---

# Identificación del trabajo

Las ramas siguen el formato:

- bugfix/<id>-descripcion
- feature/<id>-descripcion
- techdebt/<id>-descripcion
- analysis/<id>-descripcion

Al detectar el tipo de rama, consulta `docs/WORKFLOW.md` y sigue exclusivamente el protocolo correspondiente antes de implementar.

`analysis/<id>` es distinto a los otros tres: no implementa código. Parte de una
issue que describe una necesidad todavía sin desglosar y termina generando una o
varias issues nuevas de tipo `feature`, `bugfix` o `techdebt` (según corresponda),
listas para que una rama posterior de ese tipo las implemente siguiendo su propio
protocolo.

---

# Desarrollo

Durante cualquier tarea:

- Mantén actualizado el código antes que la documentación.
- Si modificas arquitectura, estado funcional, base de datos o backlog, sincroniza su documento correspondiente.
- Si la tarea afecta SQL, consulta también `docs/CI.md`.

## Rangos de fecha en consultas SQL

Regla dura: cualquier límite de rango de fecha que se compare contra una
columna `timestamptz` (`fecha_hora >= $1 and fecha_hora < $2`, típicamente
"hoy", "esta semana" o un rango `desde`/`hasta`) debe construirse con
`construirFechaHora`/`construirFechaHoraDeHoy` (`lib/zonaHoraria.ts`), nunca
con un template literal sin offset como `` `${fecha}T00:00:00` ``.

La sesión de Postgres corre en UTC por defecto, así que ese literal sin
offset se interpreta como medianoche UTC, no medianoche en Europe/Madrid —
con CEST/CET, cualquier evento entre la medianoche real de Madrid y la 1-2
de la madrugada desaparece del rango. Para el límite superior, usar
exclusivo con el día siguiente (`construirFechaHora(sumarDias(fecha, 1),
'00:00')`), no `<=` con `'23:59:59'`.

(Incidente: bugfix #394 — el mismo patrón roto apareció, sin relación entre
sí, en 8 archivos: `app/entrenador/page.tsx`, `app/admin/cuadrante/page.tsx`,
`app/entrenador/cuadrante/page.tsx`, `app/admin/estadisticas/page.tsx`,
`app/admin/reasignaciones/page.tsx`, `lib/generarSesiones.ts`,
`lib/resumen/obtenerAgendaHoy.ts` y
`lib/calendario/obtenerSemanaEntrenamientos.tsx`. Al escribir o revisar
cualquier consulta con un rango de fecha nueva, comprobar que no reintroduce
este mismo patrón.)

## Tests

- Durante el desarrollo y las iteraciones, ejecuta únicamente la suite mínima relevante para el cambio.
- Antes de realizar el commit, ejecuta solo los tests relacionados con el
  cambio: `git fetch` y `npm run test:cambios` (`vitest run --changed
  origin/main`: los tests que importan, directa o indirectamente, lo que
  cambia respecto a `main`, incluidos los ficheros sin commit y los propios
  tests nuevos o modificados). Techdebt #746.
- Ejecuta la suite completa (`npm run test`) en local solo cuando el
  análisis de imports no basta: cambios SQL (migraciones, `docs/schema.sql`,
  RLS, funciones); cambios de configuración o infraestructura de tests
  (`package.json`, `package-lock.json`, `vitest.config.*`, `tests/setup/**`,
  `next.config.ts`, `tsconfig*.json`, `.env.*`); o cambios en módulos muy
  compartidos (`lib/db/`, `lib/auth/`, `components/ui/`, `layout/`).
- La comprobación definitiva es la suite completa que GitHub Actions lanza
  en la PR: si falla allí, se corrige en la misma rama.
- Evita ejecutar repetidamente la suite completa cuando una suite específica sea suficiente.
- Consulta `docs/TESTING.md` para conocer la estrategia, comandos y convenciones de testing del proyecto.
- Regla dura: **todo test que genere datos en base de datos debe borrarlos
  al finalizar** — los que crea directamente y los que crea la acción/ruta
  probada o sus triggers (familias que da de alta una API, filas de
  `auditoria_datos_personales`, cambios sobre los usuarios base de
  `USUARIOS_PRUEBA`) — y dejar como estaban los datos que no son de prueba
  que la acción probada modifique (p. ej. la sincronización de todas las
  competiciones activas). Registrar cada fila para su borrado nada más crearla
  (`registroDeLimpieza()`), nunca como última línea del `it`. Al escribir o
  revisar un test que escriba en la base, comprobar que no deja filas:
  contar las tablas afectadas antes y después de ejecutar ese fichero. Ver
  `docs/TESTING.md` §"Limpieza de datos de prueba".
  (Incidente: feature #637 — miles de `personas`, `familias` y filas de
  auditoría acumuladas en local por tests que no las borraban.)