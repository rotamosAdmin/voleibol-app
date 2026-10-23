# Arquitectura del proyecto

> Referencia de la estructura del código.
> Fuente de verdad: el propio repositorio.

## Alcance

Este documento describe la organización del código, sus patrones y la responsabilidad de cada módulo. El catálogo de componentes está en `docs/COMPONENTES.md` y las decisiones que explican estos patrones, en `docs/DECISIONES.md`.

Incluye:

- estructura de carpetas y patrones
- rutas
- utilidades compartidas
- relaciones entre módulos

No incluye:

- historia de bugs
- cronología de implementación
- decisiones descartadas
- backlog

Para el contexto histórico consultar `docs/PROJECT_HISTORY.md`.

## Estructura del código

Mapa por carpetas. El detalle de cada fichero está en su propio comentario
de cabecera; los componentes, en `docs/COMPONENTES.md`.

| Carpeta | Contenido |
|---|---|
| `proxy.ts` | Guarda de cada petición: sesión, rutas públicas, cuenta desactivada, cambio de contraseña inicial y acuse de privacidad (ver «Proxy»); pone la CSP con nonce (ver «Cabeceras de seguridad»). |
| `app/` | Rutas del App Router por área: `admin/`, `entrenador/`, `deportista/`, `familia/`, `arbitro/`, más las de acceso (`login`, `recuperar-contrasena`, `restablecer-contrasena`, `aceptar-invitacion`, `cambiar-contrasena-inicial`, `confirmar-email`, `acuse-privacidad`, `privacidad`, `sin-acceso`). Cada módulo agrupa su `page.tsx` (componente de servidor), sus componentes de pantalla y su `actions.ts` (Server Actions). `app/api/` tiene los Route Handlers (ver «APIs»); `app/[club]/` y los `*.publica.tsx`, la web pública estática; `app/design-system/` es una página de muestra solo para desarrollo (`notFound()` en producción). |
| `components/ui/` | Componentes genéricos del sistema de diseño. |
| `components/<dominio>/` | Componentes de un dominio usados desde varias áreas: `resumen`, `entrenador`, `deportista`, `partidos`, `ligas`, `pabellones`, `patrocinadores`, `cuenta`, `competiciones`, `cuadrante`, `webPublica`. |
| `layout/` | `AppLayout` (áreas con sesión) y `AuthLayout` (pantallas de acceso). |
| `lib/db/` | Conexión (`pool.ts`, rol `app_voleibol`) y transacciones (`conTransaccion`, `conTransaccionSistema`), más comprobaciones compartidas de escritura (temporada abierta, cancha disponible, fusión y compartición de horarios, altas en equipo). |
| `lib/auth/` | Identidad propia: sesiones, tokens, contraseñas, roles y matriz de permisos (`permisos.ts`), límite de intentos, Google, invitación, recuperación y cambio de email. |
| `lib/actions/` | Server Actions compartidas entre áreas (autenticación, cuenta propia, horarios, análisis del rival). |
| `lib/<dominio>/` | Lecturas y reglas de negocio por dominio: `calendario`, `competiciones` (servicio de sincronización y adaptadores de federación/liga en `proveedores/`), `compliance`, `deportista`, `entrenador`, `estadisticas`, `familia`, `ligas`, `operaciones`, `pabellones`, `partidos`, `personas`, `reasignaciones`, `resumen`, `temporadas`, `webPublica`, `email`, `mapas`, `design`. |
| `lib/*.ts` | Utilidades transversales: zona horaria y fechas (`zonaHoraria.ts`, `formatoFecha.ts`), catálogos (`clasificacionEquipos.ts`, `motivosCancelacion.ts`, `diasSemana.ts`…), club e identidad (`club.ts`, `identidadClub.ts`, `paletaClub.ts`), imágenes (`imagenesClub.ts`, `fotoIncidencia.ts`), emails de avisos (`notificarIncidencia.ts`) y tareas tras la respuesta (`segundoPlano.ts`), materialización de sesiones (`generarSesiones.ts`), `supabaseAdmin.ts` (solo Storage). |
| `public/` | Solo lo que la app sirve al ejecutarse: los logos de las federaciones (`organizadores/`) y el logo del pie de la web pública (`rotamos/`). Todo lo que hay aquí se publica: los mockups no van aquí. |
| `docs/mockups/` | Mockups de referencia del diseño (fuera de `public/` para que no se publiquen al desplegar). Se citan desde `docs/DESIGN.md`, `docs/pantallas/` y los comentarios de los componentes. |
| `migrations/` | Migraciones de `node-pg-migrate` (fuente de los cambios de esquema). `docs/schema.sql` es su volcado. |
| `supabase/` | Configuración de Supabase local, `seed.sql` de los tests y la baseline congelada en `supabase/migrations/`. |
| `scripts/` | Scripts de club (`club/`: arranque, migración por club, esquema inicial, instalación, web pública), compilación de la web pública (`web-publica/`) y SQL puntuales de limpieza que ejecuta la usuaria a mano. |
| `tests/` | Proyecto `integracion` (`lib/`, `rpc/`, `api/`, contra Supabase local) y proyecto `componentes` (`components/`, jsdom); utilidades en `setup/`. Ver `docs/TESTING.md`. |
| `compliance/` | Documentación RGPD (registro de actividades, política, contratos, conservación). |
| `docs/` | Documentación del proyecto; mapa en `docs/README.md`. |
| `.github/workflows/` | CI (`tests.yml`), crons que llaman a `/api/*` (cierre de sesiones, competiciones, partidos jugados, purga), publicación de la web pública, caché de `node_modules` y limpieza de Actions. Ver `docs/CI.md`. |

### Patrones

