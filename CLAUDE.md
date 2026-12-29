# Rotamos · Claude Code

Aplicación de gestión de clubes de voleibol (entrenamientos, partidos,
material, personas, ligas). El primer club es el Club Voleibol Collado
Villalba; cada club tiene su propio proyecto de Supabase.

## Stack tecnológico

- Next.js (App Router) — ver `AGENTS.md`: la versión trae cambios respecto a lo conocido.
- React + TypeScript
- PostgreSQL / Supabase (Postgres directo con `pg`; Storage)
- Recursos gratuitos, con una sola excepción: Vercel en plan Pro (su DPA solo cubre Pro y Enterprise; ver `docs/DECISIONES.md`)

## Fuentes de verdad

En caso de contradicción, prevalece siempre este orden:

1. Código del repositorio
2. docs/schema.sql
3. Documentación sincronizada

Nunca inventes tablas, funciones SQL, RLS, endpoints ni comportamiento que no exista en el código.

Las decisiones ya tomadas están en `docs/DECISIONES.md`: no se reabren salvo que la usuaria lo pida.

---

## Diseño (obligatorio)

Antes de modificar cualquier componente visual, lee `docs/DESIGN.md` (sistema
de diseño) y, si existe, la especificación de la pantalla en `docs/pantallas/`.

### Referencia visual