- **Lectura:** una `page.tsx` de servidor obtiene la sesión, comprueba el permiso con `exigirPermiso` antes de cualquier consulta (el `layout.tsx` del área también lo comprueba, pero layout y página se renderizan en paralelo: la página no puede depender de él) y llama a funciones de `lib/<dominio>/` que reciben un `PoolClient` o abren su `conTransaccion(fn, usuarioId)`. **Las páginas no llevan SQL** (ni los layouts): cada consulta vive en `lib/<dominio>/` con su tipo de fila exportado (el componente que pinta la fila lo reexporta si otros lo importan de él), y la página solo compone esas funciones dentro de su transacción. Lo comprueba `tests/lib/paginasSinSql.test.ts`. Los componentes cliente reciben los datos por props.
- **Escritura:** Server Actions (`'use server'`) que obtienen el usuario de la sesión, comprueban el permiso dentro de la misma transacción (`comprobarPermiso`) y devuelven `{ ok: true } | { ok: false, error }`. Sus argumentos son lo que mande el navegador, no lo que dicen sus tipos: los números se validan en la acción (p. ej. `esContadorBalonesValido`) y lo que puede deducirse en el servidor no se recibe del cliente (la pareja de un entrenamiento fusionado sale de `idSesionPareja`/`ocurrenciaPareja`, `lib/db/fusionHorarios.ts`). Las reglas que deben cumplirse aunque se salte el código viven en funciones SQL `SECURITY DEFINER` o en restricciones de la base.
- **Base de datos:** todo acceso por `pg` con el rol `app_voleibol` (RLS). Sin usuario (login, crons, páginas públicas) se usa `conTransaccionSistema`, que debe poder encontrarse con `grep`.
- **Transacciones por petición (techdebt #899):** cada transacción cuesta, como mínimo, tres viajes al pooler (`BEGIN` y el contexto juntos, la consulta y `COMMIT`), así que una página abre las menos posibles:
  - Lo que piden a la vez el layout y la página se resuelve una vez por renderizado con `cache()` de React: `obtenerUsuarioActual()`, `obtenerIdentidad()`, `obtenerClubActual()` (la fila de `clubes` entera, de la que salen también `obtenerPaletaClub()`, `obtenerZonaClub()` y `obtenerDuracionEntrenamientoClub()`) y `obtenerPatrocinadoresAMostrar()`. `cache()` solo guarda dentro de un renderizado: en Server Actions, Route Handlers y `proxy.ts` cada llamada consulta, y nunca se comparte entre peticiones.
  - Las lecturas de una página van en una sola transacción con `conLecturasAgrupadas(() => Promise.all([...]), usuarioId)` (`lib/db/conTransaccion.ts`): toda `conTransaccion(…, usuarioId)` del mismo usuario que se ejecute dentro reutiliza su conexión, también la de las funciones de `lib/` que no reciben `client`. Las de sistema y las de otro usuario abren la suya. Solo para lecturas: un fallo tumba las demás, y lo que escribe y después avisa desde otra conexión (`asegurarSesionesDeHoy`) va en `fueraDeLecturasAgrupadas()`. Lo usan el Resumen de admin, Partidos (admin y entrenador), el Cuadrante de admin, la pantalla de sesión del entrenador (sus ajustes automáticos de estado y balones escriben y van después, cada uno en su transacción) y los inicios de Entrenador, Deportista y Familia. Una página cuyas lecturas ya van todas en una sola `conTransaccion` no lo necesita.
  - `proxy.ts` resuelve sesión, perfil y acuse pendiente en una sola transacción.
  - La conexión de la app (`DATABASE_URL_APP`) va por el Transaction pooler de Supabase (puerto 6543): no hay estado de sesión (`set_config(…, true)` es local a la transacción; sin `SET`, `LISTEN/NOTIFY`, cursores ni sentencias preparadas con nombre). Las migraciones siguen por el Session pooler (5432).
- **Recarga de la pantalla tras una acción (techdebt #964):** la Server Action llama a `refresh()` de `next/cache` cuando acaba bien (justo antes de devolver `{ ok: true }`) y el árbol actualizado vuelve en la misma respuesta; el componente cliente **no** llama a `router.refresh()`, que mandaría una segunda petición repitiendo layout y página. Reglas:
  - `refresh()` solo funciona dentro de una Server Action: lanza en un Route Handler, un Client Component o cualquier otro contexto. Una función compartida con un Route Handler no lo llama; lo hace la acción que la envuelve (por eso `revalidar()` de `app/admin/ligas/ligasComun.ts`, que solo usan acciones, sí lo incluye).
  - Se llama en las acciones que el usuario ve reflejadas en la pantalla en la que está. Un rechazo (`{ ok: false }`) no recarga, salvo que la acción haya escrito algo antes de fallar (`guardarDatosCuentaPropia` guarda el nombre aunque el correo falle; la sincronización con la federación deja historial aunque falle).
  - Se queda `router.refresh()` en el cliente, con una nota `// refresh-cliente: <motivo>` encima, cuando: viene después de un `fetch` a un Route Handler; va con `router.push` (sesión, salida de una ficha a la que ya no se accede); o la recarga está diferida a propósito (`ModalResultadoPartidoLiga` anota cada punto con `guardarMarcadorLiga`, que no recarga, y recarga al cerrarse). Lo comprueba `tests/lib/refrescoDesdeAcciones.test.ts`.
  - Una acción que recarga y a la vez deja de dar acceso a la pantalla actual (reasignar un partido o una sesión, suprimir una persona) no recarga: la pantalla se repintaría sin permiso antes de que el cliente navegue.
  - El componente que guarda una copia local de la prop con `useState` la sigue necesitando: la recarga trae props nuevas pero `useState` no las vuelve a leer (`OperacionesExplorer`, `PestanaIdentidad`). Con `refresh()` los datos nuevos llegan **antes** de que el cliente cierre el modal.
  - Varias acciones seguidas desde un bucle del cliente (`BloqueCompeticionesTemporada`, una sincronización por competición) recargan una vez cada una.
- **Server Actions: autorización y errores (techdebt #894):** una acción que necesita un permiso se escribe con `accionConPermiso(autorizacion, async (client, usuarioId) => …, opciones)` de `lib/actions/accion.ts` (no es un fichero `'use server'`): obtiene la sesión (un único mensaje de sesión caducada), abre la transacción, comprueba la autorización, captura los errores y devuelve `{ ok: false, error }` en castellano. `autorizacion` es un `Permiso` (`'gestionarDeportivo'`) o, cuando depende de a quién afecta o de la pertenencia, una función `(client, usuarioId) => Promise<boolean>` (`(client) => comprobarPermisoSobrePersonas(client, [personaId])`, `puedeEditarSesion`). `opciones` se construye con `opcionesAccion('No se ha podido guardar', { errorSinPermiso?, duplicado?, traducirError? })` (el log es «<acción>:» y el genérico «<acción>. Inténtalo de nuevo.»). El contrato de retorno de cada acción no cambia. Reglas:
  - **Nunca `error.message` en una respuesta.** El mensaje de `pg` lleva tablas, restricciones y valores (`Key (email)=(…) already exists`). `traducirErrorBD` (`lib/actions/erroresBD.ts`) traduce `23505`, `23503`, `23514`, `23502`, `22P02`, `40001`…; para el resto devuelve el genérico de la acción. Pasan tal cual el mensaje de un `ErrorDeNegocio` (lo lanza la acción para abortar la transacción con un texto pensado para la persona: `throw new ErrorDeNegocio('Esa temporada está cerrada.')`; un `new Error(…)` suelto sale como genérico) y el de un `raise exception` propio (`P0001`, o `23514`/`42501` puestos con `using errcode` y sin nombre de restricción). Un borrado usa `traducirError: (e) => mensajeErrorBorrado(e, nombre)`.
  - **Logs sin datos personales:** se registra `datosSeguros(error)` (tipo, código y restricción), nunca el error entero: `detail` y los parámetros van a los logs de Vercel, fuera de la app (`compliance/05`).
  - **Validaciones de entrada compartidas** en `lib/validacion.ts` (`esUuid`, `enteroNoNegativo`); no se copian expresiones regulares de UUID (lo comprueba `tests/lib/validacionSinCopias.test.ts`).
  - **Qué variante usar** (techdebt #989), de más a menos habitual:
    - `accionConPermiso`: toda la acción cabe en una transacción. La validación de entrada va **antes** (barata, sin abrir transacción); el `refresh()` / `revalidatePath` y el trabajo externo (federación, emails, Storage, `enSegundoPlano`) van **después**, solo si `resultado.ok`, nunca dentro de `fn`: la transacción aún no está confirmada y una recarga adelantada vería datos viejos. Si la transacción tiene que devolver datos para ese trabajo, `fn` devuelve `{ ok: true, …datos }` y el trabajo externo va en su propio `try/catch` con `errorDeAccion`.
    - `accionConSesion(fn, opciones)`: la autorización depende de datos que se leen en la propia transacción (los tutores de una familia) o son dos permisos alternativos (las acciones del árbitro): `fn` la comprueba.
    - `lecturaConPermiso(autorizacion, fn, sinAcceso)`: funciones que devuelven el dato y no `{ ok, error }` (la URL firmada de una foto, un historial); sin sesión o sin permiso devuelven `sinAcceso` y un fallo de la base se propaga.
    - `autorizarPermiso(permiso, error)`: solo la comprobación previa, cuando la acción abre después su propia transacción o tiene un tramo largo fuera de ella (procesar y subir imágenes, p. ej. `guardarIdentidadClub`, `guardarPatrocinador`, `guardarLiga`). Devuelve `{ ok: true, usuarioId }`.
  - **Autorizaciones compartidas:** las comprobaciones que no son un único permiso (entrenador o admin, entrenador o tutor, personas y deportivo a la vez, quien lleva un partido) viven en `lib/actions/autorizaciones.ts` y se pasan como `autorizacion`; una acción nueva con una combinación propia la añade ahí, no importa `comprobarPermiso` en su fichero.
  - **Una Server Action no importa `obtenerUsuarioActual` ni `comprobarPermiso`** ni define su propio `autorizar()`: todo pasa por `lib/actions/accion.ts`. Las únicas excepciones son las que no tienen sesión de usuario (login, solicitudes anónimas) o comprueban dos permisos alternativos dentro de `accionConSesion` (árbitro), y llevan su motivo en la lista `EXCEPCIONES` de `tests/lib/accionesConAutorizacionComun.test.ts`.
  - **Acciones que no necesitan el envoltorio** (sin permiso de rol, con varios `try/catch`, ficheros de `lib/`) usan `errorDeAccion(error, 'No se ha podido guardar', { duplicado? })`: registra `datosSeguros(error)` y devuelve `{ ok: false, error }`. Las rutas de `app/api/` hacen lo mismo con `datosSeguros` y `traducirErrorBD`. Un `new Error('texto para la persona')` dentro de una transacción o de una función de `lib/` llamada desde una acción es un `ErrorDeNegocio`; los fallos de la sincronización con una federación pasan por `mensajeDeSincronizacion` (enseña el error del proveedor, traduce el de la base).
  - La sesión caducada es siempre `ERROR_SESION_CADUCADA` (las rutas que responden 401 siguen con «No autenticado»).
  - `tests/lib/erroresSinDetallesInternos.test.ts` falla si un fichero `'use server'` o una ruta de `app/api/` concatena `.message` en una respuesta o vuelca el error entero con `console.error(texto, error)`. `tests/lib/accionesConAutorizacionComun.test.ts` falla si un fichero `'use server'` fuera de la lista de excepciones importa `obtenerUsuarioActual` o `comprobarPermiso`, o define un `autorizar()` / `cuentaDeLaSesion()` propio.
  - **Todo punto de entrada llega a una comprobación (techdebt #895).** Cada función exportada de un fichero `'use server'` y cada `GET`/`POST`/… de `app/api` llama —ella o una función de su mismo fichero— a `obtenerUsuarioActual`, a un envoltorio de `lib/actions/accion.ts`, a `comprobarPermiso`/`comprobarPermisoSobrePersonas`/`exigirPermiso` o a `autorizadoComoCron`; la puerta va en el punto de entrada, no en una función de `lib/`. Lo público a propósito (login, recuperación con token, API pública de liga, privacidad, icono) va en `PUBLICAS` de `tests/setup/puntosDeEntradaServidor.ts` con su motivo, y un envoltorio de módulo que agrupa el permiso de varias acciones (`escribirEnEdicion`), en `ENVOLTORIOS`. Sin sesión no se toca la base: lo que haya que leer antes de comprobar el permiso (la zona del club para validar una fecha) se lee dentro de la transacción (`zonaClubDe(client)`). Lo comprueban `tests/lib/autorizacionAcciones.test.ts` (estático) y `tests/lib/autorizacionAccionesAnonimo.test.ts` (llama a todas sin cookie: ninguna abre transacción).
- **Storage:** solo con `crearClienteSupabaseAdmin()` (service role) desde el servidor; buckets privados con URL firmada.
- **Imágenes y fotos que sube una persona (techdebt #906):** nunca llegan a Storage tal cual. El contenido real lo decide `sharp` (`lib/recodificarImagen.ts`: `formatoRealDeImagen`, `aJpegSinMetadatos`), no el `type` que declara el navegador, y lo que se sube es lo recodificado: sin EXIF (GPS, fecha y modelo del teléfono), con la orientación aplicada, acotado de lado y sin contenido ajeno a la imagen. Las imágenes del club pasan por `procesarImagenClub` (`lib/imagenesClub.ts`); las fotos de incidencias y de la checklist de cierre, por `procesarFotoIncidencia` (`lib/fotoIncidenciaSubida.ts`: JPEG de como mucho 1600 px, siempre `.jpg`). En el navegador, `reducirImagen`/`reducirFoto` (`lib/reducirImagen.ts`) reducen la imagen antes de enviarla para caber en el límite de 1 MB de una Server Action (objetivo de 700 KB para las fotos, hasta 15 MB de original); decodifican en un lienzo, así que un HEIC del iPhone sale ya como JPEG en Safari, y en un navegador que no lo lee la reducción avisa en vez de subir un fichero que el administrador no vería. Las fotos antiguas (HEIC o con EXIF) no se reprocesan. Una subida nueva a Storage reutiliza un procesador o añade el suyo con `sharp`; lo comprueba `tests/lib/subidasDeImagenesProcesadas.test.ts`.
- **Datos del club en el cliente:** cada página cliente se divide en `page.tsx` de servidor (resuelve el club) + componente cliente (`docs/DECISIONES.md`). La zona horaria es la excepción: llega por contexto (ver «Zona horaria del club»).
- **Errores y carga:** cada área (`admin`, `entrenador`, `deportista`, `familia`, `arbitro`) tiene `error.tsx` y `loading.tsx` propios; `app/error.tsx` cubre lo que queda fuera de un área y los fallos de los layouts de área (un `error.tsx` no captura el `layout.tsx` de su mismo nivel) y `app/global-error.tsx`, el layout raíz (lleva su propio `<html>`). Todos pintan `PantallaError` («Reintentar» llama al `retry` del límite de Next, que vuelve a pedir la pantalla; `reset` solo limpia el estado) y `EsqueletoCarga`. `redirect()` y `notFound()` no se capturan en `try/catch` propios. `app/admin/pabellones/loading.tsx` conserva el suyo con cabecera.
- **Emails:** todo email HTML se compone con `componerEmail` de `lib/email/plantilla.ts`: contenedor, título, subtítulo, pie «Enviado con Rotamos» y bloques (`parrafoEmail`, `filaEmail`, `etiquetaEmail`, `notaEmail`, `avisoEmail`, `enlaceEmail`) que escapan su texto en un solo sitio (`escaparHtml`). Cada email solo aporta su texto plano y la lista de bloques; los colores vienen de `obtenerColoresEmail()`. Los 9 correos salientes (5 avisos de `lib/notificarIncidencia.ts`; invitación, recuperación y los dos de cambio de email en `lib/auth/`) la usan. Un email nuevo no escribe a mano `<h2>`, el contenedor ni el pie; `tests/lib/coloresEmail.test.ts` lo comprueba.
- **Utilidades comunes (techdebt #910):** lo que se repetía con otro nombre en cada pantalla vive en un solo sitio y no se vuelve a escribir: las fechas se formatean con `lib/formatoFecha.ts` (`fechaCortaDeDia` para «15/10/2026» de una fecha ISO, `fechaLargaDeDia`, `rangoSemana`…, siempre con la zona del club si es un instante); el día de la semana de una fecha de calendario es `diaSemanaDe` (`lib/zonaHoraria.ts`), nunca `new Date(…T12:00:00).getDay()`; la duración por defecto de un entrenamiento es `DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS` (un `?? 90` suelto no existe; con la duración del club solo se precarga la hora de fin de un entrenamiento nuevo); la aritmética de minutos y el solapamiento de horarios son `aMinutos`, `minutosAHora`, `duracionEnMinutos` y `seSolapanHorarios` de `lib/minutosHorario.ts`; y el estilo del campo de formulario es `CampoTexto`/`CampoSelect`/`CampoAreaTexto` de `components/ui/Campo.tsx` (docs/DESIGN.md §FormField). Lo comprueba `tests/lib/utilidadesComunesSinCopias.test.ts`.
- **Alta y edición comparten implementación (techdebt #908):** un formulario de alta y su edición no son dos copias: la lógica va en un hook (`useFormularioPartido`, `useHorasHorario`/`buscarConflictosHorario` de `lib/formularioHorarioEquipo.ts`, `useTutorNuevoOExistente`, `useBorrarEntrenamientoPuntual`, `useEnvioModal`) o en una función de `lib/` (`lib/familia/altaTutor.ts`, que llaman las dos rutas de tutores), y los campos en un componente que recibe lo que cambia (`CamposPartido`, `CamposTutor`, `ModalFormularioGuardado`, `AccionCuadranteConMotivo`, `BloquesFichaPersona`); lo que difiere a propósito entre alta y edición (placeholders, texto de la confirmación, botón destructivo, valores iniciales) es una opción, no una copia. Los componentes de interfaz repetidos en varias pantallas están en `components/ui/` (`SubidaCSV`, `MenuAcciones`, `FiltrosPorFechas`, `ContactoPersona`). La duplicación total se mide con `npm run duplicacion` (jscpd, bloques de ≥ 8 líneas y ≥ 60 tokens) y CI falla por encima del 1,5 % (hoy, 1,3 %); lo comprueba `tests/lib/duplicacionConUmbral.test.ts`.
- **Pantallas gemelas por rol (techdebt #909):** lo que hacen igual dos roles se escribe una vez y cada rol aporta solo lo suyo. Los `layout.tsx` de las cinco áreas empiezan con `cargarLayoutArea` (`lib/auth/cargarLayoutArea.ts`: club, sesión, identidad y a dónde redirige a quien no es del área) y montan `LayoutArea` (`layout/LayoutArea.tsx`) con su navegación; el Cuadrante de Admin y Entrenador es `VistaCuadrante` (con `diasDelCuadrante`, `semanaSolicitada`, `filtrosDeCuadrante` y `filtrarEntradasCuadrante`) y cada `page.tsx` solo carga con la función de su rol y decide tarjetas y acciones; el Calendario de Deportista y Familia es `VistaCalendarioEquipos`; «Más», `PantallaMas`; y en el detalle de partidos, `BloquesDetallePartido`, `BloqueAsistencia` y `DetallePartidoAbierto` (`components/deportista/`). Una pantalla nueva con gemela empieza por la vista común, no por copiar la página. Lo comprueba `tests/lib/pantallasGemelasSinCopias.test.ts`.
- **Cumplimiento del Design System (techdebt #904):** una confirmación es `useConfirmacion()`/`ModalConfirmacion` (`components/ui/`), nunca `confirm()` ni `alert()`; un estado sin datos es un `EmptyState` (con `sinMarco` dentro de una tabla, modal o tarjeta), nunca un `<p>No hay …</p>`; una insignia es `StatusBadge` y un botón `PrimaryButton`/`SecondaryButton`, no clases a mano. Los modales propios de una ficha viven junto a ella, no en una carpeta de ruta sin página. Lo comprueba `tests/lib/designSystemSinDesviaciones.test.ts` (detalle en `docs/DESIGN.md` §ModalConfirmacion).
- **Adaptadores de federación:** `FMVBAdapter` y `RFEVBAdapter` (`lib/competiciones/proveedores/`) son clases independientes que implementan `CompetitionProvider`. Que las dos federaciones usen el mismo backend (Fontventa) no las une: lo común vive en `ClienteFontventa.ts` (la clase) y `fontventaApoyo.ts` (sus tipos y funciones sueltas) y cada adaptador lo usa **por composición**, nunca por herencia. El cliente concentra las peticiones HTTP y sus errores, la normalización de partidos, resultados, clasificación y catálogo, el escudo y los pabellones del club; cada adaptador declara lo suyo (nombre y variable de entorno en su `ConfigFederacion`, campos de configuración, de dónde salen los grupos del club, zona horaria de la hora publicada y, en FMVB, las actas) y sus métodos delegan en una línea, de modo que cualquiera puede reemplazarse sin tocar al otro. Si una federación deja de usar Fontventa, su adaptador deja de crear el cliente y la otra no cambia; un adaptador nuevo del mismo backend (#564) se apoya en él sin copiar nada. Un adaptador no hace `fetch` ni copia bloques del cliente; lo comprueba `tests/lib/adaptadoresFederacionSinCopias.test.ts`.
- **Tamaño de los ficheros (techdebt #970):** ningún fichero de `app/`, `lib/`, `components/` o `layout/` pasa de ~400 líneas. Se divide por responsabilidad, no por tamaño: un fichero de Server Actions, por subdominio (`competicionesCrudActions`, `competicionesCatalogoActions`…, con lo que comparten en un módulo sin `'use server'`: `competicionesResultado.ts`); un explorador cliente, con una pestaña por fichero y el estado compartido en el padre (`PersonasExplorer` y `pestanas/`); un componente grande, en subcomponentes de presentación que reciben valores y callbacks (`PanelPabellon` y `panel/`) o en hooks por flujo (`PantallaSesion` y sus `use*Sesion`); una página, con la carga de datos en una función de `lib/` (`cargarCuadranteAdmin`, `cargarCuadranteEntrenador`) y las entradas montadas fuera. Un fichero que tiene motivo para seguir grande (un catálogo como `app/design-system/page.tsx`) lleva en el propio fichero una nota «supera las ~400 líneas a propósito» con el motivo. Lo comprueba `tests/lib/ficherosSinExcesoDeLineas.test.ts` (tope de 420 líneas).
- **Tareas programadas:** rutas `/api/*` protegidas con `CRON_SECRET`, llamadas desde GitHub Actions.
- **Web pública:** exportación estática de las páginas `*.publica.tsx`, sin Server Actions ni API (ver «Web pública de partidos»).

## Zona horaria del club (feature #720)

Cada club elige su zona en Ajustes › General (`clubes.zona_horaria`, IANA;
por defecto `Europe/Madrid`). Nada usa la zona del proceso (Vercel corre en
UTC) ni un `'Europe/Madrid'` escrito a mano:

- **Funciones de fecha** (`lib/zonaHoraria.ts`: `fechaHoyEnZonaClub`,
  `construirFechaHora`, `horaAhoraEnZonaClub`…) y **formateo**
  (`lib/formatoFecha.ts`, único punto de formateo de fechas) reciben la zona
  como parámetro obligatorio.
- **Servidor:** `obtenerZonaClub()` (`lib/club.ts`, de la misma lectura
  cacheada por petición que `obtenerClubActual()`) antes de abrir una
  transacción; dentro de una ya abierta, `zonaClubDe(client)`, que no pide
  otra conexión al pool.
- **Cliente:** `useZonaClub()` de `components/ProveedorZonaClub.tsx`, que
  siembra `app/layout.tsx` (y `WebPublicaClub` con la zona de `datos.json`).
- **SQL:** `zona_horaria_club()` en todas las funciones; un filtro por día es
  un rango sobre `fecha_hora` (`>= dia::timestamp at time zone
  zona_horaria_club()`), no un `(fecha_hora at time zone …)::date = dia`.
- **Federaciones:** no usan la zona del club. FMVB publica la hora de
  Madrid. RFEVB publica la local del pabellón, que es el del club local: el
  adaptador consulta una vez por club local sus pabellones
  (`getPabellonesClub`) y, si alguno tiene código postal de Canarias (35, 38),
  usa `Atlantic/Canary`; si no, o si la consulta falla, `Europe/Madrid`.

Al cambiar la zona, los eventos ya creados (`timestamptz`) conservan su
instante y se ven a otra hora; los horarios planificados guardan hora de
pared y sus ocurrencias futuras se crean en la zona nueva.

## Web pública de partidos (feature #728)

Web estática, sin usuario ni servidor, con los partidos y la clasificación
de cada club: `https://rotamos.github.io/<slug>/` (GitHub Pages, repo
público `Rotamos/rotamos.github.io`). Convive con la app; no la sustituye.

- **Misma app de Next.js, exportación aparte.** `npm run build:web-publica`
  (`scripts/web-publica/compilar.mjs`) compila con `WEB_PUBLICA=1`, que en
  `next.config.ts` cambia a `output: 'export'`, `pageExtensions:
  ['publica.tsx']`, `distDir: '.next-web-publica'` y `tsconfig.web-publica.json`.
  Solo entran `app/layout.publica.tsx`, `app/not-found.publica.tsx` y
  `app/[club]/(clasificacion/)page.publica.tsx` (un `page.publica.tsx` no es
  página para la app normal). `empaquetar.mjs` deja en `dist-web-publica` solo
  `_next/`, `404.html`, `.nojekyll` y la carpeta de cada club.
- **Datos aparte.** Las páginas no saben nada del club al compilar:
  `WebPublicaClub` (`components/webPublica/`) carga `datos.json` de su
  carpeta al abrirse (`DatosWebPublica`, `lib/webPublica/formato.ts`, con
  versión de formato). Lo genera `npm run datos:web-publica`
  (`scripts/web-publica/generarDatos.ts`, con `tsx`) desde las vistas
  `web_publica_*` (`lib/webPublica/obtenerDatosWebPublica.ts`, misma
  conversión que la app: `mapearPartidoCalendario`, `etiquetaCompeticion`,
  `paletaDesdeBD`), y copia los escudos ya guardados por la app (vista
  `web_publica_escudos`, techdebt #738): nunca los pide a la federación, y
  solo copia los que aún no están en la web publicada; también los
  logotipos de los patrocinadores activos (`web_publica_patrocinadores`,
  bugfix #823, a `<slug>/patrocinadores/`), que `WebPublicaClub` pinta con
  `FranjaPatrocinadores` en `patrocinadores` de `AppLayout`, barajados en el
  navegador con «Orden aleatorio» (`lib/webPublica/patrocinadoresWebPublica.ts`).
  Así, regenerar los
  datos no exige recompilar.
- **Reutilización.** `AppLayout` (club, "Cambiar equipos" en `acciones`,
  "Actualizado el …" y `PoweredByRotamos` en `pie` — su logo se importa, no se
  sirve de `public/`, que no se publica: va en `_next/static`), `CabeceraPartidos` (pestañas Partidos /
  Clasificación), `PartidosExplorer` con `modo="publico"` y
  `ListaClasificaciones`. El intervalo se resuelve en el navegador
  (`PartidosWebPublica`: `resolverIntervaloPartidos` +
  `lib/webPublica/partidosDelIntervalo.ts`). `urlEscudo()`
  (`lib/competiciones/urlEscudo.ts`) apunta a los PNG descargados con
  `NEXT_PUBLIC_WEB_PUBLICA`, y al proxy `/api/escudos` en la app.
- **Equipos.** `ModalElegirEquipos` la primera vez; la elección se guarda en
  `localStorage` (`lib/webPublica/seleccionEquipos.ts`, clave por club).
- **Publicación.** `.github/workflows/publicar-web-publica.yml` (ver
  `docs/CI.md` §"Web pública de partidos").

## Exportación de configuración portable

Feature #677 (Ajustes › Identidad, "Exportar configuración"):
`exportarConfiguracionClub()` (`app/admin/ajustes/identidad/actions.ts`,
solo `gestionarClub`) devuelve un JSON para personalizar **otra
instalación independiente** (la app es monoclub: no crea clubes en esta
base de datos). Lee siempre los valores guardados en `clubes`, nunca los
pendientes del formulario.

Formato (`lib/configuracionPortable.ts`, tipo `ConfiguracionPortable`):

| Clave | Contenido |
|-------|-----------|
| `formato` | Siempre `"voleibol-app/configuracion-club"`. |
| `versionEsquema` | Entero, hoy `1` (`VERSION_ESQUEMA_CONFIGURACION`). |
| `exportadoEn` | ISO 8601 (UTC). |
| `versionAplicacion` | Versión de la app que lo generó (`APP_VERSION`). |
| `identidad` | Los 15 campos de `DatosIdentidadClub` (`lib/identidadClub.ts`), ya normalizados: `nombre`, `nombreCorto`, `subtitulo`, `ciudad`, `emailContacto`, `telefono`, `web`, `descripcion`, `cif`, `numeroRegistro`, `fechaConstitucion` (`YYYY-MM-DD`), `redInstagram`, `redX`, `redFacebook`, `redYoutube` (solo el usuario). `null` si están vacíos. |
| `apariencia.paleta` | `{ rol: "#RRGGBB" }` con los roles de `lib/paletaClub.ts`, o `null` = paleta por defecto. |
| `general.duracionEntrenamientoMinutos` | Entero 15–180. |
| `imagenes.escudo` / `imagenes.login` | `null` sin imagen; `{ incluida: true, tipo, datos }` con `datos` = `data:` URI (PNG ≤ 512 px el escudo, JPEG ≤ 1600 px el login, recodificadas con `sharp` como al subirlas); o `{ incluida: false, motivo }` si no se ha podido leer (URL externa, objeto borrado…): se carga a mano en la otra instalación. |

Versionado: `versionEsquema` sube solo si cambia algo que un importador
deba tratar distinto (quitar, renombrar o cambiar el tipo de un campo); un
campo nuevo y opcional no la sube — el importador ignora lo que no conoce.

Fuera del fichero, a propósito: los organizadores de cada temporada y sus
datos del club (`temporada_organizadores`, feature #750). Son por
temporada y lo que identifican es a este club ante cada federación, así
que no sirven para personalizar otra instalación (otro club).

Fuera, a propósito: usuarios, personas, familias, contraseñas, tokens,
secretos, equipos, eventos, operaciones y demás datos operativos; también
los datos del responsable del tratamiento (#575, sin pestaña en Ajustes),
y los textos legales. La zona horaria va en `general` (feature #720);
un fichero de antes no la trae y al importarlo se conserva la del club.
`construirConfiguracionPortable()` copia campo a campo (lista cerrada):
añadir una columna a la consulta no la exporta sin decidirlo ahí.

### Importación (issue #725)

"Importar configuración" (Ajustes › Identidad, junto a "Exportar") envía el
fichero a `POST /api/club/importar-configuracion` (solo `gestionarClub`),
dos veces: `previsualizar` y, tras confirmar, `aplicar`, que lo vuelve a
validar entero (sin estado entre los dos pasos). Bloqueado mientras la
pestaña tenga cambios sin guardar.

- `interpretarConfiguracionPortable()` (`lib/importarConfiguracion.ts`):
  `formato` exacto y `versionEsquema` entera ≤ `VERSION_ESQUEMA_CONFIGURACION`
  (una más nueva se rechaza pidiendo actualizar la app); `identidad`,
  `apariencia.paleta` y `general.duracionEntrenamientoMinutos` con las mismas
  funciones que el guardado manual de cada pestaña; lo que no conoce se
  ignora. Una paleta igual a la de por defecto se guarda como `NULL`.
- Imágenes: `null` o `incluida: false` conservan la actual (la segunda con un
  aviso para cargarla a mano); un `data:` PNG/JPEG se decodifica
  (≤ 1,5 MB) y pasa por `procesarImagenClub()` (`sharp`: contenido real,
  recodificada, sin EXIF) antes de subirse al bucket `club`.
- Todo o nada: cualquier error rechaza el fichero entero (422, con la lista
  de errores). Al aplicar: imágenes subidas → un único `UPDATE clubes` →
  borrado de las sustituidas; si falla algo tras subir, se borran las
  recién subidas y la fila queda como estaba.
- Solo toca la fila de `clubes` y el bucket `club`: nunca usuarios,
  personas ni datos operativos.
- Aviso (no error) si el nombre oficial no termina en el nombre corto:
  `avisoNombreCortoNoEncaja()` (`lib/partirNombreClub.ts`), la misma regla
  con la que AppHeader/AuthLayout reparten el nombre — la cabecera
  mostraría solo el nombre corto. También en vivo en `ModalDatosClub`.

## Torneos y Ligas (feature #828)

Una liga organizada por el propio club es un **proveedor de competición más**
(`proveedores_competicion.tipo`/`adaptador` = `liga`), no una entidad paralela:
el bloque «Organizadores» de Temporadas, las competiciones y la sincronización
la tratan como a FMVB o RFEVB. Lo propio de la liga es su edición por
temporada (`liga_ediciones`, reglas de juego) y su logotipo (`logo_url`).

* `lib/ligas/reglasLiga.ts` — validación pura (compartida con el cliente): reglas de la edición y nombre.
* `lib/ligas/ligasDeClub.ts` — `obtenerLigas`, `crearLiga`, `actualizarLiga`, `crearEdicion`, `actualizarEdicion`; el permiso lo comprueba el llamante.
* `lib/ligas/participantesLiga.ts` y `lib/ligas/pabellonesLiga.ts` — validación pura (feature #829) del participante externo, del pabellón externo y de las canchas de un pabellón del club.
* `lib/ligas/generadorJornada.ts` — generador de enfrentamientos de una jornada de liga (feature #830): función pura, determinista dada una semilla (PRNG propio `crearAleatorio`), sin BD. Elige cruces sin repetir los ya programados y prefiriendo clubes distintos, los ordena en franjas de una o dos canchas minimizando la espera con una búsqueda local y devuelve `faltan` cuando no hay solución completa. `claveCruce()` identifica un cruce sin orden.
* `lib/ligas/jornadasLiga.ts` — validación pura de una jornada (#830), compartida por el editor del cliente y las Server Actions: `validarDatosJornada`, `validarPartidosJornada` (cruce repetido o ya jugado, equipo en las dos canchas a la vez, misma cancha y hora, equipos ajenos, fuera del día) y `horaDeFranja`.
* `lib/ligas/jornadasLigaDb.ts` — jornadas de una edición (#830): `obtenerJornadas`, `obtenerCrucesPrevios`, `obtenerDuracionPartidoEdicion`, `proponerJornada` (sin escribir), `confirmarJornada` (revalida, avisa de conflictos con `comprobar_conflicto_horario` antes de insertar, guarda; desde la #833 no escribe en `eventos` ni `partidos`) y `eliminarJornada`. `edicionAbierta` pasa a exportarse de `edicionLiga.ts`.
* `lib/ligas/resultadoPartidoLiga.ts` — estados de un partido de liga, quién puede cada transición (`puedeCambiarEstado`) y validación pura del marcador por sets con las reglas de la edición (`validarMarcadorFinal`, `validarMarcadorParcial`, `validarFinalizarSet`, `partidoDecidido`, `setsDeIncomparecencia`), compartida por el modal y las Server Actions (feature #831).
* `lib/ligas/clubesLigaValidacion.ts` y `lib/ligas/clubesLiga.ts` — clubs de una liga (feature #851): validación pura (nombre obligatorio; persona, email y notas/web opcionales) y `obtenerClubesLiga` (el club propio primero, solo lectura, con el escudo de Identidad), `crearClubLiga`, `actualizarClubLiga` (propaga el nombre a los equipos externos), `eliminarClubLiga` (sin equipos) y `nombreClubLiga`. `eliminarPartidoLiga` (`jornadasLigaDb.ts`, solo `pendiente`) y `eliminarLiga` (`ligasDeClub.ts`, sin partidos `finalizado` ni organizador de temporada). Pestaña «Clubs participantes» en `app/admin/ligas/` (`ClubsParticipantesLiga`, `ModalClubLiga`; `ModalParticipanteLiga` crea el equipo ya dentro de su club).
* `lib/ligas/partidosLigaVista.ts` (lectura: `PartidoLigaVista`, `obtenerPartidosLiga`), `lib/ligas/resultadosLigaDb.ts` (escritura) y `lib/ligas/actaPartidoLigaDb.ts` (acta: `obtenerActaPartido`) — resultados (#831): `obtenerPartidosLiga`, `cambiarEstadoPartido`, `guardarMarcadorParcial`, `finalizarPartido`, `marcarNoPresentado` (desde la #833 sin huella en el cuadrante: el club los recibe con `LigaAdapter`); desde la #876, `finalizarSet` (cierra el set y abre el siguiente), el acta (`obtenerActaPartido`: árbitros, horas por partido y set, correcciones de `liga_partidos_correcciones`) y las horas que pone el servidor al empezar, finalizar y corregir, y la evolución de los puntos (`liga_partidos_puntos`: un punto, una corrección o puntos escritos, según el origen que declara el cliente y valida el servidor). El permiso lo comprueba el llamante.
* `app/arbitro/` — área del árbitro (#831): `layout.tsx` (sidebar y BottomNav; exige `accederArbitro`), `page.tsx` y `actions.ts` (Server Actions de resultados: `introducirResultadosLiga`; anular un no presentado exige `gestionarDeportivo`); `components/ligas/` — `PartidosLigaExplorer`, `FilaPartidoLiga`, `ModalResultadoPartidoLiga` (también en la pestaña Jornadas de la edición; desde la #876, flujo detalle → set en curso → resumen con `MarcadorSetEnCurso`, `ResumenFinalizarPartidoLiga`, `TablaSetsLiga` y `ModalActaPartidoLiga`; `obtenerActaLiga` lee el acta bajo los mismos permisos). Desde la #875 el árbitro solo ve y modifica los partidos que cubre una asignación suya: `lib/ligas/arbitrosLiga.ts` (puro: niveles `edicion`/`jornada`/`partido`, `cubrePartido`, `arbitrosDelPartido`, `validarEntradaAsignacion`), `lib/ligas/arbitrosLigaDb.ts` (lecturas, escrituras y `SQL_PARTIDO_ASIGNADO_AL_USUARIO`, que usa `obtenerPartidosLiga(..., { soloAsignados })`) y `app/admin/ligas/arbitrosActions.ts` (Server Actions de asignación, `gestionarDeportivo`); la UI está en la pestaña Jornadas (`ModalArbitrosLiga`) y en Personas › Árbitros (`app/admin/personas/arbitros/[id]/`: `FichaArbitro`, `ModalAsignarArbitro`).
* `lib/ligas/clasificacion.ts` — clasificación de una edición (#832), pura: `calcularClasificacion` (puntos 3/2/1/0, desempates en orden y sorteo guardado), `empatesPendientes`, `sorteoValido`, `aFilaClasificacion` (a la fila de `TablaClasificacionCompacta`) y `significadosColumnasLiga`; la reutilizan el adaptador (#833) y la API (#834). `lib/ligas/clasificacionDb.ts` — `obtenerClasificacionEdicion` (solo partidos finalizados) y `fijarSorteo`; `app/admin/ligas/ClasificacionLiga.tsx` y `ModalSorteoLiga.tsx` — pestaña Clasificación de la edición. `TablaClasificacionCompacta` admite la prop `significados` (leyenda propia por columna).
* `lib/ligas/edicionLiga.ts` — participantes y pabellones de una edición (#829): lecturas (`obtenerCabeceraEdicion`, `obtenerParticipantes`, `obtenerEquiposDisponibles`, `obtenerPabellonesLiga`, `obtenerPabellonesDelClub`) y escrituras que comprueban temporada abierta y pertenencia (`anadirParticipantePropio/Externo`, `actualizarParticipanteExterno`, `quitarParticipante`, `anadirPabellonDelClub/Externo`, `actualizarPabellonExterno`, `quitarPabellonLiga`). `participanteTienePartidos` es el gancho que completa la #830.
* `app/admin/ligas/[ligaId]/[temporadaId]/` — pantalla de la edición (`EdicionLigaExplorer`: pestañas Participantes y Pabellones con `?pestana=`); sus Server Actions están en `app/admin/ligas/actions.ts` (`anadirParticipantePropioLiga`, `guardarParticipanteExternoLiga`, `quitarParticipanteLiga`, `anadirPabellonDelClubLiga`, `guardarPabellonExternoLiga`, `quitarPabellonDeLiga`).
* `app/admin/ligas/` — pantalla y Server Actions (`gestionarDeportivo`); el logotipo reutiliza `procesarImagenClub`/`subirImagenClub`/`borrarImagenesClub` (`lib/imagenesClub.ts`, tipo `liga` en `lib/formatoImagenClub.ts`).
* `obtenerCatalogoOrganizadores` toma el logo de `logo_url` y, si no hay, del adaptador (`escudoOrganizadorDelAdaptador`).
* `construirAdaptador('liga')` lanza hasta que exista `LigaAdapter` (#833), que leerá de las tablas de la liga en vez de una API externa.
* `lib/ligas/apiPublica.ts` (puro: tipos y serializadores con lista blanca de campos), `apiPublicaDb.ts` (`obtenerDatosPublicosLiga`, lecturas como sistema reutilizando `obtenerJornadas`, `obtenerPartidosLiga` y `obtenerClasificacionEdicion`) y `respuestaApiLiga.ts` (404, caché y 500 comunes) — API pública de la #834; rutas en `app/api/ligas/[liga]/[edicion]/{jornadas,resultados,clasificacion}/route.ts`.

### API pública de liga (feature #834)

Solo lectura, JSON, sin autenticación (`/api/ligas/` en `RUTAS_PUBLICAS` de `proxy.ts`), para que webs de otros clubes muestren una edición sin acceso a la app. Solo datos deportivos: nombres de equipos y clubes, pabellón y resultados; nunca personas (ni árbitros ni quién faltó) ni ids internos de pabellón. Cada equipo es `{ id, nombre, club }` con el id del participante en la edición. `404` si la liga o la edición no existen o los ids no son uuid; `200` con listas vacías si la edición aún no tiene datos. `Cache-Control: public, s-maxage=60, stale-while-revalidate=300`. Todas las respuestas llevan `liga`, `temporada` y `reglas` (`setsPartido`, `puntosSet`, `puntosSetDecisivo`, `diferenciaMinima`, `duracionPartidoMin`).

```jsonc
// GET /api/ligas/<liga>/<temporada>/jornadas
{ "liga": { "id": "…", "nombre": "Liga de Adultos" }, "temporada": { "id": "…", "nombre": "2026-2027" },
  "reglas": { "setsPartido": 3, "puntosSet": 25, "puntosSetDecisivo": 15, "diferenciaMinima": 2, "duracionPartidoMin": 60 },
  "jornadas": [ { "numero": 1, "fecha": "2026-11-10",
    "pabellon": { "nombre": "Pabellón Norte", "direccion": "Calle Mayor 1" },
    "partidos": [ { "id": "…", "hora": "10:00", "cancha": "Pista A", "estado": "finalizado",
      "local": { "id": "…", "nombre": "Equipo A", "club": "Club A" },
      "visitante": { "id": "…", "nombre": "Equipo B", "club": "Club B" } } ] } ] }

// GET …/resultados  (mismo encabezado)
{ "jornadas": [ { "numero": 1, "fecha": "2026-11-10", "resultados": [
  { "id": "…", "local": { "id": "…", "nombre": "Equipo A", "club": "Club A" }, "visitante": { "id": "…", "nombre": "Equipo B", "club": "Club B" },
    "setsLocal": 2, "setsVisitante": 0, "sets": [ { "local": 25, "visitante": 20 }, { "local": 25, "visitante": 18 } ] } ] } ] }

// GET …/clasificacion  (mismo encabezado)
{ "clasificacion": [ { "posicion": 1, "equipo": { "id": "…", "nombre": "Equipo A", "club": "Club A" },
  "puntos": 3, "jugados": 1, "ganados": 1, "perdidos": 0, "ganados3": 1, "ganados2": 0, "perdidos1": 0, "perdidos0": 0,
  "setsFavor": 2, "setsContra": 0, "puntosFavor": 50, "puntosContra": 38 } ] }
```

## Tecnologías y dependencias (de `package.json`)

| Paquete | Versión | Uso |
|---|---|---|
| `next` | 16.4.0 | Framework (App Router) |
| `react` / `react-dom` | 19.2.8 | UI |
| `@supabase/supabase-js` | ^2.112.4 | Solo Storage, con service role (`lib/supabaseAdmin.ts`) |
| `sharp` | ^0.35.5 | Procesar en el servidor el escudo, los logotipos y el favicon del club |
| `nodemailer` | ^10.0.16 | Envío de email vía SMTP propio (recuperación, invitación de entrenadores, incidencias) |
| `pg` | ^8.23.0 | Driver Postgres directo (techdebt #149) — `lib/db/pool.ts`/`conTransaccion.ts`, con llamadores reales desde la techdebt #151 (auth y gestión de entrenadores), la #152 (equipos y horarios), la #153 (pabellones y canchas), la #154 (horarios planificados vista plana + CSV), la #155 (cuadrante), la #156 (incidencias, estadísticas y reasignaciones), la #171 (sesión, entrenamiento puntual y generación diaria) y la #173 (todas las lecturas de `page.tsx`/`layout.tsx`/`proxy.ts` que quedaban en Supabase SDK). `pool.ts` desactiva el parseo automático de `date`/`timestamp`/`timestamptz` a `Date` (`types.setTypeParser`) para que `pg` devuelva el mismo formato de texto ISO que PostgREST — el código de la app asume ese formato. Un `timestamptz` llega en UTC: su día de calendario se saca con `fechaHoyEnZonaClub(new Date(...))` (`lib/zonaHoraria.ts`), nunca con `slice(0, 10)` (issues #454 y #700) |
| `node-pg-migrate` | ^9.0.0 (dev) | Migraciones sobre `migrations/` — flujo vigente para cambios de esquema desde la techdebt #157 (sustituye a `supabase/migrations/`, que queda solo como historial) |
| `tailwindcss` + `@tailwindcss/postcss` | ^4 | Estilos (Tailwind v4 confirmado — sin `tailwind.config`) |
| `react-markdown` + `remark-gfm` | ^10 / ^4 | Pintar el Markdown de `textos_legales` en `/privacidad` (feature #577) con los tokens del Design System (`app/privacidad/ContenidoTextoLegal.tsx`); `remark-gfm` por las tablas. No interpreta HTML incrustado. `ModalPrivacidad` lo importa con `next/dynamic`: solo se descarga al abrir la modal y ninguna pantalla lo lleva en su carga inicial (techdebt #900) |
| `lucide-react` | ^1.43.0 | Iconos del Design System V2 (única librería de iconos permitida, `docs/DESIGN.md` §5) — épica #72, issue #96 |
| `typescript`, `eslint`, `eslint-config-next` | — | Desarrollo |
| `vitest` | ^5.0.0 | Test runner (dos proyectos, ver sección "Tests") |
| `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` | ^16 / ^14 / ^7 / — | Tests funcionales de componentes (techdebt #68) |
| `tsx` | ^4 (dev) | Ejecutar scripts TypeScript con los alias `@/` fuera de Next: `npm run datos:web-publica` (feature #728) y los scripts por club de `scripts/club/` (feature #785) |

`sharp` procesa en el servidor el escudo, los logotipos y el favicon del club (`lib/imagenesClub.ts`, `lib/iconoClub.ts`). Las imágenes se pintan con `<img>` nativo, no con `next/image`: cada uso lleva su `eslint-disable` con el motivo (imagen ya guardada en Storage, URL firmada, vista previa `blob:`, web pública estática sin optimizador).

## Tests

`vitest.config.mts` declara dos **proyectos** (`test.projects`, forma nativa
de Vitest 5 — un config raíz que declara `projects` se convierte en un
contenedor: no ejecuta tests por sí mismo, cada entrada es autónoma con su
propio `plugins`/`environment`), en vez de una única configuración, porque
tienen necesidades de entorno incompatibles entre sí:

- **`integracion`** (`environment: 'node'`, `tests/**/*.test.ts`):
  `tests/rpc/*` (funciones `SECURITY DEFINER`), `tests/api/*` (Route
  Handlers), `tests/seed.test.ts` y `tests/lib/*` (funciones puras que no
  leen `cookies()` — p. ej. `lib/auth/accesoBloqueado.ts`, que desde la
  techdebt #151 recibe directamente el `userId`/email en vez de un
  `SupabaseClient` — y por eso no necesitan el mock de `next/headers` que sí
  exige invocar un Route Handler o una Server Action; excepciones propias:
  `tests/lib/conTransaccion.test.ts` (techdebt #149, habla con Postgres
  directamente vía `lib/db/pool.ts`) y `tests/lib/personasActions.test.ts`
  (techdebt #151, issue #276, invoca directamente una Server Action de
  `app/admin/personas/actions.ts` con el helper `accionComo()` de
  `tests/setup/peticionComo.ts` — sí necesita el mock de `next/headers`
  porque esas acciones leen la sesión con `obtenerUsuarioActual()`, que lee la cookie))
  hablan por red con un Supabase **local real**
  (Docker), nunca mockeado; verifican RLS, triggers y lógica SQL tal cual
  corre en
  Producción. `tests/setup/globalSetup.ts`/`mockNextHeaders.ts` aplican
  solo a este proyecto.
- **`componentes`** (`environment: 'jsdom'`, `tests/components/**/*.test.tsx`,
  techdebt #68): tests funcionales de Client Components con React Testing
  Library. El objetivo es la lógica de estado/UI del componente (qué
  payload arma, qué acción llama, cómo reacciona a un error o a una
  decisión del usuario), no la base de datos, que ya cubre el proyecto
  `integracion`. Los Client Components migrados a Server Actions (techdebt
  #118, ver sección "Server Actions" más abajo) mockean con `vi.mock(...)`
  el módulo `actions.ts` de su propia carpeta y aseveran que llaman a la
  acción esperada con los argumentos correctos, reaccionando bien a
  `{ ok: true }`/`{ ok: false, error }`. `FormularioIncidencia.tsx` era la
  única excepción que quedaba documentada de la #118 (seguía instanciando un
  cliente Supabase para la subida de foto) — dejó de serlo en la sub-issue
  120.5 (issue #181) al mover esa subida al servidor (dentro de
  `crearIncidencia()`, ver sección "Autenticación" más abajo), así que
  `tests/components/mocks/crearSupabaseMock.ts` se retiró por quedar sin
  ningún uso. `app/restablecer-contrasena/page.tsx` había dejado de
  necesitarlo antes, en la sub-issue 120.3 (issue #179), al pasar el token de
  recuperación por `?token=...` en vez de por una sesión temporal de
  Supabase.
  `tests/components/setup/setupTests.ts` añade
  `@testing-library/jest-dom`, limpia el DOM entre tests (`cleanup()`,
  necesario en Vitest sin `globals: true`) y stubea `fetch` global (varios
  componentes disparan notificaciones "sin bloquear",
  `fetch(...).catch(() => {})`). `tests/components/helpers/porEtiqueta.ts`
  resuelve un `<select>`/`<input>` por el texto de su `<label>` vecino —
  los formularios de esta app no asocian `<label>` con `<select>`/`<input>`
  vía `htmlFor`/`id`, así que `getByLabelText` de Testing Library no sirve
  aquí.

  Cubre, de los 30 Client Components existentes (de 48 ficheros `.tsx` en
  total; los otros 18 son Server Components sin `'use client'`, fuera de
  alcance de esta capa de tests), los **30 de 30**: fase 1 (issue #68, los
  de mayor historial de bugs/complejidad de estado) y fase 2
  (sub-historias #121-#127, resto de pantallas de autenticación,
  `PantallaSesion`, entrenamiento puntual, CRUD de equipos, CRUD de
  pabellones, horarios planificados + importación CSV, entrenadores,
  incidencias y botones de cierre de sesión/borrado de puntual). Crónica
  issue por issue de qué cubre cada tanda, con los patrones concretos de
  cada test, en `docs/historico/ARCHITECTURE.md`.

  Brecha de cobertura conocida y deliberada (techdebt #118): la #118 no
  cambia SQL, así que no exige un test de RPC nuevo (mismo criterio que fija
  la propia issue). La lógica de negocio no trivial que extrae el módulo
  auth (bloqueo de perfiles inactivos, issue #8) la cubre
  `tests/lib/accesoBloqueado.test.ts` contra Supabase local real; el resto
  de cada Server Action (llamadas a `supabase.auth.*`/`.from()`/`.rpc()`,
  la construcción de `redirectTo` a partir de `headers()`, y las llamadas a
  `lib/notificarIncidencia.ts` que sustituyeron a las 5 rutas de
  notificación retiradas — ver "Server Actions") no tiene test automatizado
  propio, y se apoya en la verificación manual de cada pantalla. Las 5
  rutas retiradas sí tenían test de integración propio (control de acceso:
  quién puede disparar el aviso, y que `canceladoPorId`/`deshechoPorId`
  salga de la sesión, nunca del cuerpo de la petición) que se borró junto
  con la ruta; esa propiedad la conserva cada Server Action resolviendo su
  propio usuario con `obtenerUsuarioActual()`, y
  `sincronizarEntrenadorSesionPlanificadaHoy()` replica el chequeo de admin
  que antes hacía `/api/notificar-cambio-entrenador-sesion` — pero ninguna
  de las dos propiedades tiene ya test dedicado.

`npm run test` (`vitest run`, sin argumentos) ejecuta ambos proyectos en la
misma pasada — así lo corre también `.github/workflows/tests.yml` y la
comprobación final antes de cada commit (`CLAUDE.md`), siempre completa, sin
excepción. Para ejecutar uno solo durante el desarrollo — más rápido, pero
no sustituye la comprobación final — `npm run test:db` (alias de `vitest
run --project integracion`) o `npm run test:ui` (`--project componentes`);
ver `CLAUDE.md`, sección "Ejecutar tests durante el desarrollo", para el
criterio de cuándo usar cada uno.

## Integración continua (CI)

`.github/workflows/tests.yml` (issue #66) ejecuta en GitHub Actions, en cada
`pull_request` contra `main` y en cada `push` a `main` que no repita
exactamente lo ya probado en el PR (techdebt #734: job `decidir` y artefacto
`arbol-probado`; ningún disparo si el cambio solo toca documentación — ver
`docs/CI.md` §"Cuándo se ejecuta la suite en GitHub Actions"), dos jobs en
paralelo sobre **Node 24** (`actions/setup-node@v7` con la versión exacta fijada,
ver `docs/CI.md` §"Versión de Node"; con Node 20 o inferior,
`createClient()` de `@supabase/supabase-js` falla al no encontrar el
`WebSocket` nativo de Node 22+):

- **Tests de componentes y lint** (`npm run test:ui` y `npm run lint`).
- **Tests de integración** (`npm run test:db`) contra la imagen
  `supabase/postgres` en un contenedor, sin el resto del stack de Supabase
  (techdebt #912): esquema con `supabase/migrations/*`, la semilla y
  `node-pg-migrate`.

`node_modules` sale de una caché que crea `cache-dependencias.yml` en
`main`. Detalle de cada paso: `docs/CI.md`. El despliegue en Vercel no está
automatizado desde aquí (despliegue: #571).

El check en rojo/verde se ve en la pestaña Actions y en la propia PR, pero
todavía no bloquea la fusión: eso requiere activar "Require status checks
to pass before merging" en la protección de la rama `main`, y GitHub exige
plan Pro/Team para configurar branch protection en un repositorio privado
(confirmado contra la API: `GET /repos/.../branches/main/protection` → 403).

## Flujo de navegación

```
                         ┌───────────────┐
                         │   middleware   │  ── no autenticado + ruta no pública ──► /login
                         └───────┬───────┘
                                 │ autenticado
                                 ▼
                         ┌───────────────┐
                         │   "/" (app/page.tsx) │
                         └───────┬───────┘
        rol='admin'              │     rol='entrenador' (sin área propia →       rol='deportista' puro
                                 │      /sin-acceso, bugfix #653)                 (issue #250)
              ┌──────────────────┼──────────────────────────────────────┬──────────────────┐
              ▼                                                          ▼                  ▼
     /admin (layout re-comprueba rol)                          /entrenador (layout re-comprueba rol)   /deportista (layout re-comprueba rol)
       ├─ /admin                                                 ├─ /entrenador            (sesiones de hoy)
       ├─ /admin/temporadas[/:id][/equipos[/:equipoId]] (issue #362)├─ /entrenador/sesion/:id (contadores de balones)
       ├─ /admin/pabellones                                      ├─ /entrenador/puntual    (crear entrenamiento suelto)
       ├─ /admin/personas[/importar] (feature #637)              ├─ /entrenador/incidencia/nueva
       │                                                          ├─ /entrenador/solicitud/nueva (issue #335, también en /familia)
       ├─ /admin/cuadrante[/importar]                             ├─ /entrenador/mas       (issue #335, BottomNav > 4 rutas)
       ├─ /admin/partidos (feature #632, todos los partidos)      │
       ├─ /admin/reasignaciones                                   ├─ /entrenador/cuadrante  (solo lectura)
       ├─ /admin/estadisticas                                     └─ /entrenador/partido[/:id] (issue #347, enlace desde "Más")
       ├─ /admin/ajustes/:pestana (feature #670, solo admin)
       └─ /admin/incidencias                                                                            └─ /deportista (ficha + equipos, sin calendario todavía)
```

## Componentes principales

Los patrones de lectura y escritura están en «Estructura del código › Patrones»; el catálogo de componentes, en `docs/COMPONENTES.md`. `PantallaSesion.tsx` concentra la pantalla del entrenador durante un entrenamiento: contadores de balones, reasignación, nota de horario, cancelación, finalización y checklist de cierre.

## APIs (Route Handlers)

Todas viven en `app/api/*/route.ts` y corren en el servidor. Identifican al
usuario con `obtenerUsuarioActual()` y comprueban el permiso con
`comprobarPermiso()` dentro de su `conTransaccion`; las de cron, con
`CRON_SECRET`; las públicas están en `RUTAS_PUBLICAS` de `proxy.ts`. Solo
usan `crearClienteSupabaseAdmin()` (service role) para Storage.

| Ruta | Método | Auth | Qué hace |
|---|---|---|---|
| `/api/entrenadores` | POST | admin o secretaria (`gestionarPersonas`; `gestionarAdministradores` para `rol` admin/secretaria/director_tecnico/responsable_material, features #581/#603/#604) | Invita a un entrenador o, con `rol: 'admin'`/`'secretaria'`/`'director_tecnico'`/`'responsable_material'` en el body, a otro administrador, a una secretaria, a un director técnico o a un responsable de material: comprueba (vía `lib/db/`, techdebt #151) que quien llama es admin y que el nombre/email no estén repetidos, crea la persona + el usuario + la fila de `persona_roles` con el rol pedido (sin `password_hash`, issue #247) y envía el email de invitación con `enviarInvitacion()` (identidad propia desde la 120.4, issue #180). |
| `/api/deportistas` | POST | admin o secretaria (`gestionarPersonas`, feature #581) | Invita a un deportista (issue #250): mismo patrón que `/api/entrenadores` (persona + usuario + `persona_roles(rol='deportista')` + `enviarInvitacion()`), en ruta propia porque `/api/entrenadores` da de alta explícitamente admin/entrenador. Alimenta la lista de "deportistas disponibles" de `app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts` (issue #249). Feature #579: `fechaNacimiento` obligatoria y cuenta opcional (`crearCuenta`), rechazada a un menor de 14; con `personaId` crea solo la cuenta de un deportista ya existente que ha cumplido 14. Bugfix #668: con el nombre y apellidos iguales o casi iguales (2 letras o menos) que una persona existente responde 409 con `posiblesDuplicados` (no crea nada) salvo `confirmarHomonimo`; `personaExistenteId` añade el rol `deportista` a esa persona (400 si ya lo tiene). |
| `/api/exportar-horarios` | GET | admin | Genera un CSV (formato español, `;`, BOM UTF-8) con la plantilla semanal planificada vigente (vía `lib/db/`, techdebt #154). |
| `/api/importar-horarios` | POST | admin | Parsea un CSV subido, resuelve nombres → IDs, valida conflictos de horario fila a fila, inserta `horarios_planificados` (vía `lib/db/`, techdebt #154 — una `conTransaccion` por fila insertada). Pabellón/cancha no disponible (issue #260): rechaza la fila, comprobado antes que ningún solapamiento. Colisión de cancha con un horario existente o del propio CSV: rechaza la fila (`estado: 'error'`), salvo que coincida exactamente con un único horario de otro equipo, que se importa como entrenamiento compartido (feature #827, `estado: 'aviso'`, `parejaCompartible` + `actualizarComparticionHorario`). El propio equipo ya entrenando a la vez en otra cancha (issue #164): no rechaza, importa la fila igual marcada `estado: 'aviso'`. |
| `/api/importar-deportistas` | POST | `gestionarPersonas` **y** `gestionarDeportivo` (en la práctica, admin — feature #637) | Alta masiva de deportistas desde CSV (`lib/csv.ts` + `lib/deportista/importarDeportistas.ts`): una `conTransaccion` por fila con `insertarDeportista()` y, si trae equipo, `darDeAltaEnEquipo()` — persona, cuenta y alta en equipo enteras o nada. Mismas reglas que `/api/deportistas` (lógica compartida en `lib/deportista/altaDeportista.ts`); equipo inexistente o de temporada cerrada, posición no válida/repetida, dorsal sin equipo, o nombre y apellidos iguales o casi iguales que una persona existente o que una fila anterior (bugfix #668) → `estado: 'error'`. La invitación por email va tras confirmar la fila; si falla, la fila queda en `estado: 'aviso'`. |
| `/api/cerrar-sesiones-vencidas` | POST | secreto compartido (`CRON_SECRET`) | Cierra sesiones vencidas hace más de 60 minutos (issue #32, `lib/cerrarSesionesVencidas.ts`) y abre la incidencia de balones que faltaban al iniciar si el entrenador llegó a contar (bugfix #887). Sin sesión de usuario — es infraestructura de mantenimiento, pensada para un cron externo. |
| `/api/actualizar-partidos-jugados` | POST | secreto compartido (`CRON_SECRET`) | Actualización automática del resultado de los partidos jugados (feature #601, `lib/competiciones/actualizarPartidosJugados.ts`): intentos a los 120, 150 y 180 minutos de empezar y alerta en Operaciones si después sigue sin resultado. Pensado para un cron cada ~10 minutos (`.github/workflows/actualizar-partidos-jugados.yml`, `schedule` retirado hasta el despliegue). Devuelve competiciones sincronizadas, errores y alertas creadas. |
| `/api/purgar-datos-vencidos` | POST | secreto compartido (`CRON_SECRET`) | Purga de los plazos de conservación de `compliance/09` (feature #585, `lib/compliance/purgarDatosVencidos.ts`: `purgar_datos_vencidos()` + fotos de incidencias y de cierre en Storage). Devuelve cuántas filas ha tocado cada regla. |
| `/api/club/importar-configuracion` | POST | `gestionarClub` | Importar configuración portable (issue #725, Ajustes › Identidad). Cuerpo JSON `{ modo: 'previsualizar' \| 'aplicar', configuracion }` (≤ 4 MB). Ruta y no Server Action porque el fichero lleva las dos imágenes en base64 y puede pasar del límite de 1 MB de las Server Actions. Ver §"Exportación de configuración portable". |
| `/api/club/icono?tam=32` (o `180`) | GET | pública (`RUTAS_PUBLICAS` de proxy.ts) | Favicon e icono de Apple del club (feature #672): el escudo de `clubes.escudo_url` (de `public/` o del bucket `club`, nunca una URL arbitraria) en cuadrado con `sharp`; 404 sin escudo. `app/layout.tsx` lo enlaza con `?v=` según el escudo, para no quedarse con uno viejo en caché. Sustituye a `app/favicon.ico`/`app/icon.png`. |
| `/api/ligas/[liga]/[edicion]/jornadas` | GET | pública (`RUTAS_PUBLICAS`) | API pública de liga (feature #834, cierra la analysis #826): jornadas de una edición con fecha, pabellón (nombre y dirección) y partidos (hora, cancha, local, visitante, estado, también los `no_jugado`), más las reglas de la edición. `[liga]` es `proveedores_competicion.id` y `[edicion]` el `temporadas.id`, igual que `/admin/ligas/[ligaId]/[temporadaId]`. Ver §«API pública de liga». |
| `/api/ligas/[liga]/[edicion]/resultados` | GET | pública | Resultados por jornada (#834): solo los partidos `finalizado`, con el marcador en sets y los puntos de cada set. Las jornadas sin resultados salen con la lista vacía. |
| `/api/ligas/[liga]/[edicion]/clasificacion` | GET | pública | Clasificación de la edición (#834), la misma de la #832 (3/2/1/0 y desempates, sorteo incluido): posición (los empatados la comparten y el siguiente salta tantas como empatados: 1, 1, 3), puntos, jugados, G/P, G3/G2/P1/P0, sets y puntos a favor y en contra. |
| `/api/escudos/[proveedor]/[clubIdExterno]` | GET | cualquier usuario con sesión | Proxy del escudo de un club de un proveedor de competición sincronizado (issue #460; ruta generalizada a más de un proveedor en la #505, antes `/api/escudos/[clubIdExterno]` solo FMVB): `proveedor` es `proveedores_competicion.code` (`fmvb`/`rfevb`), `clubIdExterno` el id de club en ese proveedor (`partidos.club_id_externo`/`rival_club_id_externo`, `clasificaciones.club_id_externo`) — devuelve la imagen vía `construirAdaptador.obtenerEscudoDelProveedor()`, que resuelve a `FMVBAdapter.obtenerEscudoFMVB()`/`RFEVBAdapter.obtenerEscudoRFEVB()` según el proveedor, evitando hotlinkear la federación directamente desde el navegador. Usado por `DetalleProximoPartidoModal`/`DetallePartidoJugadoModal`/`ClasificacionCard` (Dashboard del Jugador). Techdebt #738: ya no descarga de la federación en cada petición — responde `302` a la URL pública del escudo guardado en el bucket `escudos` (`urlEscudoGuardado`, que lo descarga y guarda solo la primera vez), con `Cache-Control: private, max-age=2592000, immutable`; `404` si la federación no lo tiene (o no responde), y el componente pinta `Shield`. |

Los endpoints de cron (`/api/cerrar-sesiones-vencidas`,
`/api/actualizar-competiciones`, `/api/purgar-datos-vencidos` y, desde la
feature #601, `/api/actualizar-partidos-jugados`) están en
`RUTAS_PUBLICAS` de `proxy.ts` (feature #585): sin sesión, el proxy los
redirigía a `/login` antes de llegar al `route.ts`.

**Endpoint de mantenimiento sin dependencia de un proveedor concreto (issue
#32):** `/api/cerrar-sesiones-vencidas` no conoce ni le importa quién lo
invoca, solo exige el secreto compartido — el contrato es "HTTP POST +
`Authorization: Bearer <CRON_SECRET>`", no algo específico de GitHub. Las
cuatro rutas de cron lo comprueban con `autorizadoComoCron()`
(`lib/auth/secretoCron.ts`), en tiempo constante. El
workflow `.github/workflows/cerrar-sesiones-vencidas.yml` (cron cada 15 min)
es hoy el único disparador, pero es deliberadamente desechable: cambiar de
herramienta de cron en el futuro (otro proveedor de CI, un servicio externo
de cron HTTP) solo implica sustituir ese workflow, sin tocar `route.ts` ni
`lib/cerrarSesionesVencidas.ts`. Se descartó `pg_cron` (evita una
dependencia de infraestructura específica de Supabase, la misma que la
épica #120 retiró de Auth) y Vercel Cron (el plan gratuito Hobby solo
permite granularidad diaria, insuficiente para un margen de 60 minutos).

**Server Actions** (`'use server'`, techdebt #118, cerrada): primera fase
de la épica #33 ("Independencia de Supabase") — todo Client Component que
hacía `.from()`/`.rpc()`/`.auth.*()` directamente contra el SDK de Supabase
pasa a llamar a una Server Action de su propia carpeta, que resuelve ella
misma el usuario de la sesión (`obtenerUsuarioActual()`, cookie de servidor),
nunca confiado del cliente. Los avisos por email que antes viajaban
por `fetch()` a una ruta API intermedia se llaman ahora directamente desde
la Server Action (`lib/notificarIncidencia.ts`) sin retrasar la respuesta,
envueltos en `enSegundoPlano(etiqueta, () => notificarX(...))`
(`lib/segundoPlano.ts`, techdebt #901). Tareas tras la respuesta: en
serverless (Vercel) la función se congela al responder y una promesa suelta
(`notificarX(...).catch(() => {})`) pierde el email sin error. `enSegundoPlano`
usa `after()` de `next/server` (mantiene viva la función hasta que termina),
registra el fallo con `console.error` sin datos personales y, fuera de una
petición (scripts, tests sin mock), ejecuta la tarea al momento. Los envoltorios
`notificarConflictosPartido()` y `avisarIncidenciasBalones()` ya lo aplican. Los
cron/Route Handlers que deben esperar el envío usan `await` directo
(`lib/generarSesiones.ts`). `tests/lib/sinPromesasSueltas.test.ts` falla si en
`app/` o `lib/` un `notificar*`/`avisar*`/`enviar*` queda sin `await` ni
`enSegundoPlano`. Los tests que mockean `next/server` deben incluir `after`.

| Módulo | Fichero | Funciones | Sustituye a |
|---|---|---|---|
| Auth | `lib/actions/auth.ts` (primer fichero del repo con este patrón) | `cerrarSesion`, `iniciarSesion`, `solicitarRecuperacion`, `restablecerContrasena` | `login`, `recuperar-contrasena`, `restablecer-contrasena`, `MenuUsuario` (feature #723; antes `BotonCerrarSesion`/`BotonCerrarSesionAdmin`), `FilaCerrarSesionMas` |
| Cuenta propia (feature #723) | `lib/actions/cuentaPropia.ts` | `guardarDatosCuentaPropia`, `enviarEnlaceCambioContrasena` — cualquier rol, siempre la cuenta de la sesión | `useCuentaPropia` ("Mi cuenta" de las cuatro áreas y Ajustes › Administrador) |
| Pabellones | `app/admin/pabellones/actions.ts` (pabellón) y `canchasActions.ts` (canchas) | `crearPabellon`, `actualizarPabellon`, `borrarPabellon`, `crearCancha`, `actualizarCancha`, `borrarCancha`, `cerrarPabellon`, `reabrirPabellon`, `cerrarCancha`, `reabrirCancha` (issue #258 — cerrar calcula afectados con `equipos_sesiones_afectados_por_cierre()` e inserta la incidencia en la misma transacción), `obtenerPabellonesExternos` (issue #509 — catálogo de pabellones del club en un proveedor de competiciones activo, vía `obtenerPabellonesDelProveedor`) | `FormularioPabellon`, `FilaPabellon`, `FilaCancha`, `FormularioCancha`, `FormularioCierre`, `SelectorDireccionFederacion` |
| Partidos (admin) | `app/admin/temporadas/partidosActions.ts` | `crearPartido`, `actualizarPartido`, `cambiarEstadoPartido`, `comprobarConflictoHorarioPartido` (issue #346/#348; feature #755: las usa `/admin/partidos`, que las pasa por props a `NuevoPartido`/`PartidosExplorer`) | sección Partidos de `/admin/temporadas/[id]` (retirada en la #755) |
| Equipos | `app/admin/temporadas/[id]/equipos/actions.ts` | `crearEquipo`, `actualizarEquipo`, `borrarEquipo` | `EquiposExplorer`, `FormularioEquipo` |
| Ficha de equipo | `app/admin/temporadas/[id]/equipos/[equipoId]/` — `actions.ts` (entrenadores y puntuales), `horariosActions.ts` (horarios) y `deportistasActions.ts` (deportistas del equipo) | `actualizarEntrenadoresEquipo`, `borrarEntrenamientoPuntual`, `comprobarSolapamientoHorarios`, `crearHorarioEquipo`, `guardarHorarioEquipo`, `borrarHorarioEquipo` | `EditarEntrenadoresEquipo`, `FilaEntrenamientoPuntual`, `FilaHorarioEquipo`, `FormularioHorarioEquipo` |
| Horarios (compartido) | `lib/actions/horarios.ts` | `comprobarReasignacionSesionPlanificadaHoy`, `sincronizarEntrenadorSesionPlanificadaHoy` (vía `lib/db/`, techdebt #154) | `useDecisionCambioEntrenador()` (`lib/sincronizarEntrenadorHorario.ts`, issues #71/#79), usado desde `FilaHorarioEquipo` |
| Equipo desde la ficha del deportista (feature #638) | `app/admin/personas/deportistas/[id]/actions.ts` | `asignarEquipoDeportista`, `cambiarEquipoDeportista` (baja del alta anterior + alta nueva en una transacción) — `gestionarPersonas` y `gestionarDeportivo`, solo equipos de la temporada activa; ambas vía `darDeAltaEnEquipo()` (`lib/db/equipoDeportistas.ts`), que impone un solo equipo por temporada en todas las vías de alta. Quitar y editar dorsal/posiciones reutilizan `darDeBajaDeportista`/`guardarDorsalYPosicionesDeportista` de la ficha de equipo | `FichaDeportista`, `ModalEquipoDeportista` (con `CamposDorsalPosiciones`, extraído de `ModalDorsalPosiciones`) |
| Personas | `app/admin/personas/actions.ts` | `actualizarDatosPersona`, `alternarActivoPersona` (vía `lib/db/`, con chequeo explícito de `es_admin()`, techdebt #151) y `enviarEnlaceRestablecerContrasenaPersona(personaId)` (mecanismo propio desde la 120.3, issue #179; exige `gestionarPersonas` desde el bugfix #652 y, desde la feature #646, recibe la persona — no un email — y comprueba `comprobarPermisoSobrePersonas`) y `generarContrasenaTemporalPersona` (feature #646; estas dos, en `cuentaPersonaActions.ts`) — issue #276 (épica #24), sustituye a los antiguos `app/admin/{entrenadores,deportistas,familias}/actions.ts` (idénticos salvo el nombre: `usuarios.id` ya identifica a la persona sin necesidad de una función por rol) | `PersonasExplorer`, `BotonRestablecerContrasena` (llave de lista y fichas, feature #646) y `ModalContrasenaTemporal` (confirmar y mostrar una vez; reutilizado por `ModalOperacion`), con `ContrasenaTemporalGenerada` (la contraseña + "Copiar", extraída en la feature #647 y reutilizada por las altas sin email: formularios de alta, `FormularioAnadirTutor`, `ModalCrearCuentaDeportista`), `CamposNombreApellidos` (nombre, primer y segundo apellido — feature #144, formularios de alta y `ModalEditarDatosPersonales`) y `CampoEmailCuenta` (email opcional de la cuenta + `mensajeCuentaCreada()` con el usuario asignado — feature #144, sustituye a `SelectorMetodoAutenticacion`) (`FormularioEntrenador`/`FormularioDeportista`/`FormularioFamilia` siguen fuera de alcance: usan `fetch()` a `/api/entrenadores`/`/api/deportistas`/`/api/familias`, nunca el SDK) |
| Operaciones (admin) | `app/admin/operaciones/actions.ts` | `reasignarOperacion`, `obtenerHistorialOperacion`, `actualizarEstadoIncidencia` (trasladada desde la antigua `app/admin/incidencias/actions.ts`, techdebt #156 — retirada en la #333), `crearTarea`, `actualizarEstadoOperacion` (issue #334, primer tipo — tarea — que se crea y resuelve directamente sobre `operaciones`), `resolverOperacionesEnMasa`, `eliminarOperacionesEnMasa` (issue #567, acciones masivas en una transacción; la segunda borra además las fotos de incidencia del bucket `incidencias` con `lib/supabaseAdmin`), `obtenerUrlFotoIncidencia` (techdebt #590: URL firmada de corta duración de la foto, bucket privado, vía `lib/fotoIncidencia.ts`), `generarContrasenaTemporalDesdeSolicitud` (feature #646: solicitud de restablecimiento de una cuenta sin email → `generarContrasenaTemporalPersona` de Personas, con su `gestionarPersonas`) — todas vía `lib/db/`, admin-only con `es_admin()`, sin función SQL propia | `ModalOperacion`, `ModalNuevaTarea`, `OperacionesExplorer` (barra de acciones masivas) |
| Incidencias (entrenador) | `app/entrenador/incidencia/nueva/actions.ts` | `cargarContextoIncidencia`, `crearIncidencia` (vía `lib/db/`, con `puede_reportar_incidencia()` replicado a mano, techdebt #156; `crearIncidencia` también sube la foto a Storage desde la sub-issue 120.5, issue #181 — ver sección "Autenticación"; desde el bugfix #652 comprueba el permiso antes de subirla, valida tipo y tamaño (máx. 1 MB, `lib/formatoFotoIncidencia.ts`) en el servidor y la borra si la incidencia no llega a crearse) | `FormularioIncidencia` |
| Alta de incidencia (techdebt #996) | `lib/operaciones/altaIncidencia.ts` | `altaIncidencia(client, datos)` — llama a `crear_incidencia()`, que da de alta la operación y el detalle de `incidencias` con el mismo id, con el RLS de quien la reporta (docs/DATABASE.md §«Operaciones e incidencias») | `crearIncidencia` (`app/entrenador/incidencia/nueva/actions.ts`), `cerrarPabellon` y `cerrarCancha` (`app/admin/pabellones/`) |
| Solicitud (entrenador/tutor) | `lib/operaciones/crearSolicitud.ts` | `crearSolicitud` (issue #335 — segundo tipo de `operaciones`, tras tarea, que se crea fuera de `/admin`; chequeo explícito de rol con `obtenerIdentidad()`/`tieneRol()`, vía `lib/db/`) — un único fichero compartido, no uno por rol. Issue #347: parámetro opcional `partidoId` — comprueba que quien pide es asignado/responsable/principal/segundo del partido (feature #587) y su `estado` y mueve `partidos.estado` a `solicitud_aplazamiento` en la misma transacción | `FormularioSolicitud` (`app/entrenador/solicitud/nueva/FormularioSolicitud.tsx`, reimportado sin cambios desde `app/familia/solicitud/nueva/page.tsx`, sin `partidoId`); `PantallaPartido` (`app/entrenador/partido/[id]`, con `partidoId`) y, desde la feature #599, el detalle de un visitante en Hoy — ambos vía `AccionesPartidoEntrenador` |
| Solicitud de restablecimiento (feature #646) | `lib/auth/recuperacion.ts` | `registrarSolicitudRestablecimiento` — `tipo = 'solicitud'` sin `creador_id`, con `persona_id`, Administración, descripción con el prefijo `MARCADOR_SOLICITUD_RESTABLECIMIENTO` (`lib/operaciones/solicitudRestablecimiento.ts`, que da también la condición SQL para identificarla); una abierta por persona como máximo | `solicitarRecuperacion()` |
| Página huérfana (issue #310) | `lib/operaciones/registrarPaginaHuerfana.ts` | `registrarPaginaHuerfana` — tercera fuente de `tipo = 'alerta'` en `operaciones`, junto a `detectarAlertasEntrenamientoInsuficiente()`; a diferencia de esa, se dispara al vuelo en vez de por barrido bajo demanda; solo con sesión, una alerta abierta por ruta, tope de 5 abiertas y ruta acotada a 300 caracteres (bugfix #888). Desde la #570 no inserta nada si la alerta `pagina_no_encontrada` está desactivada | `PaginaNoEncontrada` (`app/PaginaNoEncontrada.tsx`) |
| Intentos de acceso repetidos (techdebt #654) | `lib/auth/limiteIntentos.ts` | `registrarFalloLogin` — quinta fuente de `tipo = 'alerta'`: al tercer bloqueo en 24 horas de una cuenta existente, una alerta con su `persona_id` (como mucho una al día: el tercer bloqueo dura 24 horas). No inserta nada si la alerta `intentos_acceso_repetidos` está desactivada | `iniciarSesion` (`lib/actions/auth.ts`) |
| Configuración de alertas (issue #570) | `lib/operaciones/configuracionAlertas.ts` | `CATALOGO_ALERTAS` (código/nombre/descripción de cada alerta automática), `obtenerConfiguracionAlertas`, `alertaActiva` (sin fila → activa) sobre `configuracion_alertas` | `detectarAlertasEntrenamientoInsuficiente`, `registrarPaginaHuerfana`, `detectarAlertasInvitacionNoAceptada`, `registrarFalloLogin`, `app/admin/operaciones/page.tsx`, `ModalConfigurarAlertas` |
| Visibilidad de operaciones (features #603/#604) | `lib/operaciones/visibilidad.ts` | `filtroOperacionesVisibles(client)` (condición SQL sobre `operaciones o`: `true` con `gestionarClub`; con `accederOperaciones`, la unión de los ámbitos (`AMBITOS`) de los roles del usuario — director técnico: área "Dirección Técnica"; responsable de material: área "Material" o incidencia de subtipo `material` —, más responsable o creador con ese rol; `null` sin acceso) y `comprobarOperacionesVisibles(client, ids)` | `app/admin/operaciones/page.tsx` y `actions.ts`, `lib/resumen/obtenerOperacionesPendientes.ts` |
| Invitación no aceptada (feature #585) | `lib/operaciones/detectarAlertasInvitacionNoAceptada.ts` | `detectarAlertasInvitacionNoAceptada` — cuarta fuente de `tipo = 'alerta'`: un único `INSERT ... SELECT` por cada cuenta activa de hace 30 días o más sin ningún login, de una persona de alta; idempotente por `persona_id` | `app/admin/operaciones/page.tsx` |
| Baja, supresión y exportación (feature #585) | `app/admin/personas/actions.ts`, `lib/compliance/exportarDatosPersona.ts` | `darDeBajaPersona`/`reactivarPersona`/`exportarDatosPersona` (`gestionarPersonas` sobre esa persona) y `suprimirPersona` (`suprimirPersonas`, llama a `suprimir_persona()`); `obtenerDatosExportablesPersona` arma el JSON | `BloqueProteccionDatos` (`app/admin/personas/`), en las fichas de deportista, entrenador y familia (uno por tutor) |
| Purga (feature #585) | `lib/compliance/purgarDatosVencidos.ts` | `purgarDatosVencidos` — `purgar_datos_vencidos()` como sistema (todas las reglas de la base, también el resumen de operaciones) y, después, las fotos de incidencias resueltas hace más de un año y las de la checklist de cierre subidas hace más de un mes, estén o no en un cierre (primero Storage, luego `foto_ruta = null`) | `app/api/purgar-datos-vencidos/route.ts` |
| Uso del almacenamiento (techdebt #914) | `lib/compliance/usoAlmacenamiento.ts` | `obtenerUsoAlmacenamiento(client)` (`uso_almacenamiento()`, en la transacción de la página), límites del plan gratuito, `formatearTamano`, `porcentajeDelLimite` | `app/admin/ajustes/administrador/datos.ts` |
| Cuadrante | `app/entrenador/cuadrante/actions.ts` | `cancelarCuadrante`, `deshacerCancelacionCuadrante` (vía `lib/db/`, techdebt #155) | `BotonCancelarCuadrante`, `BotonDeshacerCuadrante`, `BotonDeshacerCancelacion` (reutiliza `deshacerCancelacionCuadrante`, `modo: 'sesion'`); `BotonBorrarPuntual` reutiliza `borrarEntrenamientoPuntual` del módulo equipos, sin duplicarla |
| Sesión | `app/entrenador/sesion/[id]/actions.ts` | `actualizarBalonesRecibidos`, `actualizarBalonesPerdidos`, `reasignarSesion`, `guardarNotaHorario`, `cancelarEntrenamientoSesion`, `deshacerCancelacionSesion`, `finalizarSesion` (quién puede editar: `puedeEditarSesion`, `lib/entrenador/puedeEditarSesion.ts`, compartida con la checklist de cierre) | `PantallaSesion` |
| Partido (entrenador) | `app/entrenador/partido/[id]/actions.ts` | `actualizarBalonesEntregados`, `actualizarDevolucionBalones` (issue #347, vía `lib/db/`, mismo criterio de comprobación explícita en código que `sesion/[id]/actions.ts`, techdebt #171 — replican la policy "Entrenador actualiza su partido o admin todos"; solo si `es_local = true`) | `PantallaPartido` (`app/entrenador/partido/[id]`) |
| Puntual | `app/entrenador/puntual/actions.ts` | `cargarDatosEntrenamientoPuntual`, `comprobarConflictoHorarioPuntual`, `crearEntrenamientoPuntual` | `PantallaEntrenamientoPuntual` (`app/entrenador/puntual/`) |
| Utilidad | `lib/origenPeticion.ts` | `origenActual()` | origen de los enlaces absolutos: recuperación (`lib/auth/recuperacion.ts`), invitación y privacidad (`lib/auth/invitacion.ts`), cambio de email (`lib/auth/cambioEmail.ts`) y `redirect_uri` de Google (`app/api/auth/google/*`). Sale de `APP_URL`; sin ella, en Producción falla y fuera de ella usa `Host` (ver «Cabeceras de seguridad») |

Con esto, los 26 Client Components identificados en el alcance de la #118
usan ya Server Actions. Quedaban dos excepciones documentadas, acotadas a una
sola llamada directa al SDK cada una, ambas ya cerradas:

- **`FormularioIncidencia.tsx`** (issue #70): usaba `auth.getUser()` +
  `supabase.storage` en el navegador para la subida de la foto. Cerrada en la
  sub-issue 120.5 (issue #181): `crearIncidencia()` (Server Action) sube
  ahora la foto desde el servidor con `crearClienteSupabaseAdmin()` — el
  componente ya no instancia ningún cliente Supabase. Motivo real del
  cambio, no solo estético: la policy de INSERT de `storage.objects` para el
  bucket `incidencias` exige `auth.role() = 'authenticated'`, algo que
  ningún cliente del navegador podía ya satisfacer desde que la 120.2 retiró
  la sesión real de Supabase Auth — la subida llevaba fallando en silencio
  desde entonces (ver `docs/DATABASE.md`, sección "Supabase SDK").

`app/restablecer-contrasena/page.tsx` era la otra excepción documentada:
instanciaba `crearClienteSupabase()` en un `useEffect` para que el SDK del
navegador procesara la sesión temporal que el enlace de recuperación de
Supabase llevaba en el fragmento de la URL (después de `#`, invisible para
el servidor). Dejó de necesitarlo en la sub-issue 120.3 (issue #179): el
token de recuperación propio viaja en `?token=...`, que el Server Component
lee con `searchParams` y pasa como prop al formulario cliente.

**Rutas API de notificación retiradas**: al completarse todos los módulos,
`/api/notificar-incidencia`, `/api/notificar-conflicto-resuelto`,
`/api/notificar-cambio-entrenador-sesion`, `/api/notificar-hueco-liberado` y
`/api/notificar-hueco-ocupado` se quedaron sin ningún llamador — todo el
código que antes les hacía `fetch()` desde el navegador ahora llama
directamente a la función correspondiente de `lib/notificarIncidencia.ts`
desde su propia Server Action. Las 5 rutas se borraron (con sus tests de
integración en `tests/api/`, que probaban el control de acceso de cada
ruta — ver "Tests" más arriba, brecha de cobertura conocida). Fuera de eso,
la escritura desde el cliente sigue pasando por el SDK de Supabase (sujeta
a RLS) o por las rutas API de la tabla anterior. Crónica completa módulo a
módulo, incluidas las dos correcciones detectadas al repasar el árbol
completo antes de cerrar la historia (`BotonDeshacerCancelacion.tsx` sin
migrar, `FormularioIncidencia.tsx` dejado por error sin tocar salvo la
excepción de Storage), en `docs/historico/ARCHITECTURE.md`.

## Proxy

`proxy.ts` (convención "proxy" de Next.js 16 — antes "middleware", renombrado
solo de fichero y de función exportada, misma lógica) corre en casi todas
las rutas (`matcher` excluye `_next/static`, `_next/image`, `favicon.ico` y,
por extensión de archivo, cualquier estático servido desde `public/` o
`app/` — `.png`, `.jpg`, `.jpeg`, `.svg`, `.ico`, `.webp`, `.gif` — para que
imágenes como `escudo.png` o `icon.png` no se redirijan a `/login` cuando
las pide un usuario sin sesión). Desde la sub-issue 120.2 (issue #178) resuelve la sesión con
el mecanismo de identidad propia sobre la cookie `sesion_token` en vez de
refrescar la sesión de Supabase — hashea el token de la cookie con
`hashToken()` (`lib/auth/tokenHash.ts`, la misma función que usa
`crearSesion()`) y, en una sola transacción (`resolverSesion()`, techdebt
#899), lee la sesión con el perfil (`activo`, `debe_cambiar_contrasena`) y,
si va a poder navegar, el acuse pendiente, este ya en nombre del usuario.
Aplica dos reglas:

- No autenticado + ruta no pública (`/login`, `/recuperar-contrasena`,
  `/restablecer-contrasena`) → redirige a `/login`, salvo que la ruta ni
  siquiera exista (`rutaExiste()`, `lib/rutaExiste.ts`, issue #371): en ese
  caso deja pasar la petición para que Next.js resuelva `app/not-found.tsx`
  en vez de un login engañoso. `rutaExiste()` recorre `app/` con `fs` en vez
  de mantener una lista paralela de rutas (cacheado en memoria tras el
  primer arranque); solo modela segmentos estáticos, `[dinámico]`, carpetas
  privadas `_x` y grupos de rutas `(grupo)` — ninguna convención más
  avanzada (catch-all, rutas interceptoras) está en uso hoy en `app/`. Ante
  cualquier convención no modelada, falla hacia "la ruta existe" (mantiene
  el redirect a login de siempre) en vez de arriesgarse a un falso 404.
- Autenticado intentando entrar en `/login` → redirige a `/`.

No comprueba **rol** — eso lo hace cada layout por su cuenta
(`admin/layout.tsx` redirige a `/` si no es admin; `entrenador/layout.tsx`
redirige a `/admin` si sí lo es, y a `/` a quien no tenga `accederEntrenador`
— bugfix #653).

Desde el issue #8, además comprueba `perfiles.activo` en cada petición a una
ruta protegida (no en las públicas — cada una de `/login`,
`/recuperar-contrasena` y `/restablecer-contrasena` hace su propia
comprobación con su propio mensaje, y cerrar la sesión ya desde `proxy.ts`
les rompería ese flujo, en particular la sesión temporal de
`/restablecer-contrasena`): si el usuario autenticado tiene `activo = false`,
borra la fila de `sesiones_autenticacion` y la cookie, y redirige a `/login`
exactamente igual que a un no autenticado, sin ningún indicio del motivo.

**`proxy.ts` intercepta también las rutas API** (el `matcher` solo excluye
estáticos), no solo las páginas — esto rompió en la práctica al probar el
issue #8 en producción, cuando la comprobación de
`activo` todavía se resolvía desde el navegador contra dos rutas propias
bajo `/api/auth/*` (una pública, sin sesión; otra que necesitaba la sesión
todavía viva de un perfil ya inactivo, exenta solo del cierre automático de
`activo` vía `RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO`). La techdebt #118 movió esa
lógica a Server Actions (`lib/actions/auth.ts`, sobre las funciones de
`lib/auth/accesoBloqueado.ts`) que corren en el servidor sin pasar por
ninguna URL — las dos rutas y `RUTAS_EXENTAS_DEL_CHEQUEO_ACTIVO` se
retiraron por quedar sin ningún llamador, y `RUTAS_PUBLICAS` solo necesita
ya las tres páginas (`/login`, `/recuperar-contrasena`,
`/restablecer-contrasena`). Después se añadieron `/aceptar-invitacion`
(issue #180), `/api/auth/google` (issue #502) y `/privacidad` (feature
#577: se informa antes de tener cuenta y también con sesión; al ser
pública se salta además el bloqueo de `debe_cambiar_contrasena`, que es
lo que necesita la pantalla de acuse de la #578 para enlazarla). El
acuse (#578) no es pública: bloquea como `debe_cambiar_contrasena`, con su
propia excepción `RUTA_ACUSE_PRIVACIDAD`.

## Cabeceras de seguridad (techdebt #891)

`lib/cabecerasSeguridad.ts` define todas; se aplican en dos sitios:

- **Fijas**, en `headers()` de `next.config.ts` (todas las rutas, también
  `_next/static`): `Strict-Transport-Security` (2 años,
  `includeSubDomains`), `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`
  y `Permissions-Policy` sin cámara, micrófono, geolocalización, pago ni USB
  (la foto de incidencias y del cierre de pabellón es un
  `<input type="file" capture>`, que no depende de esa política). Las rutas
  con token en la URL (`RUTAS_CON_TOKEN`: `/restablecer-contrasena`,
  `/aceptar-invitacion`, `/confirmar-email`) llevan `Referrer-Policy:
  no-referrer`, en una regla posterior que pisa a la general.
  `poweredByHeader: false` quita `X-Powered-By`.
- **CSP**, en `proxy.ts` (`continuarConCsp()`): un nonce nuevo por petición
  (`generarNonce()`) en la cabecera de la respuesta y en la de la petición,
  de donde Next lo lee al renderizar para ponérselo a sus scripts. Solo
  funciona porque todas las páginas son dinámicas (`force-dynamic` en
  `app/layout.tsx`). `politicaSeguridadContenido()`: scripts solo con nonce
  y `'strict-dynamic'` (más `'unsafe-eval'` en `next dev`); estilos con
  `'unsafe-inline'` (la paleta del club y los `style={{…}}` no pueden llevar
  nonce); imágenes de la propia app, `blob:`, `data:` y el origen de
  `NEXT_PUBLIC_SUPABASE_URL` (Storage; `/api/escudos/*` redirige ahí);
  `connect-src`, `font-src`, `form-action` y `base-uri` solo `'self'`;
  `object-src 'none'`; `frame-ancestors 'none'`. Las redirecciones del proxy
  no la llevan.

**Modo informe:** con `CSP_SOLO_INFORME = true` la CSP va como
`Content-Security-Policy-Report-Only` (el navegador avisa en la consola,
sin bloquear) y sin `upgrade-insecure-requests`, que en ese modo se ignora.
Se pasa a `false` cuando una *preview* del despliegue (#571) se recorre sin
avisos en la consola. Mientras tanto, `X-Frame-Options: DENY` es lo que
impide incrustar la app.

**`APP_URL`:** `origenActual()` (`lib/origenPeticion.ts`) construye los
enlaces de los emails y el `redirect_uri` de Google con el origen de
`APP_URL`, nunca con la cabecera `Host` de la petición (una *preview*, un
alias o un `Host` manipulado mandarían el enlace de restablecimiento a otro
dominio). Es obligatoria en Producción (`validarEntorno()`); si aun así
falta, `origenActual()` lanza un error en vez de construir el enlace. En
desarrollo y en los tests, sin ella, usa `Host` y `x-forwarded-proto`.

**Indexación:** `app/robots.ts` sirve `/robots.txt` con `Disallow: /`
(pública en `RUTAS_PUBLICAS` del proxy). La web pública de partidos es otro
despliegue y lleva su propio `noindex` (`app/layout.publica.tsx`).

## Autenticación

Identidad propia (épica #120, cerrada): **login y cierre de sesión**
(`perfiles.password_hash` + `sesiones_autenticacion`, sub-issue 120.2, issue
#178), **recuperación y restablecimiento de contraseña**
(`tokens_credencial` tipo `recuperacion`, sub-issue 120.3, issue #179) e
**invitación de entrenadores** (`tokens_credencial` tipo `invitacion`,
sub-issue 120.4, issue #180) usan el mecanismo propio — ver más abajo. El
perfil de aplicación (hoy repartido entre `usuarios` — credenciales, `email`
y `activo` — y `personas`/`persona_roles`, ver "Separación persona/usuario/rol"
más abajo; en aquel momento, una única tabla `perfiles` con `rol` y `activo`)
ya no depende de `auth.users` para su identidad — la FK `perfiles_id_fkey` se
retiró en la 120.2, y el trigger `al_crear_usuario`/`gestionar_nuevo_usuario()` en la
120.5 (issue #181, cierre de la épica), una vez confirmado que ningún camino
de producción lo disparaba ya. `auth.users` en sí sigue existiendo (es
infraestructura de la plataforma Supabase, no algo que la app pueda retirar)
pero sin ningún hook propio colgando de ella, y ningún test la usa.
Desde la techdebt #118, login/recuperación/restablecimiento/cierre de
sesión/invitación se ejecutan vía Server Actions o Route Handlers sobre
`lib/db/` (`lib/actions/auth.ts`, `app/api/entrenadores/route.ts`) en vez de
con el SDK de Supabase llamado directamente desde el navegador — ver sección
"Server Actions" más arriba.

**Bloqueo de perfiles inactivos (issue #8):** un perfil con `activo = false`
no puede entrar por ningún camino — login, `proxy.ts` en cada petición,
recuperación ni restablecimiento de contraseña —, y el bloqueo es
indistinguible desde fuera de una cuenta inexistente (mismo mensaje que
credenciales incorrectas en login; mismo mensaje de éxito genérico en
recuperación, sin enviar el email). Cada intento bloqueado en login (con
contraseña o con Google) o recuperación queda auditado en
`historial_intentos_acceso_bloqueado` (`registrarIntentoBloqueado()`, en
`lib/auth/accesoBloqueado.ts`; una cuenta sin email se audita por su
nombre de usuario) — ver `docs/DATABASE.md`.

**Política de contraseñas y revocación de sesiones (techdebt #890):**
`validarContrasenaNueva()` (`lib/auth/validarContrasena.ts`, sin
dependencias de servidor) exige entre 8 y 128 caracteres. La aplican en
servidor `restablecerContrasena()`, `aceptarInvitacion()` (antes de
consumir el token, para que un error no gaste el enlace) y
`cambiarContrasenaInicial()`, y en cliente sus tres formularios. Fijar una
contraseña por cualquier vía cierra las sesiones abiertas de la cuenta
(`revocarSesionesUsuario()` en `lib/auth/sesion.ts`, por el camino de
sistema justo después de guardar la contraseña: `sesiones_autenticacion` es
solo de ese camino, techdebt #892): el enlace de recuperación o invitación las cierra todas y
abre una nueva; el cambio de la contraseña inicial conserva solo la sesión
actual; la contraseña temporal del club (`fijarContrasenaTemporal()`) las
cierra todas.

**Infraestructura de identidad propia (issue #177, sub-issue 120.1 de la
épica 120 "sustituir Supabase Auth"):** `lib/auth/contrasena.ts`
(`hashContrasena`/`verificarContrasena`, asíncronas: `node:crypto` `scrypt`
con `promisify`, para no bloquear el hilo de Node, + `timingSafeEqual`,
formato `salt:hash` en hex) y `lib/auth/sesion.ts`
(`crearSesion`/`destruirSesion`/`obtenerUsuarioActual` sobre cookie httpOnly
`sesion_token` + tabla `sesiones_autenticacion`, 30 días;
`buscarSesionPorToken` sin dependencia de `next/headers`) están en uso desde
la sub-issue 120.2 (issue #178). `lib/auth/tokens.ts`
(`crearToken`/`consumirToken` sobre `tokens_credencial`, un solo uso — 1h
para `recuperacion`, 7 días para `invitacion`) tiene en uso el tipo
`recuperacion` desde la 120.3 (issue #179) y el tipo `invitacion` desde la
120.4 (issue #180). `lib/auth/tokenHash.ts` centraliza el hash de token
(sha256) compartido por `sesion.ts`, `tokens.ts` y `proxy.ts`.

**Migración a sesión propia — login, cierre de sesión y proxy (sub-issue
120.2, issue #178):** `iniciarSesion()` (`lib/actions/auth.ts`) busca el
perfil por email, verifica la contraseña con `verificarContrasena()` (un
`password_hash` `NULL` — perfil todavía sin restablecer tras la migración —
es siempre credenciales inválidas, mismo mensaje genérico que cualquier
otro fallo), reutiliza `comprobarBloqueoTrasLogin()` tal cual y, si no está
bloqueado, `crearSesion()`. `cerrarSesion()` llama a `destruirSesion()`.
`proxy.ts` resuelve la identidad con `buscarSesionPorToken()` sobre la
cookie `sesion_token`, en vez de `createServerClient(...).auth.getUser()`.
Todo el resto del código servidor (~30 ficheros: `app/page.tsx`,
`app/admin/layout.tsx`, `app/entrenador/layout.tsx` y el resto de
páginas/`actions.ts`/`route.ts` bajo `app/admin/**`, `app/entrenador/**` y
`app/api/**`) sustituye `crearClienteSupabaseServidor()` +
`.auth.getUser()` por `obtenerUsuarioActual()` (mismo shape de uso:
`if (!usuarioId) redirect(...)`, `usuarioId` en vez de `user.id`). Algunas
páginas conservaron además el cliente Supabase SDK para RPCs de lectura
todavía no migradas (`entrenadores_activos`, `balones_disponibles_cancha`,
`sesion_sigue_en_conflicto`, `comprobar_conflicto_horario`,
`nombres_usuarios`, `cuadrante_entrenamientos_puntuales`), fuera de alcance
de esta sub-issue — migradas a `pg` directo en la techdebt #413 (cierra de
verdad la migración a `pg` directo: `lib/supabaseServer.ts` se retira, sin
ningún punto del código de aplicación dependiendo ya de PostgREST/RLS).
`solicitarRecuperacion()`/`restablecerContrasena()`
seguían en Supabase Auth (migradas en la 120.3, ver más abajo), igual que la
invitación de entrenadores (migrada en la 120.4, ver más abajo). La FK
`perfiles_id_fkey` hacia `auth.users` se retiró en esta misma sub-issue
(adelanto puntual de la 120.5, sin retirar todavía el trigger
`al_crear_usuario` porque la invitación lo seguía necesitando en ese
momento) para poder sembrar perfiles de prueba (`tests/setup/seedUsuarios.ts`)
sin pasar por Supabase Auth.

**Migración a tokens propios — recuperación y restablecimiento (sub-issue
120.3, issue #179):** `solicitarRecuperacion()` (`lib/actions/auth.ts`)
reutiliza `comprobarAccesoBloqueadoPorEmail()` tal cual y, si no está
bloqueado, llama a `enviarEnlaceRecuperacion()` (`lib/auth/recuperacion.ts`),
que busca el perfil por email, genera un token con `crearToken(perfilId,
'recuperacion')` y envía por email el enlace
`${origenActual()}/restablecer-contrasena?token=...` (nodemailer,
`lib/email/transportador.ts` — la misma configuración SMTP que
`lib/notificarIncidencia.ts`, extraída a ese módulo para no duplicarla).
`restablecerContrasena(token, nuevaContrasena)` cambió de firma: ya no
depende de una sesión temporal ambiente, sino que llama primero a
`consumirToken(token, 'recuperacion')`; si el token es válido, reutiliza
`perfilEstaBloqueado()` sobre ese `perfilId` y, si no está bloqueado, hace
`hashContrasena()` + `UPDATE perfiles` + `crearSesion()` (login automático,
igual que antes). `app/admin/entrenadores/actions.ts` →
`enviarEnlaceRestablecerContrasena()` llama al mismo
`enviarEnlaceRecuperacion()` que `solicitarRecuperacion()`, sin comprobar
bloqueo (igual que antes de esta migración). `app/restablecer-contrasena/page.tsx`
pasó de Client Component a Server Component: lee `token` de `searchParams` y
lo pasa como prop a `FormularioRestablecerContrasena.tsx` (el antiguo
contenido del `page.tsx`), lo que permitió quitar el `useEffect` con
`crearClienteSupabase()` — ver la excepción retirada más arriba.

**Migración a tokens propios — invitación de entrenadores (sub-issue 120.4,
issue #180):** `POST /api/entrenadores` deja de llamar a
`supabaseAdmin.auth.admin.inviteUserByEmail()`. En la misma transacción que
comprueba `es_admin()` (techdebt #151), comprueba ahora también que ni el
nombre ni el email estén ya en uso (`where lower(nombre) = lower($1) or
lower(email) = lower($2)`, mismo mensaje genérico para ambos casos — antes
`ilike`, sustituido en el bugfix #651 en todas las búsquedas por email,
usuario o nombre porque `_`/`%` actuaban como comodines) e inserta directamente el
perfil (`insert into perfiles (nombre, email) ...`, sin `password_hash` —
`rol`/`activo` toman su valor por defecto); si la comprobación previa deja
pasar una carrera, el índice único `perfiles_email_unico` (sobre
`lower(email)`, issue #180 — antes de esta migración la unicidad de email la
daba solo `auth.users`) la atrapa igualmente (código `23505`). Con el
`perfilId` ya creado, llama a `enviarInvitacion()`
(`lib/auth/invitacion.ts`), que genera un token con `crearToken(perfilId,
'invitacion')` y envía por email el enlace
`${origenActual()}/aceptar-invitacion?token=...` (mismo `crearTransportador()`
que `enviarEnlaceRecuperacion()`). `aceptarInvitacion(token, contrasena)`
(`lib/actions/auth.ts`) comparte con `restablecerContrasena()` el helper
interno `fijarContrasenaDesdeToken()` (consumir token del tipo dado →
comprobar `perfilEstaBloqueado()` → `hashContrasena()` + `UPDATE perfiles` +
`crearSesion()`), solo cambiando el tipo de token consumido (`invitacion` en
vez de `recuperacion`) y el mensaje de error. `app/aceptar-invitacion/page.tsx`
sigue el mismo patrón que `app/restablecer-contrasena/page.tsx` (Server
Component que lee `token` de `searchParams` y lo pasa a
`FormularioAceptarInvitacion.tsx`), sin componente compartido entre ambas
páginas — cada flujo de auth vive autocontenido en su propia carpeta bajo
`app/`.

**Cierre — retirada de `auth.users` (sub-issue 120.5, issue #181):** con las
120.1-120.4 fusionadas, se retiró el trigger `al_crear_usuario` y la función
`gestionar_nuevo_usuario()` (migración `retira-trigger-al-crear-usuario`).
Esto rompía a los ~7 ficheros de test que todavía creaban un usuario de
prueba vía `admin.auth.admin.createUser()` dando por hecho que el trigger
autocrearía el perfil (`tests/lib/tokens.test.ts`, `sesion.test.ts`,
`accesoBloqueado.test.ts`, `notificarIncidencia.test.ts`,
`entrenadoresActions.test.ts`, `tests/api/entrenadores.test.ts`,
`importarHorarios.test.ts`) — se migraron a la nueva `crearPerfilDePrueba()`
compartida de `tests/setup/seedUsuarios.ts`, que inserta el perfil
directamente. `tests/rpc/politicasLecturaAutenticados.test.ts` no dependía
del trigger (crea un usuario de Supabase Auth ad-hoc por otro motivo, ver su
propio comentario) y no hizo falta tocarlo.

Al auditar que ningún fichero de `app/`/`lib/` siguiera importando el SDK de
Supabase salvo Storage, apareció un efecto colateral real de la 120.2 que
nadie había detectado: `FormularioIncidencia.tsx` subía la foto de una
incidencia al bucket `incidencias` desde el navegador usando
`supabase.auth.getUser()` para nombrar la ruta — desde que la 120.2 retiró
la sesión real de Supabase Auth, esa llamada devuelve siempre `null`, y la
policy de INSERT de `storage.objects` para ese bucket exige `auth.role() =
'authenticated'`, algo que ya no podía cumplir ningún cliente del navegador.
La subida llevaba fallando en silencio desde el merge de la 120.2 (PR #190)
— el fallo se trataba como aviso no bloqueante ("no se ha podido adjuntar"),
por eso pasó desapercibido. Se movió la subida al servidor:
`crearIncidencia()` (`app/entrenador/incidencia/nueva/actions.ts`) recibe
ahora `foto: File | null` y `fotoErrorPrevio: string | null` en vez de
`fotoUrl`/`fotoError`, sube el fichero con `crearClienteSupabaseAdmin()`
(service role, ajena a la policy de `authenticated`) antes de insertar la
incidencia, y devuelve `{ ok: true, avisoFoto }` para que el componente siga
mostrando el mismo aviso que antes si la subida falla.
`FormularioIncidencia.tsx` ya no instancia ningún cliente Supabase —
`lib/supabaseClient.ts` (`crearClienteSupabase()`, la única función que lo
usaba) se borró por quedar sin ningún llamador, y con ella
`tests/components/mocks/crearSupabaseMock.ts`. Detalle de los tests nuevos
en `tests/lib/incidenciasActions.test.ts`, sección "subida de foto".

**Gestión de entrenadores y acceso a `perfiles` (hoy `usuarios`/`personas`)/`historial_intentos_acceso_bloqueado`
vía `lib/db/` (techdebt #151):** `lib/auth/accesoBloqueado.ts`,
`app/api/entrenadores/route.ts` y (desde la issue #276) `app/admin/personas/actions.ts`
(antes `app/admin/entrenadores/actions.ts`) consultan esas tablas con SQL
directo (`lib/db/conTransaccion()`) en vez de PostgREST. Como esa conexión
corría como el dueño de las tablas (`postgres`), Postgres la eximía de RLS por
completo hasta la feature #583 (ver `docs/DATABASE.md`, sección "Row Level Security"):
`actualizarDatosPersona`/`alternarActivoPersona` (`app/admin/personas/actions.ts`)
y la invitación de `app/api/entrenadores/route.ts` comprueban ahora
`es_admin()` explícitamente antes de escribir, sustituyendo la protección
que antes daba solo la policy `Solo el admin gestiona perfiles` (renombrada
a `Solo el admin gestiona usuarios` con la techdebt #247).

**Equipos y horarios vía `lib/db/` (techdebt #152):** `app/admin/temporadas/[id]/equipos/actions.ts`
y `app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts` consultan `equipos`/`horarios_planificados`
con SQL directo (`lib/db/conTransaccion()`) en vez de PostgREST, mismo patrón
que la #151: las 6 funciones de escritura comprueban `es_admin()`
explícitamente (sustituyendo a `Solo admin gestiona equipos`/`Solo admin
gestiona horarios`), y `borrarEntrenamientoPuntual`/`borrarHorarioEquipo`
invocan las RPC `borrar_entrenamiento_puntual()`/`borrar_horario_planificado()`
por SQL directo en vez de `.rpc()` de supabase-js (que ya comprueban
`es_admin()` internamente). `admin/horarios/actions.ts` (vista plana de
horarios) queda fuera de esta sub-issue, sigue en Supabase. Detalle completo
en `docs/DATABASE.md`, sección "Equipos y horarios (techdebt #152)".

**Pabellones y canchas vía `lib/db/` (techdebt #153):** `app/admin/pabellones/actions.ts`
y `canchasActions.ts` (`crearPabellon`, `actualizarPabellon`, `borrarPabellon`, `crearCancha`,
`actualizarCancha`, `borrarCancha`) consulta `pabellones`/`canchas` con SQL
directo (`lib/db/conTransaccion()`) en vez de PostgREST, mismo patrón que la
#151/#152: las 6 funciones comprueban `select es_admin()` explícitamente
(sustituyendo a `Solo admin gestiona pabellones`/`Solo admin gestiona
canchas`). `crearPabellon` inserta ahora el pabellón y sus canchas dentro de
una única transacción — antes eran dos llamadas independientes a PostgREST,
y un fallo al insertar las canchas dejaba el pabellón ya creado sin ellas.
`app/admin/pabellones/page.tsx` (lectura) queda fuera de esta sub-issue,
sigue en Supabase. Detalle completo en `docs/DATABASE.md`, sección
"Pabellones y canchas (techdebt #153)".

**Horarios planificados e importación/exportación CSV vía `lib/db/` (techdebt
#154):** `app/admin/horarios/actions.ts` (vista plana, antes fuera de
alcance de la #152 — ruta `/admin/horarios` eliminada por completo más
tarde, techdebt #409, al no tener ninguna entrada de navegación: la gestión
real de horarios vive en la ficha de equipo), `lib/actions/horarios.ts` y las rutas
`app/api/exportar-horarios/route.ts`/`app/api/importar-horarios/route.ts`
consultan `horarios_planificados`/`equipos`/`pabellones`/`canchas`/`perfiles`
vía `lib/db/conTransaccion()` en vez de PostgREST — con esta sub-issue ya no
queda ningún escritor de `horarios_planificados` en Supabase. Mismo patrón de
`es_admin()` explícito que la #151/#152/#153; `comprobar_reasignacion_sesion_planificada_hoy()`/
`sincronizar_entrenador_sesion_planificada_hoy()` (RPC `SECURITY DEFINER`)
pasan de invocarse con `.rpc()` (nunca lanzaba) a SQL directo (sí lanza si
quien llama no es admin) — `lib/actions/horarios.ts` captura la excepción
para conservar el mismo no-op silencioso de siempre. Detalle completo en
`docs/DATABASE.md`, sección "Horarios planificados e importación/exportación
CSV (techdebt #154)".

**Cuadrante vía `lib/db/` (techdebt #155):** `app/entrenador/cuadrante/actions.ts`
(`cancelarCuadrante`, `deshacerCancelacionCuadrante`) invoca
`cancelar_entrenamiento`/`cancelar_ocurrencia_horario`/
`deshacer_cancelacion_entrenamiento`/`deshacer_cancelacion_ocurrencia` por SQL
directo (`lib/db/conTransaccion()`) en vez de `supabase.rpc()`. A diferencia
de las sub-issues anteriores, las 4 funciones son `SECURITY DEFINER` y ya
comprueban permisos internamente, así que no hace falta ningún chequeo
explícito nuevo en JS — mismo patrón que `borrarEntrenamientoPuntual`/
`borrarHorarioEquipo` (#152/#154). Las lecturas de `app/admin/cuadrante/page.tsx`/
`app/entrenador/cuadrante/page.tsx` quedan fuera de alcance, igual que el
resto de páginas de listado (`admin/pabellones/page.tsx`,
`admin/horarios/page.tsx`). Detalle completo en `docs/DATABASE.md`, sección
"Cuadrante (techdebt #155)".

**Incidencias, estadísticas y reasignaciones vía `lib/db/` (techdebt #156):**
`app/admin/incidencias/actions.ts` (`actualizarEstadoIncidencia`),
`app/entrenador/incidencia/nueva/actions.ts` (`cargarContextoIncidencia`,
`crearIncidencia`), `app/admin/estadisticas/page.tsx` (RPC
`estadisticas_entrenadores` + 3 lecturas más que colgaban del mismo cliente:
`incidencias`, `sesiones`, `partidos`) y `app/admin/reasignaciones/page.tsx`
(`historial_reasignaciones`) consultan vía `lib/db/conTransaccion()` en vez
de PostgREST. A diferencia de la #155, aquí sí hace falta chequeo explícito
en JS en la mayoría de casos: `estadisticas_entrenadores()` es `SECURITY
DEFINER` (mismo patrón sin chequear nada), pero `actualizarEstadoIncidencia`
y las lecturas de `estadisticas`/`reasignaciones` (páginas, no acciones)
comprueban `es_admin()` a mano como el resto de acciones admin (#151-#154);
`crearIncidencia`/`cargarContextoIncidencia` no tienen una RPC equivalente a
la policy de INSERT de la operación de una incidencia (`puede_reportar_incidencia()` +
`creador_id = app_current_user_id()`), así que se replica llamando a
`puede_reportar_incidencia()` explícitamente antes del alta/lectura — único
caso de esta migración con una policy no trivial (no solo `es_admin()`) que
migrar a mano. `lib/notificarIncidencia.ts`: `notificarIncidencia()` deja de
recibir el `SupabaseClient` de quien la llama y lee la incidencia
directamente vía `lib/db/`, igual que ya hacía `notificarConflictoResuelto()`
con el cliente de service role; sus otras 4 funciones (que entonces todavía
usaban `crearClienteSupabaseAdmin()`) quedan fuera de alcance — cerrado más
tarde por la #176. Detalle completo en `docs/DATABASE.md`, sección
"Incidencias, estadísticas y reasignaciones (techdebt #156)".

**Sesión, entrenamiento puntual y generación diaria vía `lib/db/` (techdebt
#171):** completa la migración que la #155 dejó a medias — su propio PR
(#169) solo migró `cuadrante/actions.ts`, dejando sin migrar los otros 3
ficheros de su alcance original. `app/entrenador/sesion/[id]/actions.ts`
(`actualizarBalonesRecibidos`, `actualizarBalonesPerdidos`,
`guardarNotaHorario`, `finalizarSesion`, `reasignarSesion`,
`cancelarEntrenamientoSesion`, `deshacerCancelacionSesion`),
`app/entrenador/puntual/actions.ts` (`cargarDatosEntrenamientoPuntual`,
`comprobarConflictoHorarioPuntual`, `crearEntrenamientoPuntual`) y
`lib/generarSesiones.ts` (`asegurarSesionesDeHoy()`, deja de recibir el
`SupabaseClient` de quien la llama) pasan a `lib/db/conTransaccion()`. A
diferencia de la #155 (todo RPC `SECURITY DEFINER`), aquí las 4 primeras
funciones de `sesion/[id]/actions.ts` hacían `UPDATE` directo sobre
`sesiones` protegido solo por la policy `Solo quien lleva la sesión ahora
mismo puede editarla` — al perder RLS hay que comprobar a mano
`entrenador_real_id = usuarioId OR es_admin()` antes de escribir (más
estricto que el criterio admin/asignado/real/segundo de las RPCs de
cancelar/reasignar). Al auditar que no quedara ningún `.from()`/`.rpc()`
suelto se encontró una cuarta pieza fuera del alcance original de la #155:
`app/entrenador/sesion/[id]/page.tsx` marca la sesión `en_curso` y confirma
los balones automáticamente al abrirla (el permiso ya se comprobaba a mano
en JS antes de escribir, así que no hace falta chequeo nuevo) — se migra en
el mismo PR. Ver `docs/DATABASE.md`, sección "Driver PostgreSQL".

**Todas las lecturas restantes vía `lib/db/` (techdebt #173):** cierra el
hueco que dejaban 119.3-119.8/#171 al declarar "fuera de alcance" las
lecturas de `page.tsx` — esa asunción dejaba de sostenerse en cuanto
`app_current_user_id()` perdiera el fallback a `auth.uid()` (paso final de
la #157/119.9), porque no existe ningún mecanismo que fije
`app.current_user_id` para una petición que llega vía PostgREST. Alcance:
- **Puertas de acceso** (el cambio de mayor impacto de toda la épica —
  corren en casi cada petición): `proxy.ts` (chequeo de `usuarios.activo`,
  issue #8 — un fichero `proxy.ts`, a diferencia del antiguo
  `middleware.ts`, siempre corre en runtime Node.js, nunca en Edge, así que
  `pg` funciona sin configuración adicional — de hecho Next.js rechaza
  declarar `export const runtime` explícitamente aquí), `app/page.tsx`,
  `app/admin/layout.tsx` y `app/entrenador/layout.tsx` (desde la techdebt
  #247, las tres consultan roles vía el helper único `obtenerIdentidad()`/
  `tieneRol()` de `lib/auth/roles.ts` en vez de repetir cada una su propia
  query a `perfiles.rol`/`nombre`, que ya no existen como tales — ver
  "Separación persona/usuario/rol" más abajo).
- **Páginas de lectura**: `app/entrenador/sesion/[id]/page.tsx` (la consulta
  principal de la sesión, replicando las 2 policies de SELECT de
  `sesiones` — "Entrenador ve sus sesiones o admin ve todas" y "Segundo
  entrenador ve las sesiones de su equipo", que Postgres combina con OR),
  `app/entrenador/page.tsx` (bloque "como segundo entrenador"),
  `app/entrenador/cuadrante/page.tsx` y `app/admin/cuadrante/page.tsx`
  (mismo criterio de RLS replicada para la lectura de `sesiones` en el
  cuadrante del entrenador; el admin no necesita replicar nada porque
  `es_admin()` ya satisface ambas policies), `app/admin/page.tsx`,
  `app/admin/pabellones/page.tsx`, `app/admin/horarios/page.tsx`,
  `app/admin/temporadas/[id]/equipos/page.tsx`, `app/admin/temporadas/[id]/equipos/[equipoId]/page.tsx`,
  `app/admin/personas/page.tsx` y `app/admin/incidencias/page.tsx` —
  todas las páginas admin repiten `es_admin()` explícito aunque ya estén
  detrás del guard de `admin/layout.tsx`, mismo criterio que
  estadísticas/reasignaciones (#156).

**Envíos de email vía `lib/db/` (techdebt #176):** cierra un hueco que quedó
fuera del alcance auditado en la #156 — `obtenerDestinatariosAdmin()`,
`notificarConflictoResuelto()`, `obtenerEmailPerfil()` y
`obtenerDestinatariosEntrenadores()`, las 4 funciones de
`lib/notificarIncidencia.ts` que todavía leían `perfiles`/`incidencias` vía
`crearClienteSupabaseAdmin()` (PostgREST con la service role key), pasan a
SQL directo vía `lib/db/` sin `usuarioId` (desde la feature #583,
`conTransaccionSistema()`) — mismo patrón que
ya usaba `notificarIncidencia()` desde la #156: estas lecturas las dispara el
propio sistema, nunca un usuario autenticado concreto, y no dependen de RLS.
`notificarConflictoResuelto()` reconstruye a mano la misma forma anidada que
antes le daba la constante `CONSULTA_INCIDENCIA` (eliminada) vía PostgREST.
Con esto, `crearClienteSupabaseAdmin()` deja de usarse en todo el fichero —
sigue existiendo solo para Storage.

**Separación persona/usuario/rol (techdebt #247, Fase 1 del análisis
funcional #239):** la tabla `perfiles` (persona + credenciales + un único
`rol` en la misma fila) se separa en `usuarios` (credenciales de acceso:
`email`, `password_hash`, `activo`; conserva el `id` de `perfiles` — las FKs
existentes, incluidas las `CASCADE` de `sesiones_autenticacion`/
`tokens_credencial`, no se tocan), `personas` (datos propios: `nombre`,
`fecha_nacimiento`, `club_id`) y `persona_roles` (una fila por rol asignado a
una persona — catálogo: `admin`, `director_tecnico`, `tesorero`,
`responsable_material`, `entrenador`, `familia`, `deportista` — permitiendo
varios roles simultáneos sin duplicar persona). Las columnas que hoy
identifican "el entrenador de X" (`entrenador_real_id`,
`entrenador_asignado_id`, `entrenador_principal_id`...) siguen apuntando a
`usuarios.id`, no a `personas.id`. `es_admin()` y el resto de funciones
`SECURITY DEFINER` que leían `perfiles.rol` se reescriben contra
`usuarios`/`personas`/`persona_roles`; `nombres_perfiles()` se renombra a
`nombres_usuarios()`. Punto único de lectura de identidad en el servidor:
`obtenerIdentidad()`/`tieneRol()` (`lib/auth/roles.ts`), que sustituye las
tres queries `select rol from perfiles where id = $1` que antes repetía cada
puerta de acceso (`app/page.tsx`, `app/admin/layout.tsx`,
`app/entrenador/layout.tsx`) — sienta la base para que las issues de rol
deportista y rol familia de la Fase 1 añadan `/deportista` y `/familia` sin volver
a tocar el mecanismo. admin y entrenador siguen funcionando exactamente
igual (mismo login, mismos permisos); `director_tecnico`/`tesorero`/
`responsable_material` quedan catalogados sin usuario ni pantalla propia
todavía (el director técnico la tiene desde la feature #603 y el
responsable de material desde la #604).

**Rol deportista (issue #250, Fase 1 de la #239):** añade exactamente esa
`/deportista` sin tocar `obtenerIdentidad()`/`tieneRol()` — solo la rama nueva
en `app/page.tsx` y el guard nuevo de `app/entrenador/layout.tsx` (un
deportista que no sea también entrenador se redirige a `/deportista`;
`app/admin/layout.tsx` no cambia, ya bastaba con `tieneRol(..., 'admin')`).
El alta con cuenta propia va por `POST /api/deportistas` (ver tabla de rutas
API), no por `/api/entrenadores` — mismo mecanismo de invitación
(`enviarInvitacion()`, `lib/auth/invitacion.ts`) en ruta propia. Desde la
feature #579 la cuenta es opcional: un menor de 14 es solo persona + rol, y
la asistencia (`asistencias_evento.deportista_id`) cuelga de `personas`.

**Matriz de permisos y rol secretaria (feature #581, épica #572):** todas
las comprobaciones de acceso pasan por `lib/auth/permisos.ts`. Layouts y
`app/page.tsx` usan `puede(identidad, permiso)`/`rutaInicial()`; las
páginas de todas las áreas, `exigirPermiso(permiso)` (sin él, redirige a la ruta
de aterrizaje — una secretaria vuelve a `/admin/personas`); las Server
Actions y Route Handlers, `comprobarPermiso(client, permiso)` con el
`client` de su transacción (reemplaza a `comprobarEsAdmin`, mismo contrato
de retorno en cada call site). Personas y `POST /api/{entrenadores,
deportistas,familias}` piden `gestionarPersonas`; el resto de `/admin`,
`gestionarClub`; el alta de un admin o una secretaria,
`gestionarAdministradores`. Desde la feature #603 (rol director técnico)
`gestionarClub` se parte: lo deportivo (Resumen, Temporadas y sus
submódulos, Cuadrante, import/export de horarios, Reasignaciones,
Estadísticas, competiciones) pide `gestionarDeportivo`; ver Pabellones,
`verPabellones` (sin `gestionarClub`, `FilaPabellon`/`FilaCancha` con
`soloLectura`); Operaciones, `accederOperaciones`, con
`lib/operaciones/visibilidad.ts` como punto único del filtro de qué
operaciones ve y toca quien no tiene `gestionarClub` (página, actions y
conteo del Resumen). Editar pabellones, eliminar operaciones y configurar
alertas siguen en `gestionarClub`. Desde la feature #604 (rol responsable
de material) Estadísticas pide `verEstadisticas` (admin, director técnico y
responsable de material) y el inventario de balones de una cancha,
`gestionarBalones` (`actualizarBalonesCancha`, `FilaCancha` con
`soloBalones`); en `app/admin/layout.tsx`, `ocultarCon` esconde las tabs de
móvil que ya están en "Más" a quien la tiene. Editar/desactivar a una persona pasa por
`comprobarPermisoSobrePersonas()`: una secretaria no puede tocar a un admin
ni a otra secretaria (si pudiera cambiar su email de login, se quedaría la
cuenta con "recuperar contraseña"). El menú de `app/admin/layout.tsx` se
filtra por el permiso de cada entrada. `/admin/cuadrante/importar` es un
Client Component: su guardia va en un `layout.tsx` propio. El DNI llega
enmascarado a los componentes (`enmascararDni`, `lib/dni.ts`) y el completo
solo con `obtenerDniPersona()` al abrir el modal de edición. Desde la
feature #582 el DNI se lee y escribe en `datos_federativos_persona` (1:1
con `personas`), no en `personas`.

## Variables de entorno (solo nombres, tal como aparecen en `.env.local`)

Desde la feature #785 cada club tiene las suyas en `.env.local.<club>`
(`npm run dev:club -- <club>`); la plantilla comentada es `.env.club.example`.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (ningún código la lee: la app no tiene cliente de Supabase en el navegador)
- `SUPABASE_SERVICE_ROLE_KEY`
- `SMTP_HOST` (techdebt #586 — servidor SMTP del proveedor de email; Brevo: `smtp-relay.brevo.com`)
- `SMTP_PORT` (techdebt #586 — `587`, STARTTLS)
- `SMTP_USER` (usuario de acceso SMTP; con Brevo es el login SMTP de la cuenta, no la dirección remitente)
- `SMTP_PASSWORD` (clave SMTP del proveedor)
- `SMTP_FROM` (techdebt #586 — dirección remitente verificada en el proveedor; la usa `remitente()` de `lib/email/transportador.ts`)
- `DATABASE_URL` (techdebt #149 — conexión Postgres como dueño (`postgres`). Desde la feature #583 solo la usan las migraciones (`node-pg-migrate`) y la siembra/limpieza de tests; la app usa `DATABASE_URL_APP`)
- `DATABASE_URL_APP` (feature #583 — conexión de `lib/db/pool.ts` con el rol `app_voleibol`, no propietario y sujeto a RLS; obligatoria, sin fallback a `DATABASE_URL`. En Producción, por el Transaction pooler (puerto 6543) con usuario `app_voleibol.<ref>`; ver docs/CI.md)
- `FMVB_API_BASE_URL` (issue #360 — URL base de la API de intranet.fmvoley.com que consume `FMVBAdapter`, `lib/competiciones/proveedores/FMVBAdapter.ts`; API sin autenticación). Issue #460: también la usa `obtenerEscudoFMVB()` del mismo fichero (`GET /api/escudos/[proveedor]/[clubIdExterno]`).
- `RFEVB_API_BASE_URL` (issue #505 — URL base de la API de rfevb.fontventa.com que consume `RFEVBAdapter`, `lib/competiciones/proveedores/RFEVBAdapter.ts`; API sin autenticación, mismo criterio que `FMVB_API_BASE_URL`). También la usa `obtenerEscudoRFEVB()` del mismo fichero.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (issue #502 — acceso con Google; opcionales: sin ellas el botón no funciona. Las de desarrollo solo cubren `localhost`)
- `CRON_SECRET` (secreto compartido de las rutas `/api/*` que lanzan los crons de GitHub Actions; en Producción, variable del hosting y secret del repositorio)
- `APP_URL` (techdebt #891 — origen público de la app, p. ej. `https://app.club.es`: lo usa `origenActual()` para los enlaces de los emails y el `redirect_uri` de Google. Obligatoria en Producción; en una *preview*, la URL de esa preview. Es la misma que los workflows de cron esperan como `vars.APP_URL`. En local no hace falta)
- `WEB_PUBLICA_SLUG` / `WEB_PUBLICA_DATABASE_URL` (feature #793 — por club en `.env.local.<club>`, solo si publica su web; las lee `npm run web-publica:clubes`)
- `COPIA_DATABASE_URL` / `COPIA_S3_ACCESS_KEY_ID` / `COPIA_S3_SECRET_ACCESS_KEY` (techdebt #903 — por club en `.env.local.<club>`: conexión con el rol `copia_seguridad` y clave S3 de Storage; las lee `npm run copias:clubes`, que con ellas monta el secreto `COPIAS_CLUBES` del workflow «Copia de seguridad». La app no las usa)
- `VERCEL_ENV` (la fija Vercel; el bloque «Versión de la aplicación» de Ajustes muestra el entorno). `APP_VERSION` y `APP_FECHA_COMPILACION` no se configuran: las fija `next.config.ts` al compilar
- `WEB_PUBLICA` / `NEXT_PUBLIC_WEB_PUBLICA` (internas de la compilación de la web pública, `npm run build:web-publica`; no van en `.env`)
- `WEB_PUBLICA_SLUGS` (feature #728 — solo al compilar la web pública, `npm run build:web-publica`: slugs de los clubes separados por comas; no va en `.env.local`)
- `WEB_PUBLICA_CLUBES` (feature #728 — solo para `npm run datos:web-publica`: JSON con `slug` y `databaseUrl` de cada club; en GitHub Actions, secreto del mismo nombre. No va en `.env.local`)

Feature #751: ya no existen `FMVB_CLUB_ID`, `RFEVB_CLUB_ID` ni
`RFEVB_GRUPOS_IDS`. El id del club en cada federación (y los ids de grupo
de RFEVB) son datos del organizador en cada temporada (Temporadas ›
Organizadores, tabla `temporada_organizadores`, feature #750); los
adaptadores los reciben al construirse (`ContextoOrganizador`, ver
`lib/competiciones/contextoOrganizador.ts`). Las URL base de las APIs
(`FMVB_API_BASE_URL`, `RFEVB_API_BASE_URL`) siguen siendo variables de
entorno: no son datos del club.

Validación al arrancar (techdebt #902): `instrumentation.ts` llama a
`validarEntorno()` (`lib/entorno.ts`) una vez al arrancar el servidor, solo
con `NODE_ENV=production` y fuera de `WEB_PUBLICA=1`. Si falta alguna
obligatoria (`DATABASE_URL_APP`, `NEXT_PUBLIC_SUPABASE_URL`,
`SUPABASE_SERVICE_ROLE_KEY`, `SMTP_HOST`/`PORT`/`USER`/`PASSWORD`/`FROM`,
`CRON_SECRET`, `APP_URL`) el arranque falla nombrándolas todas; si faltan las de Google
(opcionales) solo avisa. Una variable vacía o en blanco cuenta como ausente.
`DATABASE_URL` no entra: solo la usan migraciones y tests.

El layout raíz (`app/layout.tsx`) es `force-dynamic`: lee el club de la base y
toda la app depende de la sesión, así que ninguna ruta es estática. Gracias a
eso `next build` no necesita base de datos (CI lo compila con variables
ficticias).

`.env.club.example` (feature #785) es la plantilla versionada de un club, con el origen de cada variable; excepción explícita al `.env*` de `.gitignore`.

Los tests fijan valores ficticios de `SMTP_*` en `tests/setup/config.ts` (nodemailer está mockeado, nunca se conecta).

`vercel.json` (techdebt #586) solo fija la región de las funciones, `dub1` (Dublín, UE, junto a Supabase `eu-west-1`).