La referencia oficial es el mockup institucional del Club Voleibol Collado
Villalba (épica #72). No diseñes como un dashboard SaaS. Diseña como una
aplicación deportiva editorial.

### Reglas obligatorias

- Fondo global marfil (`#F5F5F0`).
- Cabecera verde institucional.
- Títulos en Oswald, mayúsculas (Anton se evalúa aparte en la techdebt #201;
  hasta que se resuelva, todo el sistema de diseño usa Oswald).
- Texto en Inter.
- Radio máximo 8px (excepciones de círculos y píldoras de mockup: `docs/DESIGN.md` §4).
- Bordes visibles de 1px.
- Sin sombras salvo modales y popovers.
- Navegación: `AdminSidebar` en Admin y Entrenador en desktop/tablet; tabs
  con línea inferior solo en Deportista/Familia. En móvil, Admin y
  Entrenador usan `BottomNav` + pantalla «Más» (sin sidebar).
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

Antes de crear un componente, búscalo en **`docs/COMPONENTES.md`** (catálogo
de lo que existe, dónde vive y sus reglas de uso). Prioriza siempre lo que
ya existe en `components/ui/` y `layout/`: AppHeader, TopTabs, PageHeader,
AppLayout, PrimaryButton, SecondaryButton, StatusBadge, FormField,
WeekSelector, TrainingCard, DataTable, Modal, AdminPageHeader, SegmentTabs,
FilterBar, KpiCard, EmptyState, AdminSidebar, BottomNav.

No crear variantes nuevas si una existente puede adaptarse: se amplía con
props. Al crear o ampliar un componente reutilizable, se añade o actualiza
su fila en `docs/COMPONENTES.md`.

Todos los colores deben proceder de los tokens de `@theme` en
`app/globals.css` (clases Tailwind `bg-club`, `text-danger`, etc. — ver
`docs/DESIGN.md` §2), nunca de un hex suelto. Iconos: únicamente
`lucide-react`.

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

Referencia visual obligatoria: docs/mockups/users/components/`F055_EmptyState.png`.

---

## Ejecución de SQL y migraciones

Regla dura, sin excepciones implícitas: **Claude Code NUNCA ejecuta scripts SQL ni
comandos de migración** (`npm run migrate:club`, `npm run esquema:club`,
`supabase db push`, `node-pg-migrate` directo, `psql`, o cualquier otra vía que
aplique cambios sobre una base de datos — local, `.env.test`, o la de cualquier
club). La usuaria los ejecuta personalmente. Esto incluye explícitamente el club
"local" (`.env.local.desa`): no asumas que "en local" es seguro.
`npm run migrate`/`migrate:down` a secas no existen (abortan): aplicaban en lo
que apuntara `.env.local`, normalmente Producción.

Claude Code SÍ puede: crear el archivo de migración con `node-pg-migrate create`,
escribir su contenido (`-- Up Migration` / `-- Down Migration`), y hacer
`--dry-run` (de solo lectura, no aplica nada) para informar de qué
está pendiente.

La única excepción es que la usuaria pida expresamente, en ese mismo turno, que
Claude ejecute un comando concreto contra un entorno concreto — esa autorización
no se extiende a turnos futuros ni a otros entornos.

(Incidente del 2026-09-08, techdebt #31: `npm run migrate` se ejecutó pensando
que apuntaba a local y aplicó el cambio directamente en Producción.)

---

# Documentación del proyecto

Mapa completo: `docs/README.md`. Lee únicamente la documentación necesaria
para la tarea actual.

| Documento | Cuándo leerlo |
|-----------|---------------|
| docs/WORKFLOW.md | Siempre que se trabaje en una rama o se creen issues: protocolo por tipo, cierre de rama (commit, PR, merge) |
| docs/DECISIONES.md | Antes de proponer un cambio de enfoque: decisiones vigentes |
| docs/ARCHITECTURE.md | Estructura del código, patrones y variables de entorno |
| docs/CURRENT_STATE.md | Funcionalidades actualmente implementadas |
| docs/DATABASE.md | Esquema SQL, RLS y funciones |
| docs/DESIGN.md | Sistema de diseño y anatomía de los componentes canónicos |
| docs/COMPONENTES.md | Catálogo de componentes existentes |
| docs/pantallas/ | Especificación de cada pantalla o módulo |
| docs/TESTING.md / docs/CI.md | Tests, migraciones, CI y entornos por club |
| docs/INSTALACION_CLUB.md | Dar de alta un club nuevo y mantener todos los clubes al día con cada migración |
| docs/PROJECT_HISTORY.md | Solo cuando el contexto histórico sea relevante |
| compliance/README.md | Protección de datos (RGPD): registro de actividades, política de privacidad, contratos, conservación — al tocar datos personales, proveedores o permisos |

El backlog vive solo en GitHub (proyecto «Voleibol App»); `docs/TODO.md` es
un índice, no un backlog.

No consultes `docs/PROJECT_HISTORY.md` salvo que la usuaria solicite contexto histórico o la tarea dependa de decisiones de diseño anteriores.

---

# Identificación del trabajo

Las ramas siguen el formato:

- bugfix/<id>-descripcion
- feature/<id>-descripcion
- techdebt/<id>-descripcion
- analysis/<id>-descripcion

Al detectar el tipo de rama, consulta `docs/WORKFLOW.md` y sigue exclusivamente el protocolo correspondiente antes de implementar, y su sección «Cierre de una rama» al terminar.

`analysis/<id>` es distinto a los otros tres: no implementa código. Parte de una
issue que describe una necesidad todavía sin desglosar y termina generando una o
varias issues nuevas de tipo `feature`, `bugfix` o `techdebt` (según corresponda),
listas para que una rama posterior de ese tipo las implemente siguiendo su propio
protocolo.

Reglas de Git que no se negocian (detalle en `docs/WORKFLOW.md`): **commit solo
cuando la usuaria lo pide** en ese turno; la PR lleva `Closes #<id>`; una issue
cada vez.

---

# Desarrollo

Durante cualquier tarea:

- Mantén actualizado el código antes que la documentación.
- Si modificas arquitectura, estado funcional, base de datos, diseño o decisiones, sincroniza su documento correspondiente.
- Si la tarea afecta SQL, consulta también `docs/CI.md`.
- Las `page.tsx` y los `layout.tsx` no llevan SQL: cada consulta va a una función de `lib/<dominio>/` con su tipo de fila exportado, y la página solo la compone (ver `docs/ARCHITECTURE.md` §Patrones). Lo comprueba `tests/lib/paginasSinSql.test.ts`.
- Una página abre las menos transacciones posibles: si lee de varias funciones, las agrupa con `conLecturasAgrupadas(() => Promise.all([...]), usuarioId)`, y lo que escribe va fuera (`fueraDeLecturasAgrupadas()` o después de leer). Lo que piden a la vez el layout y la página se lee con `cache()`. Ver `docs/ARCHITECTURE.md` §«Transacciones por petición». Lo vigila `tests/lib/transaccionesPorPagina.test.ts` (máximo de transacciones por página; subir un límite se justifica en la PR): una página nueva entra en su tabla. Ver `docs/TESTING.md` §«Transacciones por página».
- Tras una Server Action la pantalla se recarga con `refresh()` (`next/cache`) dentro de la propia acción, no con `router.refresh()` en el componente (una segunda petición). Un `router.refresh()` solo se queda después de un `fetch`, con `router.push` o si la recarga es diferida a propósito, y lleva encima `// refresh-cliente: <motivo>`. Ver `docs/ARCHITECTURE.md` §Patrones («Recarga de la pantalla tras una acción»); lo comprueba `tests/lib/refrescoDesdeAcciones.test.ts`.
- Una Server Action con permiso se escribe con `accionConPermiso` (`lib/actions/accion.ts`; `accionConSesion` / `lecturaConPermiso` / `autorizarPermiso` según el caso) y no importa `obtenerUsuarioActual` ni `comprobarPermiso` a mano ni define su propio `autorizar()` (lo comprueba `tests/lib/accionesConAutorizacionComun.test.ts`); nunca devuelve `error.message` de `pg`: los errores salen con `traducirErrorBD` / `errorDeAccion`, un mensaje propio se lanza como `ErrorDeNegocio` (nunca un `new Error` suelto) y los logs llevan solo `datosSeguros(error)` (en todo lo que corre en el servidor, no solo en las acciones); los UUID y enteros de entrada se validan con `lib/validacion.ts`. Ver `docs/ARCHITECTURE.md` §Patrones («Server Actions: autorización y errores»); lo comprueba `tests/lib/erroresSinDetallesInternos.test.ts`.
- Lo que cualquiera puede pedir en bucle se escribe pensando en eso: una ruta pública no repite trabajo caro (`sharp`, Storage) ni deja de guardar su `404` (`iconoClubGuardado`, `respuestaApiLiga`); un email a una dirección que elige quien lo pide pasa por un límite de `lib/auth/limiteIntentos.ts` y su respuesta no revela si esa dirección ya tiene cuenta (`solicitarCambioEmail`); una ruta que crea filas con un id del cliente comprueba antes que el id existe (escudos). Un email nuevo entra en `EMAILS` de `tests/lib/emailsConLimite.test.ts`; el resto lo frena el Firewall de Vercel de cada club. Ver `docs/ARCHITECTURE.md` §Patrones («Límite de peticiones y abuso») y `docs/INSTALACION_CLUB.md` §15; lo comprueba `tests/lib/emailsConLimite.test.ts` (techdebt #1039).
- Toda conexión a Postgres va con TLS verificado fuera de local: un `Pool`/`Client` de `pg` se crea con `opcionesConexion(url)` de `lib/db/conexionSegura.ts` y lo que solo acepta una URL (`node-pg-migrate`, `supabase db push`) recibe `urlConTls(url)`; nunca `rejectUnauthorized: false` ni `sslmode` en las URLs. La CA de Supabase está en `certificados/supabase-ca.crt`. Ver `docs/ARCHITECTURE.md` §Patrones («Conexión a Postgres con TLS»); lo comprueba `tests/lib/conexionesPostgresConTls.test.ts` (techdebt #1034).
- Quién hace la petición se sabe solo con `obtenerUsuarioActual()` (`lib/auth/sesion.ts`), que ya deja fuera una cuenta desactivada o con la contraseña temporal pendiente: nadie más lee la cookie de sesión ni `sesiones_autenticacion` (salvo `proxy.ts`, con `resolverSesion`), y la sesión sin filtrar (`obtenerSesionActual`) solo la usa `cambiarContrasenaInicial`. Una sesión solo se abre con `abrirSesionTrasCredenciales` (`lib/auth/verificacionPendiente.ts`), que pide antes el código de la verificación en dos pasos a quien la tiene (techdebt #1056); nadie más llama a `crearSesion`. Fijar una contraseña cierra sesiones y enlaces con `revocarAccesosUsuario`, y una contraseña elegida por la persona pasa por `comprobarContrasenaElegida` (Have I Been Pwned). Ver `docs/ARCHITECTURE.md` §Autenticación; lo comprueba `tests/lib/sesionEnUnSitio.test.ts` (techdebt #1042).
- Toda acción `'use server'` y toda ruta de `app/api` comprueba sesión, permiso o secreto de cron en el propio punto de entrada, y sin sesión no toca la base (ni para leer la zona del club); lo público a propósito va en `PUBLICAS` de `tests/setup/puntosDeEntradaServidor.ts` con su motivo. Una función SQL de permisos nueva entra en `FUNCIONES_SQL` de `tests/rpc/matrizPermisosSql.test.ts`. Ver `docs/ARCHITECTURE.md` §Patrones y `docs/TESTING.md` §«Autorización de las Server Actions»; lo comprueban `tests/lib/autorizacionAcciones.test.ts`, `tests/lib/autorizacionAccionesAnonimo.test.ts` y `tests/rpc/matrizPermisosSql.test.ts` (techdebt #895).
- Los emails HTML se componen con `componerEmail` y sus bloques de `lib/email/plantilla.ts` (contenedor, título, pie y escapado de HTML en un solo sitio) y los colores de `obtenerColoresEmail()`: un email nuevo solo aporta su contenido, nunca su propio `<h2>`, contenedor o pie. Ver `docs/ARCHITECTURE.md` §Patrones («Emails»); lo comprueba `tests/lib/coloresEmail.test.ts`.
- Los tipos se comprueban solo en CI: `next build` lleva `typescript.ignoreBuildErrors` (el type check del build de Vercel agotaba la memoria) y el job «Tipos y compilación» ejecuta `npx tsc --noEmit` y el de la web pública; ese paso no se quita ni se vuelve a activar el type check del build. Ver `docs/CI.md` §«Tipos y compilación»; lo comprueba `tests/lib/tiposSoloEnCi.test.ts` (bugfix #1052).
- Lo que se repetía con otro nombre vive en un solo sitio: fechas en `lib/formatoFecha.ts` (`fechaCortaDeDia`…), `diaSemanaDe` en `lib/zonaHoraria.ts`, `DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS` (nunca `?? 90`), minutos y solapamiento en `lib/minutosHorario.ts` y los campos de formulario en `CampoTexto`/`CampoSelect`/`CampoAreaTexto` (`components/ui/Campo.tsx`), sin copiar la clase a mano. Ver `docs/ARCHITECTURE.md` §Patrones («Utilidades comunes»); lo comprueba `tests/lib/utilidadesComunesSinCopias.test.ts`.
- Un email se valida solo con `esEmailValido` / `validarEmailOpcional` de `lib/validacionEmail.ts` (altas, importación CSV, cambio de email, contactos), nunca con una expresión regular propia ni un `includes('@')`; el remitente de un email sale de `remitente()`, que devuelve un objeto `{ name, address }`, nunca un `"${nombre}" <…>` a mano. Ver `docs/ARCHITECTURE.md` §Patrones («Utilidades comunes»); lo comprueba `tests/lib/utilidadesComunesSinCopias.test.ts` (techdebt #1037).
- Ningún fichero de `app/`, `lib/`, `components/` o `layout/` pasa de ~400 líneas: se divide por responsabilidad (acciones por subdominio, una pestaña por fichero, subcomponentes y hooks por flujo, la carga de datos de una página en `lib/`); si tiene motivo para seguir grande, lleva en el propio fichero una nota «supera las ~400 líneas a propósito» con el motivo. Ver `docs/ARCHITECTURE.md` §Patrones («Tamaño de los ficheros»); lo comprueba `tests/lib/ficherosSinExcesoDeLineas.test.ts`.
- Alta y edición de lo mismo no son dos copias: la lógica va en un hook o una función de `lib/` y los campos en un componente común que recibe lo que cambia (modo, placeholders, texto de confirmación…); un menú `⋮`, la subida de CSV, los filtros por fechas y el modal con formulario que se guarda se reutilizan de `components/ui/` (`MenuAcciones`, `SubidaCSV`, `FiltrosPorFechas`, `ModalFormularioGuardado`). La duplicación total no puede pasar del 1,5 % (`npm run duplicacion`, jscpd). Ver `docs/ARCHITECTURE.md` §Patrones («Alta y edición comparten implementación»); lo comprueba `tests/lib/duplicacionConUmbral.test.ts` y el job `componentes` de CI.
- Lo que dos roles hacen igual se escribe una vez: los `layout.tsx` de área usan `cargarLayoutArea` + `LayoutArea`, el Cuadrante es `VistaCuadrante`, el Calendario de Deportista/Familia `VistaCalendarioEquipos` y «Más» `PantallaMas`; cada `page.tsx` solo decide qué carga, qué tarjetas y qué acciones lleva su rol. Ver `docs/ARCHITECTURE.md` §Patrones («Pantallas gemelas por rol»); lo comprueba `tests/lib/pantallasGemelasSinCopias.test.ts`.
- Un partido entre dos equipos del club (derbi) es una fila por equipo y las listas de partidos de varios equipos lo muestran **una sola vez** y con los dos nombres resaltados, con la regla única de `lib/competiciones/derbis.ts` (`derbisDeLasClaves`, `sinDerbisRepetidos`, `PartidoAdmin.derbiClave`), para liga, federado y ADS; una lista nueva no reconoce los derbis por su cuenta. Ver `docs/ARCHITECTURE.md` §Patrones («Derbi: dos equipos del club»); lo comprueba `tests/lib/derbis.test.ts` (feature #1089).
- Los adaptadores de federación (`FMVBAdapter`, `RFEVBAdapter`…) son clases independientes: lo que comparten (el backend de Fontventa) vive en `ClienteFontventa` y se usa por composición, nunca por herencia ni copiando bloques; un adaptador no hace `fetch` propio. Ver `docs/ARCHITECTURE.md` §Patrones («Adaptadores de federación»); lo comprueba `tests/lib/adaptadoresFederacionSinCopias.test.ts`.
- La web pública (GitHub Pages, sin cabeceras) lleva su CSP en un `<meta>` que inserta `scripts/web-publica/csp.mjs` en cada HTML: no carga nada de otro origen (scripts, estilos, fuentes, imágenes, `connect-src`) salvo las `appUrl` de `WEB_PUBLICA_CLUBES`; lo que necesite otro origen se añade ahí, y `datos.json` nunca lleva datos de personas. Ver `docs/CI.md` §«CSP de la web pública y ajustes de GitHub»; lo comprueban `tests/lib/cspWebPublica.test.ts` y `tests/lib/datosWebPublicaSinPersonas.test.ts` (techdebt #1036).
- Todo job de `.github/workflows/` lleva `timeout-minutes` (unas 3 veces el máximo medido) y los `curl` de los crons llevan `--max-time`. Ver `docs/CI.md` §«Límite de tiempo de los jobs»; lo comprueba `tests/lib/workflowsConTimeout.test.ts`.
- Toda acción de `.github/workflows/` se fija por SHA completo con su versión en comentario (`uses: actions/checkout@<sha> # v7.0.1`; sin acciones de terceros), un secreto va solo en el paso que lo usa (nunca en el `env` del job ni en un paso con `npm ci`) y un job con secretos instala con `npm ci --ignore-scripts`. Ver `docs/CI.md` §«Cadena de suministro de GitHub Actions»; lo comprueba `tests/lib/workflowsCadenaDeSuministro.test.ts` (techdebt #1038).
- En una política de RLS, toda función va envuelta en `(select …)` (`USING ((select app_es_sistema()))`): se evalúa una vez por consulta y no por fila. Las tablas de credenciales y seguridad (`credenciales_usuario`, `sesiones_autenticacion`, `tokens_credencial`, `intentos_acceso`, `historial_intentos_acceso_bloqueado`) solo se tocan desde `conTransaccionSistema`. Ver `docs/DATABASE.md` §«Row Level Security»; lo comprueba `tests/rpc/rlsReal.test.ts`, que además exige que ninguna política lo permita todo (`USING (true)`), y las de credenciales, `tests/rpc/rlsRealSistema.test.ts`.
- El contacto de las personas (`telefono`, `email`, `direccion`, fecha de nacimiento) y el email de una cuenta no se leen de `personas` ni de `usuarios` (`app_voleibol` no tiene `SELECT` en esas columnas) sino de `personas_completas` y `usuarios_completos`; la contraseña y el `google_id` viven en `credenciales_usuario`, solo del camino de sistema (`lib/auth/credenciales.ts`; quien gestiona personas solo fija la contraseña con `fijar_contrasena_usuario()`), y una cuenta no actualiza su propia fila de `usuarios`. Una columna nueva de `personas`/`usuarios` nace sin `SELECT`. Ver `docs/DATABASE.md` §«Datos personales de mínimo privilegio» y `docs/ARCHITECTURE.md` §Patrones; lo comprueban `tests/lib/contactoPorVistas.test.ts` y `tests/rpc/rlsRealDatosPersonales.test.ts` (techdebt #1041).
- Toda clave foránea nueva lleva en la misma migración un índice que empiece por sus columnas (`idx_<tabla>_<columnas>`; parcial solo con `WHERE "<columna>" IS NOT NULL`), salvo las excepciones justificadas (`club_id`, tablas de catálogo, padre que nunca se borra). Ver `docs/DATABASE.md` §«Índices de las claves foráneas»; lo comprueba `tests/lib/clavesForaneasConIndice.test.ts`.
- `updated_at`/`actualizado_en` los mantiene el trigger `fijar_updated_at` (toda tabla nueva con la columna lo lleva; el código nunca escribe `updated_at = now()`). El pabellón de un evento se calcula solo con `pabellon_efectivo(cancha_id, pabellon_id)`, nunca con un `coalesce` a mano. Al escribir o modificar una lectura que une `sesiones`/`partidos` con `eventos`, `equipos`, `canchas` y `pabellones`, se usa (o se pasa a) `sesiones_detalle`/`partidos_detalle` en vez de repetir los joins: las consultas existentes se migran así, cuando se tocan. Una vista nueva va `WITH (security_invoker = true)` (salvo las de contacto de arriba y las `web_publica_*`) y `club_id` solo entra en una tabla nueva si su política lo necesita. Ver `docs/DATABASE.md` §«Convenciones para tablas nuevas» y §«Pabellón efectivo»; lo comprueban `tests/rpc/estructuraBase.test.ts` y `tests/lib/estructuraBaseEnUnSitio.test.ts`.
- Una incidencia es su operación (estado, descripción, ubicación, fechas, quién la reporta y la resuelve) más el detalle de `incidencias` (subtipo, foto, balones), con el mismo id: se da de alta con `crear_incidencia()` (`altaIncidencia()` de `lib/operaciones/altaIncidencia.ts` desde el código), su estado se cambia en `operaciones` y se borra borrando la operación; nada copia datos de una tabla a la otra. Ver `docs/DATABASE.md` §«Operaciones e incidencias»; lo comprueban `tests/rpc/estructuraBase.test.ts` y `tests/lib/estructuraBaseEnUnSitio.test.ts`.
- Toda tabla nueva y todo bucket de Storage nuevo se nombran en `compliance/09-politica-conservacion.md` con su regla de conservación (borrar, resumir y borrar, anonimizar, conservar a propósito o «no crece con el uso»); si se borra o anonimiza, lo aplica la purga diaria (`purgar_datos_vencidos()` / `lib/compliance/purgarDatosVencidos.ts`) con su test. Ver `docs/DATABASE.md` §«Convenciones para tablas nuevas»; lo comprueba `tests/lib/conservacionPorTabla.test.ts`.
- Toda columna numérica nueva (contador, duración, dorsal, marcador…) lleva en la misma migración un `CHECK` con su rango, y el código valida ese mismo rango con un único validador de `lib/` que comparten el formulario, la Server Action y la importación. Una restricción sobre una tabla con datos se añade `NOT VALID` y se valida en la misma migración tras una consulta de diagnóstico. Ver `docs/DATABASE.md` §«Restricciones de integridad»; lo comprueba `tests/lib/columnasNumericasConCheck.test.ts`.
- Una imagen o foto que sube una persona no llega a Storage tal cual: se recodifica con `sharp` (contenido real, sin EXIF/GPS, tamaño acotado) con `procesarImagenClub` o `procesarFotoIncidencia`, y el navegador la reduce antes con `reducirImagen`/`reducirFoto`. Toda imagen (también escudos e iconos) se abre con `abrirImagen` de `lib/recodificarImagen.ts`, el único fichero que importa `sharp`, con el tope de píxeles. Ver `docs/ARCHITECTURE.md` §Patrones («Imágenes y fotos que sube una persona»); lo comprueba `tests/lib/subidasDeImagenesProcesadas.test.ts`.
- Un módulo que lee un secreto (`lib/db/pool.ts`, `lib/supabaseAdmin.ts`, `lib/auth/google.ts`, `lib/auth/secretoCron.ts`) empieza por `import 'server-only'`; los tests lo resuelven a vacío (`vitest.config.mts`) y todo script `tsx` de `package.json` va con `--conditions=react-server`. Una celda de un CSV que genera la app se compone con `celdaCSV` (`lib/csv.ts`, neutraliza las fórmulas). Ver `docs/ARCHITECTURE.md` §Patrones («Módulos con secretos solo en el servidor», «CSV que genera la app»); lo comprueban `tests/lib/modulosConSecretosServerOnly.test.ts` y `tests/lib/csv.test.ts` (techdebt #1043).
- Una confirmación es un modal (`useConfirmacion`/`ModalConfirmacion` de `components/ui/`), nunca `confirm()`/`alert()`; un estado sin datos, un `EmptyState` (con `sinMarco` dentro de una tabla o modal); una insignia, `StatusBadge`; un botón, `PrimaryButton`/`SecondaryButton`; y los iconos solo llevan `strokeWidth` 1.5, 1.75, 2.25 o 2.5. Ver `docs/DESIGN.md` §ModalConfirmacion; lo comprueba `tests/lib/designSystemSinDesviaciones.test.ts`.
- Un campo de formulario nunca quita el contorno de foco con `focus:outline-none`: lleva `foco-campo` (`app/globals.css`; `CampoTexto`/`CampoSelect`/`CampoAreaTexto` ya lo traen), y un `Modal` gestiona solo el foco (entrada, trampa de Tab, devolución, scroll) y tiene siempre nombre accesible (`titulo` o `etiqueta`). Los componentes base de `components/ui/` pasan `axe` (`tests/components/AccesibilidadComponentesBase.test.tsx`; un componente base nuevo entra ahí). Ver `docs/DESIGN.md` §Modal y §«Campos de formulario»; lo comprueba `tests/lib/focoVisibleEnCampos.test.ts`.
- Fusionar en `main` publica en los dos clubes a la vez (Vercel, sin previews: `vercel.json` solo despliega `main`, lo comprueba `tests/lib/vercelSoloMain.test.ts`): la PR que se publica sube `version` en `package.json` y `package-lock.json` (minor en una feature, patch en un bugfix o en una techdebt que cambia lo publicado aunque no se vea), y si lleva migraciones, la usuaria las aplica club a club antes de fusionar. Ver `docs/WORKFLOW.md` §«Publicar una versión»; lo comprueba `tests/lib/versionCoherente.test.ts`.
- Cuando una mejora técnica fija una forma de hacer las cosas, queda como buena práctica para lo que venga después (`docs/WORKFLOW.md` §«Convenciones nuevas»).
- La documentación y los comentarios describen el estado actual; la historia va en la issue o la PR (`docs/WORKFLOW.md` §«Estilo de la documentación»).

## Rangos de fecha en consultas SQL

Regla dura: cualquier límite de rango de fecha que se compare contra una
columna `timestamptz` (`fecha_hora >= $1 and fecha_hora < $2`, típicamente
"hoy", "esta semana" o un rango `desde`/`hasta`) debe construirse con
`construirFechaHora`/`construirFechaHoraDeHoy` (`lib/zonaHoraria.ts`, con la
zona del club), nunca con un template literal sin offset como
`` `${fecha}T00:00:00` ``. En SQL, un filtro por día es un rango con
`zona_horaria_club()`, no `(fecha_hora at time zone …)::date = …`.

La sesión de Postgres corre en UTC por defecto, así que ese literal sin
offset se interpreta como medianoche UTC, no medianoche en la zona del club
— cualquier evento entre la medianoche real del club y esa hora desaparece
del rango. Para el límite superior, usar exclusivo con el día siguiente
(`construirFechaHora(zona, sumarDias(fecha, 1), '00:00')`), no `<=` con
`'23:59:59'`.

Zona horaria: nunca `'Europe/Madrid'` escrito a mano ni la zona del proceso.
Fechas y horas se formatean solo con `lib/formatoFecha.ts`, con la zona de
`obtenerZonaClub()`/`zonaClubDe(client)` (servidor) o `useZonaClub()`
(cliente) — ver `docs/ARCHITECTURE.md` §«Zona horaria del club».

(Incidente: bugfix #394 — el mismo patrón roto apareció, sin relación entre
sí, en 8 archivos. Al escribir o revisar cualquier consulta con un rango de
fecha nueva, comprobar que no lo reintroduce.)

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
- Un test de componentes no quita los stubs globales en su propio `afterEach` (`vi.unstubAllGlobals()`): lo hace `tests/components/setup/setupTests.ts` después de `cleanup()`, y hacerlo antes deja sin `fetch`/`matchMedia` los efectos que React ejecuta al desmontar (bugfix #1023, `docs/TESTING.md` §«Tests intermitentes»; lo comprueba `tests/lib/testsComponentesSinUnstubPropio.test.ts`).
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
