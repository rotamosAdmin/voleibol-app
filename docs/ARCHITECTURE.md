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
| `app/` | Rutas del App Router por área: `admin/`, `entrenador/`, `deportista/`, `familia/`, `arbitro/`, más las de acceso (`login`, `recuperar-contrasena`, `restablecer-contrasena`, `aceptar-invitacion`, `cambiar-contrasena-inicial`, `aprobar-cambio-email`, `confirmar-email`, `acuse-privacidad`, `privacidad`, `sin-acceso`). Cada módulo agrupa su `page.tsx` (componente de servidor), sus componentes de pantalla y su `actions.ts` (Server Actions). `app/api/` tiene los Route Handlers (ver «APIs»); `app/[club]/` y los `*.publica.tsx`, la web pública estática; `app/design-system/` es una página de muestra solo para desarrollo (`notFound()` en producción). |
| `components/ui/` | Componentes genéricos del sistema de diseño. |
| `components/<dominio>/` | Componentes de un dominio usados desde varias áreas: `resumen`, `entrenador`, `deportista`, `partidos`, `ligas`, `pabellones`, `patrocinadores`, `cuenta`, `competiciones`, `cuadrante`, `webPublica`. |
| `layout/` | `AppLayout` (áreas con sesión) y `AuthLayout` (pantallas de acceso). |
| `lib/db/` | Conexión (`pool.ts`, rol `app_voleibol`) y transacciones (`conTransaccion`, `conTransaccionSistema`), más comprobaciones compartidas de escritura (temporada abierta, cancha disponible, fusión y compartición de horarios, altas en equipo). |
| `lib/auth/` | Identidad propia: sesiones, tokens, contraseñas, roles y matriz de permisos (`permisos.ts`), límite de intentos, Google, invitación, recuperación y cambio de email. |
| `lib/actions/` | Server Actions compartidas entre áreas (autenticación, cuenta propia, horarios, análisis del rival). La información de un equipo (`lib/equipos/`): las páginas de cada área la leen en servidor y el modal de partidos la pide con `obtenerInformacionEquipoAction`. |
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
| `.github/workflows/` | CI (`tests.yml`), workflows de cron diario que llaman a `/api/*` (competiciones, purga), lanzados por cron-job.org, publicación de la web pública, caché de `node_modules` y limpieza de Actions. Ver `docs/CI.md`. |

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
  - **Logs sin datos personales:** se registra `datosSeguros(error)` (tipo, código y restricción), nunca el error entero: `detail` y los parámetros van a los logs de Vercel, fuera de la app (`compliance/05`). Vale para todo lo que corre en el servidor, no solo las acciones y las rutas: funciones de `lib/`, adaptadores de federación y componentes de servidor (techdebt #1043).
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
  - `tests/lib/erroresSinDetallesInternos.test.ts` falla si un fichero `'use server'` o una ruta de `app/api/` concatena `.message` en una respuesta, o si cualquier fichero de servidor de `app/`, `lib/`, `components/` o `layout/` (todo salvo los `'use client'`) vuelca el error entero con `console.error(texto, error)`. `tests/lib/accionesConAutorizacionComun.test.ts` falla si un fichero `'use server'` fuera de la lista de excepciones importa `obtenerUsuarioActual` o `comprobarPermiso`, o define un `autorizar()` / `cuentaDeLaSesion()` propio.
  - **Todo punto de entrada llega a una comprobación (techdebt #895).** Cada función exportada de un fichero `'use server'` y cada `GET`/`POST`/… de `app/api` llama —ella o una función de su mismo fichero— a `obtenerUsuarioActual`, a un envoltorio de `lib/actions/accion.ts`, a `comprobarPermiso`/`comprobarPermisoSobrePersonas`/`exigirPermiso` o a `autorizadoComoCron`; la puerta va en el punto de entrada, no en una función de `lib/`. Lo público a propósito (login, recuperación con token, API pública de liga, privacidad, icono) va en `PUBLICAS` de `tests/setup/puntosDeEntradaServidor.ts` con su motivo, y un envoltorio de módulo que agrupa el permiso de varias acciones (`escribirEnEdicion`), en `ENVOLTORIOS`. Sin sesión no se toca la base: lo que haya que leer antes de comprobar el permiso (la zona del club para validar una fecha) se lee dentro de la transacción (`zonaClubDe(client)`). Lo comprueban `tests/lib/autorizacionAcciones.test.ts` (estático) y `tests/lib/autorizacionAccionesAnonimo.test.ts` (llama a todas sin cookie: ninguna abre transacción).
- **Límite de peticiones y abuso (techdebt #1039):** la app no limita nada por sí misma salvo lo que escribe en `intentos_acceso`; lo demás lo hace el **Firewall de Vercel** (`docs/INSTALACION_CLUB.md` §15: una regla de *rate limit* por IP en cada proyecto) y el tope de gasto. Lo que cualquiera puede pedir se escribe pensando en que se pedirá en bucle:
  - Una ruta o página pública (sin sesión) no hace trabajo caro sin guardar su resultado: lo costoso (`sharp`, descargas de Storage) se guarda en memoria (`iconoClubGuardado`) o en la CDN con `s-maxage`, y también las respuestas `404` (`respuestaApiLiga`), para que una URL inexistente pedida mil veces no llegue mil veces a la base.
  - Una acción que **envía un email a una dirección que elige quien la pide** pasa antes por un límite de `lib/auth/limiteIntentos.ts` (recuperación de contraseña, cambio de email) y su respuesta no revela si esa dirección ya tiene cuenta. Un email nuevo de este tipo entra en `EMAILS_A_DIRECCION_ELEGIDA` de `tests/lib/emailsConLimite.test.ts`.
  - Una ruta que **crea filas con un id que elige el cliente** comprueba antes que el id existe en los datos que ya trajo otra vía (los escudos: solo de clubes que aparecen en una competición del proveedor), para que la tabla no crezca con ids inventados.
- **Conexión a Postgres con TLS (techdebt #1034):** todo `Pool`/`Client` de `pg` (la app, los scripts de `scripts/`) se crea con `opcionesConexion(url)` de `lib/db/conexionSegura.ts` (`new Pool({ ...opcionesConexion(url), max })`, `new Client(opcionesConexion(url))`), y lo que solo acepta una URL (`node-pg-migrate`, `supabase db push`) recibe `urlConTls(url)` (en `scripts/club/`, `entornoMigraciones(club)`). En local (`127.0.0.1`, `localhost`, `::1`) va sin TLS; en cualquier otro host, con la CA de Supabase de `certificados/supabase-ca.crt` y comprobando el nombre del servidor, sin variable que lo desactive. Las URLs no llevan `sslmode`: `pg` lo pondría por encima de la opción `ssl`, así que se rechaza. La CA se lee con `fs` y `next.config.ts` la añade al build (`outputFileTracingIncludes`). La copia de seguridad (`pg_dump`/`psql`) exporta `PGSSLMODE=verify-full` y `PGSSLROOTCERT` con la misma CA, y el SMTP exige STARTTLS (`requireTLS`). Lo comprueba `tests/lib/conexionesPostgresConTls.test.ts`; certificado y despliegue en `docs/CI.md` §«Conexión TLS a Postgres».
- **Datos personales de mínimo privilegio (techdebt #1041):** el contacto de las personas (`telefono`, `email`, `direccion`, fecha de nacimiento) y el email de una cuenta no se leen de las tablas `personas` y `usuarios` — `app_voleibol` no tiene `SELECT` en esas columnas —, sino de las vistas `personas_completas` y `usuarios_completos` (`from personas_completas p`), que solo devuelven la fila a quien gestiona personas, a la propia persona y a quien está a su cargo, y al camino de sistema. Una consulta que solo necesita el nombre sigue leyendo `personas`; una que agrupa lee el contacto con una subconsulta (las vistas no tienen clave primaria que justifique el `group by`).
  - La contraseña y la cuenta de Google viven en `credenciales_usuario`, solo del camino de sistema: se leen y se fijan con `lib/auth/credenciales.ts` (`leerHashContrasena`, `fijarContrasenaUsuario`) dentro de `conTransaccionSistema`, salvo el alta con contraseña temporal y el restablecimiento, que los hace quien gestiona personas y fijan el hash con `fijar_contrasena_usuario()`. Qué métodos de acceso tiene una cuenta (y si tiene la verificación en dos pasos) se pregunta con `estado_credenciales_usuario()`; las columnas `totp_*` siguen la misma regla (§Autenticación, «Verificación en dos pasos»).
  - Una cuenta no actualiza su propia fila de `usuarios`: lo que cambia en su nombre (último acceso, contraseña inicial, email confirmado) va por `conTransaccionSistema` después de comprobar la sesión o el token.
  - La edad de las deportistas y el teléfono de sus tutores, para su entrenador, salen de `contacto_deportistas_equipo()`; ninguna política abre `personas` ni las familias a quien no las gestiona.
  - Lo comprueban `tests/rpc/rlsRealDatosPersonales.test.ts` (una columna nueva sin ocultar ni conceder falla) y `tests/lib/contactoPorVistas.test.ts` (ningún fichero de `app/` ni `lib/` lee esas columnas de la tabla).
- **Storage:** solo con `crearClienteSupabaseAdmin()` (service role) desde el servidor; buckets privados con URL firmada.
- **Módulos con secretos solo en el servidor (techdebt #1043):** `lib/db/pool.ts`, `lib/supabaseAdmin.ts`, `lib/auth/google.ts` y `lib/auth/secretoCron.ts` empiezan por `import 'server-only'`: si un componente `'use client'` los importa, aunque sea de forma indirecta, la compilación falla. Fuera de Next ese paquete lanza al importarse salvo con la condición `react-server`: los tests lo resuelven a su módulo vacío (`vitest.config.mts`) y los scripts de `tsx` de `package.json` se lanzan con `tsx --conditions=react-server` (`npm run datos:web-publica` y `web-publica:clubes` cargan `lib/db/` en ejecución). Un módulo nuevo que lea un secreto lo importa también; lo comprueba `tests/lib/modulosConSecretosServerOnly.test.ts`. Con esa condición `react` no trae `createContext`, así que un script que llegue a `lib/auth/permisos.ts` (`redirect` de `next/navigation`) llama antes a `usarNavegacionDeServidorDeNext()` (`scripts/club/nextEnScripts.ts`), que carga la variante de servidor de Next (`npm run clupik:subir`).
- **CSV que genera la app (techdebt #1043):** cada celda se compone con `celdaCSV` (`lib/csv.ts`): entre comillas y con un `'` delante si empieza por `=`, `+`, `-`, `@`, tabulador o retorno, para que Excel no ejecute un nombre como fórmula. Lo comprueba `tests/lib/csv.test.ts` (toda ruta que responde `text/csv` usa `celdaCSV`).
- **Imágenes y fotos que sube una persona (techdebt #906):** nunca llegan a Storage tal cual. El contenido real lo decide `sharp` (`lib/recodificarImagen.ts`: `formatoRealDeImagen`, `aJpegSinMetadatos`), no el `type` que declara el navegador, y lo que se sube es lo recodificado: sin EXIF (GPS, fecha y modelo del teléfono), con la orientación aplicada, acotado de lado y sin contenido ajeno a la imagen. Las imágenes del club pasan por `procesarImagenClub` (`lib/imagenesClub.ts`); las fotos de incidencias y de la checklist de cierre, por `procesarFotoIncidencia` (`lib/fotoIncidenciaSubida.ts`: JPEG de como mucho 1600 px, siempre `.jpg`). En el navegador, `reducirImagen`/`reducirFoto` (`lib/reducirImagen.ts`) reducen la imagen antes de enviarla para caber en el límite de 1 MB de una Server Action (objetivo de 700 KB para las fotos, hasta 15 MB de original); decodifican en un lienzo, así que un HEIC del iPhone sale ya como JPEG en Safari, y en un navegador que no lo lee la reducción avisa en vez de subir un fichero que el administrador no vería. Las fotos antiguas (HEIC o con EXIF) no se reprocesan. Una subida nueva a Storage reutiliza un procesador o añade el suyo con `sharp`; lo comprueba `tests/lib/subidasDeImagenesProcesadas.test.ts`. Toda imagen se abre con `abrirImagen` (`lib/recodificarImagen.ts`), que fija el tope de 100 Mpx (`limitInputPixels`) contra las «bombas de descompresión»: es el único fichero que importa `sharp`, también para escudos e iconos (techdebt #1043, mismo test).
- **Datos del club en el cliente:** cada página cliente se divide en `page.tsx` de servidor (resuelve el club) + componente cliente (`docs/DECISIONES.md`). La zona horaria es la excepción: llega por contexto (ver «Zona horaria del club»).
- **Errores y carga:** cada área (`admin`, `entrenador`, `deportista`, `familia`, `arbitro`) tiene `error.tsx` y `loading.tsx` propios; `app/error.tsx` cubre lo que queda fuera de un área y los fallos de los layouts de área (un `error.tsx` no captura el `layout.tsx` de su mismo nivel) y `app/global-error.tsx`, el layout raíz (lleva su propio `<html>`). Todos pintan `PantallaError` («Reintentar» llama al `retry` del límite de Next, que vuelve a pedir la pantalla; `reset` solo limpia el estado) y `EsqueletoCarga`. `redirect()` y `notFound()` no se capturan en `try/catch` propios. `app/admin/pabellones/loading.tsx` conserva el suyo con cabecera.
- **Emails:** todo email HTML se compone con `componerEmail` de `lib/email/plantilla.ts`: contenedor, título, subtítulo, pie «Enviado con Rotamos» y bloques (`parrafoEmail`, `filaEmail`, `etiquetaEmail`, `notaEmail`, `avisoEmail`, `enlaceEmail`) que escapan su texto en un solo sitio (`escaparHtml`). Cada email solo aporta su texto plano y la lista de bloques; los colores vienen de `obtenerColoresEmail()`. Los 9 correos salientes (5 avisos de `lib/notificarIncidencia.ts`; invitación, recuperación y los dos de cambio de email en `lib/auth/`) la usan. Un email nuevo no escribe a mano `<h2>`, el contenedor ni el pie; `tests/lib/coloresEmail.test.ts` lo comprueba.
- **Tipos solo en CI (bugfix #1052):** `next build` no comprueba tipos (`typescript.ignoreBuildErrors` en `next.config.ts`): el build de Vercel agotaba la memoria del contenedor al hacerlo, y el job «Tipos y compilación» de CI ya ejecuta `tsc --noEmit` sobre todo el repositorio. Quitar ese paso del workflow deja los tipos sin comprobar en ninguna parte; lo comprueba `tests/lib/tiposSoloEnCi.test.ts`. Ver `docs/CI.md`.
- **Utilidades comunes (techdebt #910):** lo que se repetía con otro nombre en cada pantalla vive en un solo sitio y no se vuelve a escribir: las fechas se formatean con `lib/formatoFecha.ts` (`fechaCortaDeDia` para «15/10/2026» de una fecha ISO, `fechaLargaDeDia`, `rangoSemana`…, siempre con la zona del club si es un instante); el día de la semana de una fecha de calendario es `diaSemanaDe` (`lib/zonaHoraria.ts`), nunca `new Date(…T12:00:00).getDay()`; la duración por defecto de un entrenamiento es `DURACION_ENTRENAMIENTO_POR_DEFECTO_MINUTOS` (un `?? 90` suelto no existe; con la duración del club solo se precarga la hora de fin de un entrenamiento nuevo); la aritmética de minutos y el solapamiento de horarios son `aMinutos`, `minutosAHora`, `duracionEnMinutos` y `seSolapanHorarios` de `lib/minutosHorario.ts`; el estilo del campo de formulario es `CampoTexto`/`CampoSelect`/`CampoAreaTexto` de `components/ui/Campo.tsx` (docs/DESIGN.md §FormField); y el formato de un email es `esEmailValido` / `validarEmailOpcional` de `lib/validacionEmail.ts` (techdebt #1037): una lista cerrada de lo que puede llevar una dirección (una sola `@`, sin espacios, comillas, `;`, `,`, `<`, `>`, paréntesis ni saltos de línea, máximo 254 caracteres), porque `nodemailer` puede entregar una dirección «doble» a otro buzón. La usan las altas (deportista, tutor, entrenador, administrador), la importación CSV, el cambio de email, los emails de contacto y de protección de datos, los patrocinadores y los clubes de liga, con el mismo criterio en el formulario y en el servidor; nadie escribe su propia expresión regular de email. Antes de enviar, la invitación, el enlace de recuperación y los avisos (`destinatariosParaEnvio`) descartan además las direcciones ya guardadas que no lo cumplan, y el remitente (`remitente()` de `lib/email/transportador.ts`) es un objeto `{ name, address }` para que `nodemailer` escape el nombre del club. Lo comprueba `tests/lib/utilidadesComunesSinCopias.test.ts`.
- **Alta y edición comparten implementación (techdebt #908):** un formulario de alta y su edición no son dos copias: la lógica va en un hook (`useFormularioPartido`, `useHorasHorario`/`buscarConflictosHorario` de `lib/formularioHorarioEquipo.ts`, `useTutorNuevoOExistente`, `useBorrarEntrenamientoPuntual`, `useEnvioModal`) o en una función de `lib/` (`lib/familia/altaTutor.ts`, que llaman las dos rutas de tutores), y los campos en un componente que recibe lo que cambia (`CamposPartido`, `CamposTutor`, `ModalFormularioGuardado`, `AccionCuadranteConMotivo`, `BloquesFichaPersona`); lo que difiere a propósito entre alta y edición (placeholders, texto de la confirmación, botón destructivo, valores iniciales) es una opción, no una copia. Los componentes de interfaz repetidos en varias pantallas están en `components/ui/` (`SubidaCSV`, `MenuAcciones`, `FiltrosPorFechas`, `ContactoPersona`). La duplicación total se mide con `npm run duplicacion` (jscpd, bloques de ≥ 8 líneas y ≥ 60 tokens) y CI falla por encima del 1,5 % (hoy, 1,3 %); lo comprueba `tests/lib/duplicacionConUmbral.test.ts`.
- **Derbi: dos equipos del club (feature #1089):** un partido entre dos equipos del club es una fila de `partidos` por equipo (cada una con su convocatoria y asistencia) y las listas generales lo muestran una sola vez, con una sola regla en `lib/competiciones/derbis.ts`: `SQL_DERBI_CLAVE` (la clave `proveedor_id:external_id` de las cuatro fuentes con id de partido propio: liga, FMVB, RFEVB y Clupik), `derbisDeLasClaves` / `clavesDeDerbi` (qué claves son un derbi: rival del club) y `sinDerbisRepetidos`. Una lista nueva de partidos de varios equipos usa esa regla y no reconoce los derbis por su cuenta: en el servidor, `derbisDeLasClaves` + `sinDerbisRepetidos` (Hoy, Próximos partidos); en las pantallas con filtros, `PartidoAdmin.derbiClave` y la deduplicación después de filtrar (`usePartidosFiltrados`). Lo comprueban `tests/lib/derbis.test.ts`.
- **Pantallas gemelas por rol (techdebt #909):** lo que hacen igual dos roles se escribe una vez y cada rol aporta solo lo suyo. Los `layout.tsx` de las cinco áreas empiezan con `cargarLayoutArea` (`lib/auth/cargarLayoutArea.ts`: club, sesión, identidad y a dónde redirige a quien no es del área) y montan `LayoutArea` (`layout/LayoutArea.tsx`) con su navegación; el Cuadrante de Admin y Entrenador es `VistaCuadrante` (con `diasDelCuadrante`, `semanaSolicitada`, `filtrosDeCuadrante` y `filtrarEntradasCuadrante`) y cada `page.tsx` solo carga con la función de su rol y decide tarjetas y acciones; el Calendario de Deportista y Familia es `VistaCalendarioEquipos`; «Más», `PantallaMas`; y en el detalle de partidos, `BloquesDetallePartido`, `BloqueAsistencia` y `DetallePartidoAbierto` (`components/deportista/`). Una pantalla nueva con gemela empieza por la vista común, no por copiar la página. Lo comprueba `tests/lib/pantallasGemelasSinCopias.test.ts`.
- **Cumplimiento del Design System (techdebt #904):** una confirmación es `useConfirmacion()`/`ModalConfirmacion` (`components/ui/`), nunca `confirm()` ni `alert()`; un estado sin datos es un `EmptyState` (con `sinMarco` dentro de una tabla, modal o tarjeta), nunca un `<p>No hay …</p>`; una insignia es `StatusBadge` y un botón `PrimaryButton`/`SecondaryButton`, no clases a mano. Los modales propios de una ficha viven junto a ella, no en una carpeta de ruta sin página. Lo comprueba `tests/lib/designSystemSinDesviaciones.test.ts` (detalle en `docs/DESIGN.md` §ModalConfirmacion).
- **Adaptadores de federación:** `FMVBAdapter` y `RFEVBAdapter` (`lib/competiciones/proveedores/`) son clases independientes que implementan `CompetitionProvider`. Que las dos federaciones usen el mismo backend (Fontventa) no las une: lo común vive en `ClienteFontventa.ts` (la clase) y `fontventaApoyo.ts` (sus tipos y funciones sueltas) y cada adaptador lo usa **por composición**, nunca por herencia. El cliente concentra las peticiones HTTP y sus errores, la normalización de partidos, resultados, clasificación y catálogo, el escudo y los pabellones del club; cada adaptador declara lo suyo (nombre y variable de entorno en su `ConfigFederacion`, campos de configuración, de dónde salen los grupos del club, zona horaria de la hora publicada y, en FMVB, las actas) y sus métodos delegan en una línea, de modo que cualquiera puede reemplazarse sin tocar al otro. Si una federación deja de usar Fontventa, su adaptador deja de crear el cliente y la otra no cambia; un adaptador nuevo del mismo backend se apoya en él sin copiar nada. Un organizador de otra plataforma sigue el mismo patrón: `ClupikAdapter` (features #1062 y #1063, ADS Sierra y cualquier organizador que publique en clupik.pro) usa `ClienteClupik.ts`, que no pide nada a clupik.pro (su reto anti-bots bloquea a todo lo que no es un navegador): lee las páginas que el admin guarda desde su navegador y sube al bucket privado `clupik` de Storage (`almacenClupik.ts`, `<temporada>/<categoría>/<fase>/<grupo>/`; cada página dice si es calendario o clasificación por su dirección canónica y, si hay varias de un tipo, vale la última subida), y `paginasClupik.ts`, que las lee con `parse5` (una fila sin lo esperado hace fallar la sincronización). Su catálogo es un grupo por carpeta de las categorías de ADS Sierra (`CATEGORIAS_CLUPIK`, cuyas carpetas crea si faltan), y como Clupik no asocia equipos a un club, el adaptador implementa `listarEquiposExternos` para que el admin elija el propio al enlazar (`competiciones.equipo_externo`); `adaptadorEligeEquipoExterno` (`construirAdaptador.ts`) se lo dice a la pantalla con `obtenerProveedoresDeTemporada`, que por eso vive en `lib/temporadas/obtenerCompeticionesDeTemporada.ts` (solo servidor). Un adaptador no hace `fetch` ni copia bloques del cliente; lo comprueba `tests/lib/adaptadoresFederacionSinCopias.test.ts`.
- **Tamaño de los ficheros (techdebt #970):** ningún fichero de `app/`, `lib/`, `components/` o `layout/` pasa de ~400 líneas. Se divide por responsabilidad, no por tamaño: un fichero de Server Actions, por subdominio (`competicionesCrudActions`, `competicionesCatalogoActions`…, con lo que comparten en un módulo sin `'use server'`: `competicionesResultado.ts`); un explorador cliente, con una pestaña por fichero y el estado compartido en el padre (`PersonasExplorer` y `pestanas/`); un componente grande, en subcomponentes de presentación que reciben valores y callbacks (`PanelPabellon` y `panel/`) o en hooks por flujo (`PantallaSesion` y sus `use*Sesion`); una página, con la carga de datos en una función de `lib/` (`cargarCuadranteAdmin`, `cargarCuadranteEntrenador`) y las entradas montadas fuera. Un fichero que tiene motivo para seguir grande (un catálogo como `app/design-system/page.tsx`) lleva en el propio fichero una nota «supera las ~400 líneas a propósito» con el motivo. Lo comprueba `tests/lib/ficherosSinExcesoDeLineas.test.ts` (tope de 420 líneas).
- **Tareas programadas:** rutas `/api/*` protegidas con `CRON_SECRET`, llamadas a los dos clubes desde cron-job.org: las frecuentes, directamente; las diarias, a través de un workflow de GitHub Actions que cron-job.org lanza. Ver `docs/CI.md` §«Tareas programadas».
- **Web pública:** exportación estática de las páginas `*.publica.tsx`, sin Server Actions ni API propias; solo avisa de cada visita a `POST /api/visitas-web-publica` (ver «Web pública de partidos»).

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
  adaptador usa `Atlantic/Canary` cuando el propio partido lo marca (la API
  añade `horaCanarias` y la de la península entre paréntesis a la hora:
  «12:00 (13:00 en la Península)»; se lee siempre la primera, con
  `horaDelPartido`) y, si no, consulta una vez por club local sus pabellones
  (`getPabellonesClub`): con código postal de Canarias (35, 38), también
  `Atlantic/Canary`; si no, o si la consulta falla, `Europe/Madrid`.
  Clupik da el instante en UTC (atributo `data-sort` de la fecha; el texto
  visible pone siempre «GMT+1», también en verano).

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
- **Contador de visitas** (feature #774). Sin cookies, sin almacenamiento y
  sin datos de quien visita. `WebPublicaClub` hace un `POST` al cargar
  `datos.json` (`enviarVisitaWebPublica`, `lib/webPublica/enviarVisita.ts`:
  `mode: 'no-cors'`, cuerpo `text/plain` con `{slug, pagina}` y sin
  credenciales, así que no hay preflight ni cabeceras CORS; si falla, no se
  nota), una vez por carga de página, a la `appUrl` que trae `datos.json`
  (`APP_URL` del club, que añade `npm run web-publica:clubes` al secreto
  `WEB_PUBLICA_CLUBES`). `POST /api/visitas-web-publica` es pública
  (`RUTAS_PUBLICAS` del `proxy.ts`, `PUBLICAS` de los tests de
  autorización) y responde 204 sin tocar la base si el `Origin` no es
  `https://rotamos.github.io`, el user agent es de un rastreador
  (`esBot`), el `slug` no es `WEB_PUBLICA_SLUG` del servidor (variable de
  su proyecto de Vercel; sin ella no cuenta nada) o la página no es
  Partidos/Clasificación. Si todo cuadra, `registrarVisita()`
  (`lib/webPublica/visitas.ts`) suma 1 a `visitas_web_publica` (por página y
  día de la zona del club, `INSERT … ON CONFLICT`, camino de sistema).
  Ajustes › KPI lo muestra con `obtenerResumenVisitas()`; la purga diaria
  borra los recuentos de más de 12 meses. El recuento es orientativo (la
  ruta es pública y no limita por IP).
- **CSP** (techdebt #1036). GitHub Pages no admite cabeceras: `empaquetar.mjs`
  inserta en cada HTML un `<meta http-equiv="Content-Security-Policy">`
  (`scripts/web-publica/csp.mjs`) con los scripts en línea admitidos por hash
  y `connect-src` limitado al propio origen y a las `appUrl` de
  `WEB_PUBLICA_CLUBES`. Ver `docs/CI.md` §«CSP de la web pública». `datos.json`
  nunca lleva datos de personas (`entrenadorId`, `entrenadorNombre`,
  `convocatoria`, `respuestaActual` van a `null`; lo comprueba
  `tests/lib/datosWebPublicaSinPersonas.test.ts`).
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
| `identidad` | Los 16 campos de `DatosIdentidadClub` (`lib/identidadClub.ts`), ya normalizados: `nombre`, `nombreCorto`, `nombreApp` (nombre de la app instalada; un fichero antiguo sin él se importa con `null`), `subtitulo`, `ciudad`, `emailContacto`, `telefono`, `web`, `descripcion`, `cif`, `numeroRegistro`, `fechaConstitucion` (`YYYY-MM-DD`), `redInstagram`, `redX`, `redFacebook`, `redYoutube` (solo el usuario). `null` si están vacíos. |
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
* `app/arbitro/` — área del árbitro (#831): `layout.tsx` (sidebar y BottomNav; exige `accederArbitro`), `page.tsx` y `actions.ts` (Server Actions de resultados: `introducirResultadosLiga`; anular un no presentado exige `gestionarDeportivo` y corregir un finalizado, `corregirPartidoFinalizadoLiga`, solo del admin — feature #1019; también `marcarTiempoMuertoLiga`/`quitarTiempoMuertoLiga`); `components/ligas/` — `PartidosLigaExplorer`, `FilaPartidoLiga`, `ModalResultadoPartidoLiga` (también en la pestaña Jornadas de la edición; desde la #876, flujo detalle → set en curso → resumen con `MarcadorSetEnCurso`, `ResumenFinalizarPartidoLiga`, `TablaSetsLiga` y `ModalActaPartidoLiga`; `obtenerActaLiga` lee el acta bajo los mismos permisos). Desde la #875 el árbitro solo ve y modifica los partidos que cubre una asignación suya: `lib/ligas/arbitrosLiga.ts` (puro: niveles `edicion`/`jornada`/`partido`, `cubrePartido`, `arbitrosDelPartido`, `validarEntradaAsignacion`), `lib/ligas/arbitrosLigaDb.ts` (lecturas, escrituras y `SQL_PARTIDO_ASIGNADO_AL_USUARIO`, que usa `obtenerPartidosLiga(..., { soloAsignados })`) y `app/admin/ligas/arbitrosActions.ts` (Server Actions de asignación, `gestionarDeportivo`); la UI está en la pestaña Jornadas (`ModalArbitrosLiga`) y en Personas › Árbitros (`app/admin/personas/arbitros/[id]/`: `FichaArbitro`, `ModalAsignarArbitro`).
* `lib/ligas/clasificacion.ts` — clasificación de una edición (#832), pura: `calcularClasificacion` (puntos 3/2/1/0, desempates en orden y sorteo guardado), `empatesPendientes`, `sorteoValido`, `aFilaClasificacion` (a la fila de `TablaClasificacionCompacta`) y `significadosColumnasLiga`; la reutilizan el adaptador (#833) y la API (#834). `lib/ligas/clasificacionDb.ts` — `obtenerClasificacionEdicion` (solo partidos finalizados) y `fijarSorteo`; `app/admin/ligas/ClasificacionLiga.tsx` y `ModalSorteoLiga.tsx` — pestaña Clasificación de la edición. `TablaClasificacionCompacta` admite la prop `significados` (leyenda propia por columna).
* `lib/ligas/edicionLiga.ts` — participantes y pabellones de una edición (#829): lecturas (`obtenerCabeceraEdicion`, `obtenerParticipantes`, `obtenerEquiposDisponibles`, `obtenerPabellonesLiga`, `obtenerPabellonesDelClub`) y escrituras que comprueban temporada abierta y pertenencia (`anadirParticipantePropio/Externo`, `actualizarParticipanteExterno`, `quitarParticipante`, `anadirPabellonDelClub/Externo`, `actualizarPabellonExterno`, `quitarPabellonLiga`). `participanteTienePartidos` es el gancho que completa la #830.
* `app/admin/ligas/[ligaId]/[temporadaId]/` — pantalla de la edición (`EdicionLigaExplorer`: pestañas Participantes y Pabellones con `?pestana=`); sus Server Actions están en `app/admin/ligas/actions.ts` (`anadirParticipantePropioLiga`, `guardarParticipanteExternoLiga`, `quitarParticipanteLiga`, `anadirPabellonDelClubLiga`, `guardarPabellonExternoLiga`, `quitarPabellonDeLiga`).
* `app/admin/ligas/` — pantalla y Server Actions (`gestionarDeportivo`); el logotipo reutiliza `procesarImagenClub`/`subirImagenClub`/`borrarImagenesClub` (`lib/imagenesClub.ts`, tipo `liga` en `lib/formatoImagenClub.ts`).
* `obtenerCatalogoOrganizadores` toma el logo de `logo_url` y, si no hay, del adaptador (`escudoOrganizadorDelAdaptador`).
* `construirAdaptador('liga')` devuelve `LigaAdapter` (#833): una liga del club es un organizador más, que lee de las tablas de la liga en vez de una API externa.
* `lib/ligas/apiPublica.ts` (puro: tipos y serializadores con lista blanca de campos), `apiPublicaDb.ts` (`obtenerDatosPublicosLiga`, lecturas como sistema reutilizando `obtenerJornadas`, `obtenerPartidosLiga` y `obtenerClasificacionEdicion`) y `respuestaApiLiga.ts` (404, caché y 500 comunes) — API pública de la #834; rutas en `app/api/ligas/[liga]/[edicion]/{jornadas,resultados,clasificacion}/route.ts`.

### API pública de liga (feature #834)

Solo lectura, JSON, sin autenticación (`/api/ligas/` en `RUTAS_PUBLICAS` de `proxy.ts`), para que webs de otros clubes muestren una edición sin acceso a la app. Solo datos deportivos: nombres de equipos y clubes, pabellón y resultados; nunca personas (ni árbitros) ni ids internos de pabellón. Cada equipo es `{ id, nombre, club, escudo }` con el id del participante en la edición. Desde la feature #966, con campos solo aditivos (`lib/ligas/apiPublica.ts`):
  * `escudo`: la URL absoluta del PNG del club en el bucket público `club` (`escudosDeParticipantesLiga`, `lib/ligas/escudoParticipanteLiga.ts`), o `null`.
  * `/resultados`: `acta`, la URL absoluta de la página pública `/liga/acta/<id>` (`rutaActaPublica`), e `incomparecencia: { ausente }` en un 0-2 por no presentado.
  * `/jornadas`: `estado` de cada jornada (`estadoJornada`) y `calendario: { crucesTotales, crucesProgramados }` (`calendarioPublico`).
  * El origen de las URL sale de `origenActual()` (`APP_URL`).

  La página del acta (`app/liga/acta/[partido]/page.tsx`, en `RUTAS_PUBLICAS`) carga con `obtenerActaPublicaLiga` (`lib/ligas/actaPublicaLiga.ts`, como sistema): solo de un partido `finalizado` y sin personas (`actaSinPersonas`, `lib/partidos/actaLiga.ts`, lo mismo que la vista `web_publica_partidos`); si no, 404. `404` si la liga o la edición no existen o los ids no son uuid; `200` con listas vacías si la edición aún no tiene datos. `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` (el `404`, `public, s-maxage=60`: techdebt #1039). Todas las respuestas llevan `liga`, `temporada` y `reglas` (`setsPartido`, `puntosSet`, `puntosSetDecisivo`, `diferenciaMinima`, `duracionPartidoMin`). Ejemplos de respuesta completos y al día (los de abajo omiten los campos de la #966), para quien la consume: [`API_LIGA_EJEMPLOS.md`](API_LIGA_EJEMPLOS.md).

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

## Tecnologías y dependencias

Las versiones exactas, en `package.json` (Dependabot propone las actualizaciones).

| Paquete | Uso |
|---|---|
| `next` | Framework (App Router) |
| `react` / `react-dom` | UI |
| `@supabase/supabase-js` | Solo Storage, con service role (`lib/supabaseAdmin.ts`) |
| `server-only` | Marca los módulos con secretos: la compilación falla si un componente cliente los importa (techdebt #1043) |
| `sharp` | Procesar en el servidor las imágenes del club (escudo, logotipos, favicon) y las fotos de incidencias y cierres |
| `nodemailer` | Email por SMTP (recuperación, invitaciones, cambio de email, avisos) |
| `pg` | Driver Postgres: todo el acceso a datos (`lib/db/pool.ts`, `conTransaccion.ts`). `pool.ts` desactiva el parseo de `date`/`timestamp`/`timestamptz` a `Date` (`types.setTypeParser`): el código asume el texto ISO. Un `timestamptz` llega en UTC: su día de calendario se saca con `fechaHoyEnZonaClub(new Date(...))` (`lib/zonaHoraria.ts`), nunca con `slice(0, 10)` |
| `node-pg-migrate` (dev) | Migraciones sobre `migrations/` (`supabase/migrations/` es solo la línea base congelada; ver `docs/CI.md`) |
| `tailwindcss` + `@tailwindcss/postcss` | Estilos (Tailwind v4, sin `tailwind.config`: los tokens en `@theme` de `app/globals.css`) |
| `react-markdown` + `remark-gfm` | Pintar el Markdown de `textos_legales` en `/privacidad` con los tokens del Design System (`app/privacidad/ContenidoTextoLegal.tsx`); `remark-gfm` por las tablas. No interpreta HTML incrustado. `ModalPrivacidad` lo importa con `next/dynamic`: ninguna pantalla lo lleva en su carga inicial |
| `lucide-react` | Iconos (única librería permitida, `docs/DESIGN.md`) |
| `typescript`, `eslint`, `eslint-config-next` | Desarrollo |
| `vitest` | Tests (dos proyectos, ver «Tests») |
| `@testing-library/*`, `jsdom` | Tests de componentes |
| `tsx` (dev) | Scripts TypeScript con los alias `@/` fuera de Next: `npm run datos:web-publica` y los scripts por club de `scripts/club/`, siempre con `--conditions=react-server` (`server-only`) |

`sharp` procesa en el servidor las imágenes del club (`lib/imagenesClub.ts`, `lib/iconoClub.ts`) y las fotos (`lib/recodificarImagen.ts`). Las imágenes se pintan con `<img>` nativo, no con `next/image`: cada uso lleva su `eslint-disable` con el motivo (imagen ya guardada en Storage, URL firmada, vista previa `blob:`, web pública estática sin optimizador).

## Tests

`vitest.config.mts` declara dos **proyectos** (`test.projects`), con
entornos incompatibles entre sí. Toda la suite corre con `TZ=UTC`, como los
procesos de Vercel: un formateo sin la zona del club falla aquí y no en
Producción.

- **`integracion`** (`environment: 'node'`, `tests/**/*.test.ts`):
  `tests/rpc/*` (funciones SQL, RLS y estructura de la base), `tests/api/*`
  (Route Handlers) y `tests/lib/*` (Server Actions y funciones de `lib/`,
  además de las guardas estáticas que vigilan las convenciones de
  §Patrones). Hablan con una base **real** —el Supabase local en desarrollo,
  la imagen `supabase/postgres` en CI—, nunca mockeada. Las Server Actions y
  rutas se invocan como un usuario concreto con `tests/setup/peticionComo.ts`
  y el mock de `next/headers` (`tests/setup/mockNextHeaders.ts`). Un solo
  worker (`maxWorkers: 1`): varios tests comparan agregados globales antes y
  después, y en paralelo otro fichero podría cambiarlos en medio.
- **`componentes`** (`environment: 'jsdom'`, `tests/components/**/*.test.tsx`):
  Client Components con React Testing Library. Prueban la lógica de estado y
  de interfaz (qué acción llaman y con qué, cómo reaccionan a `{ ok: false }`)
  y mockean con `vi.mock(...)` las Server Actions de su carpeta; la base ya
  la cubre `integracion`. Los componentes base de `components/ui/` pasan
  además `axe`. `tests/components/setup/setupTests.ts` añade
  `@testing-library/jest-dom`, limpia el DOM entre tests y simula `fetch`.

`npm run test` ejecuta los dos; `npm run test:db` y `npm run test:ui`, uno;
`npm run test:cambios`, solo los afectados por el cambio respecto a `main`.
Cuándo usar cada uno, la limpieza obligatoria de los datos de prueba y los
tests intermitentes: `docs/TESTING.md`.

## Integración continua (CI)

`.github/workflows/tests.yml` (issue #66) ejecuta en GitHub Actions, en cada
`pull_request` contra `main` y en cada `push` a `main` que no repita
exactamente lo ya probado en el PR (techdebt #734: job `decidir` y artefacto
`arbol-probado`; ningún disparo si el cambio solo toca documentación — ver
`docs/CI.md` §"Cuándo se ejecuta la suite en GitHub Actions"), tres jobs en
paralelo sobre **Node 24** (`actions/setup-node@v7` con la versión exacta fijada,
ver `docs/CI.md` §"Versión de Node"; con Node 20 o inferior,
`createClient()` de `@supabase/supabase-js` falla al no encontrar el
`WebSocket` nativo de Node 22+):

- **Tests de componentes y lint** (`npm run test:ui`, `npm run lint` sin avisos y
  `npm run duplicacion`).
- **Tipos y compilación** (`next build`, `tsc --noEmit` de la app y de la web
  pública y `npm run build:web-publica`).
- **Tests de integración** (`npm run test:db`) contra la imagen
  `supabase/postgres` en un contenedor, sin el resto del stack de Supabase
  (techdebt #912): esquema con `supabase/migrations/*`, la semilla y
  `node-pg-migrate`.

`node_modules` sale de una caché que crea `cache-dependencias.yml` en
`main`. Detalle de cada paso: `docs/CI.md`. El despliegue en Vercel no se lanza
desde aquí: lo hace Vercel al fusionar en `main` (`docs/WORKFLOW.md` §«Publicar una versión»).

El check en rojo/verde se ve en la pestaña Actions y en la propia PR, pero
no bloquea la fusión: `main` no tiene activada la protección de rama con
"Require status checks to pass before merging" (en un repositorio público
está disponible en el plan gratuito).

## Flujo de navegación

`proxy.ts` manda a `/login` a quien no tiene sesión (ver «Proxy»). Con
sesión, `app/page.tsx` redirige a `rutaInicial()` (`lib/auth/permisos.ts`), y
el layout de cada área vuelve a comprobar que la identidad pertenece a ella
(`cargarLayoutArea`).

| Área | Entra quien tiene | Pantallas |
|---|---|---|
| `/admin` | `accederAdmin` (admin, secretaria, director técnico, responsable de material; la secretaria aterriza en Personas) | Resumen, temporadas (equipos, ficha de equipo, competiciones), partidos y clasificación, cuadrante (e importar), ligas, pabellones, personas (fichas de deportista, entrenador, familia y árbitro; importar), operaciones, reasignaciones, estadísticas, ajustes (general, identidad, apariencia, patrocinadores, administrador), cuenta y «Más» |
| `/arbitro` | `accederArbitro` | Partidos de liga y cuenta |
| `/entrenador` | `accederEntrenador` | Hoy, sesión, partidos y partido, entrenamiento puntual, incidencia, solicitud, mensaje al equipo, cuadrante (solo lectura), cuenta y «Más» |
| `/deportista` | `accederDeportista` | Inicio, calendario y cuenta |
| `/familia` | `accederFamilia` | Inicio, calendario, solicitud y cuenta |

Sin ningún área (p. ej. tesorero), `/sin-acceso`. Fuera de las áreas:
`/login`, `/recuperar-contrasena`, `/restablecer-contrasena`,
`/aceptar-invitacion`, `/aprobar-cambio-email`, `/confirmar-email`, `/privacidad` (públicas),
`/cambiar-contrasena-inicial` y `/acuse-privacidad` (obligatorias cuando
toca) y `/design-system`. Quien tiene a la vez deportista y tutor aterriza en
`/deportista`, con la pestaña de Familia para cambiar.

## Componentes principales

Los patrones de lectura y escritura están en «Estructura del código › Patrones»; el catálogo de componentes, en `docs/COMPONENTES.md`. `PantallaSesion.tsx` concentra la pantalla del entrenador durante un entrenamiento: contadores de balones, reasignación, nota de horario, cancelación, finalización y checklist de cierre.

## APIs (Route Handlers)

Todas viven en `app/api/*/route.ts` y corren en el servidor. Identifican al
usuario con `obtenerUsuarioActual()` y comprueban el permiso con
`comprobarPermiso()` dentro de su `conTransaccion`; las de cron, con
`autorizadoComoCron()`; las públicas están en `RUTAS_PUBLICAS` de `proxy.ts` y
en `PUBLICAS` de `tests/setup/puntosDeEntradaServidor.ts`, con su motivo. Solo
usan `crearClienteSupabaseAdmin()` (service role) para Storage.

| Ruta | Método | Auth | Qué hace |
|---|---|---|---|
| `/api/entrenadores` | POST | admin o secretaria (`gestionarPersonas`; `gestionarAdministradores` para `rol` admin/secretaria/director_tecnico/responsable_material, features #581/#603/#604) | Invita a un entrenador o, con `rol: 'admin'`/`'secretaria'`/`'director_tecnico'`/`'responsable_material'` en el body, a otro administrador, a una secretaria, a un director técnico o a un responsable de material: comprueba que quien llama es admin y que el nombre/email no estén repetidos, crea la persona + el usuario + la fila de `persona_roles` con el rol pedido (sin `password_hash`, issue #247) y envía el email de invitación con `enviarInvitacion()` (identidad propia desde la 120.4, issue #180). |
| `/api/deportistas` | POST | admin o secretaria (`gestionarPersonas`, feature #581) | Invita a un deportista (issue #250): mismo patrón que `/api/entrenadores` (persona + usuario + `persona_roles(rol='deportista')` + `enviarInvitacion()`), en ruta propia porque `/api/entrenadores` da de alta explícitamente admin/entrenador. Alimenta la lista de "deportistas disponibles" de `app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts` (issue #249). Feature #579: `fechaNacimiento` obligatoria y cuenta opcional (`crearCuenta`), rechazada a un menor de 14; con `personaId` crea solo la cuenta de un deportista ya existente que ha cumplido 14. Bugfix #668: con el nombre y apellidos iguales o casi iguales (2 letras o menos) que una persona existente responde 409 con `posiblesDuplicados` (no crea nada) salvo `confirmarHomonimo`; `personaExistenteId` añade el rol `deportista` a esa persona (400 si ya lo tiene). |
| `/api/familias` | POST | `gestionarPersonas` | Alta de una familia con su tutor (contacto principal) y el vínculo con uno o varios deportistas; con `personaId`, vincula como tutor a una persona que ya existe, sin invitación. El alta del tutor es `lib/familia/altaTutor.ts` |
| `/api/familias/[id]/tutores` | POST | `gestionarPersonas` | Añade otro tutor a una familia (mismo `altaTutor`, nunca como contacto principal) |
| `/api/deportistas/asistencia` | POST | sesión (el deportista, o el tutor por su hijo con `deportistaId`) | Respuesta de asistencia desde la tarjeta o el modal del próximo entrenamiento (`registrarRespuestaAsistenciaDeportista`) |
| `/api/deportistas/mensaje-leido` | POST | sesión | Marca como leído el mensaje del entrenador que muestra la tarjeta del inicio |
| `/api/exportar-horarios` | GET | admin | Genera un CSV (formato español, `;`, BOM UTF-8) con la plantilla semanal planificada vigente; celdas con `celdaCSV`. |
| `/api/importar-horarios` | POST | admin | Parsea un CSV subido, resuelve nombres → IDs, valida conflictos de horario fila a fila, inserta `horarios_planificados` ( una `conTransaccion` por fila insertada). Pabellón/cancha no disponible (issue #260): rechaza la fila, comprobado antes que ningún solapamiento. Colisión de cancha con un horario existente o del propio CSV: rechaza la fila (`estado: 'error'`), salvo que coincida exactamente con un único horario de otro equipo, que se importa como entrenamiento compartido (feature #827, `estado: 'aviso'`, `parejaCompartible` + `actualizarComparticionHorario`). El propio equipo ya entrenando a la vez en otra cancha (issue #164): no rechaza, importa la fila igual marcada `estado: 'aviso'`. |
| `/api/importar-deportistas` | POST | `gestionarPersonas` **y** `gestionarDeportivo` (en la práctica, admin — feature #637) | Alta masiva de deportistas desde CSV (`lib/csv.ts` + `lib/deportista/importarDeportistas.ts`): una `conTransaccion` por fila con `insertarDeportista()` y, si trae equipo, `darDeAltaEnEquipo()` — persona, cuenta y alta en equipo enteras o nada. Mismas reglas que `/api/deportistas` (lógica compartida en `lib/deportista/altaDeportista.ts`); equipo inexistente o de temporada cerrada, posición no válida/repetida, dorsal sin equipo, o nombre y apellidos iguales o casi iguales que una persona existente o que una fila anterior (bugfix #668) → `estado: 'error'`. La invitación por email va tras confirmar la fila; si falla, la fila queda en `estado: 'aviso'`. |
| `/api/cerrar-sesiones-vencidas` | POST | secreto compartido (`CRON_SECRET`) | Cierra sesiones vencidas hace más de 60 minutos (issue #32, `lib/cerrarSesionesVencidas.ts`) y abre la incidencia de balones que faltaban al iniciar si el entrenador llegó a contar (bugfix #887). Sin sesión de usuario — es infraestructura de mantenimiento, pensada para un cron externo. |
| `/api/actualizar-partidos-jugados` | POST | secreto compartido (`CRON_SECRET`) | Actualización automática del resultado de los partidos jugados (feature #601, `lib/competiciones/actualizarPartidosJugados.ts`): intentos a los 120, 150 y 180 minutos de empezar y alerta en Operaciones si después sigue sin resultado. Antes recoge los partidos del marcador en directo (feature #1110). Lo lanza cron-job.org cada 10 minutos los fines de semana. Devuelve competiciones sincronizadas, errores y alertas creadas. |
| `/api/purgar-datos-vencidos` | POST | secreto compartido (`CRON_SECRET`) | Purga de los plazos de conservación de `compliance/09` (feature #585, `lib/compliance/purgarDatosVencidos.ts`: `purgar_datos_vencidos()` + fotos de incidencias y de cierre en Storage). Devuelve cuántas filas ha tocado cada regla. |
| `/api/actualizar-competiciones` | POST | secreto compartido (`CRON_SECRET`) | Sincroniza las competiciones activas (`sincronizarCompeticionesActivas`): sin parámetros, todas salvo las de Clupik; con `?grupo=clupik`, solo esas (feature #1062; leen las páginas subidas a Storage, feature #1063); otro `grupo`, `400` |
| `/api/club/importar-configuracion` | POST | `gestionarClub` | Importar configuración portable (issue #725, Ajustes › Identidad). Cuerpo JSON `{ modo: 'previsualizar' \| 'aplicar', configuracion }` (≤ 4 MB). Ruta y no Server Action porque el fichero lleva las dos imágenes en base64 y puede pasar del límite de 1 MB de las Server Actions. Ver §"Exportación de configuración portable". |
| `/api/club/icono?tam=32` (o `180`, `192`, `512`) | GET | pública (`RUTAS_PUBLICAS` de proxy.ts) | Favicon (32), icono de Apple (180) e iconos del manifiesto (192 y 512) del club (features #672 y #1015): el escudo de `clubes.escudo_url` (de `public/` o del bucket `club`, nunca una URL arbitraria) en cuadrado con `sharp`; 404 sin escudo, 400 con otro tamaño. `app/layout.tsx` y `app/manifest.ts` lo enlazan con `?v=` según el escudo, para no quedarse con uno viejo en caché. Sustituye a `app/favicon.ico`/`app/icon.png`. Techdebt #1039: al ser pública, el icono generado se guarda en memoria del servidor (`iconoClubGuardado`, por URL del escudo y lado: ni descarga de Storage ni `sharp` en cada petición) y, si `v` es la versión actual del escudo, lleva `s-maxage=86400` para la CDN de Vercel. |
| `/manifest.webmanifest` | GET | pública (`RUTAS_PUBLICAS`) | Manifiesto de la aplicación instalable (feature #1015, `app/manifest.ts`): nombre del club, `short_name` = «Nombre de la aplicación» de Identidad (o el nombre corto si está vacío; `obtenerNombreAppClub()`), `display: standalone`, `theme_color`/`background_color` de su paleta e iconos de 192 y 512 px. `dynamic = 'force-dynamic'` (lee el club de la base; `next build` no tiene base y, cacheado, serviría el del primer pedido). Lee la fila de `clubes` una vez (`obtenerClubYPaleta()`). Sin escudo, sin iconos y el navegador no ofrece instalar. Sin service worker: no hay modo sin conexión. |
| `/api/privacidad` | GET | pública | Política de privacidad vigente para `ModalPrivacidad` (ruta y no Server Action: la modal también la usa la web pública estática) |
| `/api/auth/google` y `/callback` | GET | pública | Inicio de sesión con Google (ver «Autenticación») |
| `/api/ligas/[liga]/[edicion]/jornadas` | GET | pública (`RUTAS_PUBLICAS`) | API pública de liga (feature #834, cierra la analysis #826): jornadas de una edición con fecha, pabellón (nombre y dirección) y partidos (hora, cancha, local, visitante, estado, también los `no_jugado`), más las reglas de la edición. `[liga]` es `proveedores_competicion.id` y `[edicion]` el `temporadas.id`, igual que `/admin/ligas/[ligaId]/[temporadaId]`. Ver §«API pública de liga». |
| `/api/ligas/[liga]/[edicion]/resultados` | GET | pública | Resultados por jornada (#834): solo los partidos `finalizado`, con el marcador en sets y los puntos de cada set. Las jornadas sin resultados salen con la lista vacía. |
| `/api/ligas/[liga]/[edicion]/clasificacion` | GET | pública | Clasificación de la edición (#834), la misma de la #832 (3/2/1/0 y desempates, sorteo incluido): posición (los empatados la comparten y el siguiente salta tantas como empatados: 1, 1, 3), puntos, jugados, G/P, G3/G2/P1/P0, sets y puntos a favor y en contra. |
| `/api/escudos/[proveedor]/[clubIdExterno]` | GET | cualquier usuario con sesión | Proxy del escudo de un club de un proveedor de competición sincronizado (issue #460; ruta generalizada a más de un proveedor en la #505, antes `/api/escudos/[clubIdExterno]` solo FMVB): `proveedor` es `proveedores_competicion.code` (`fmvb`/`rfevb`, `liga-<hex>`; Clupik no tiene escudos), `clubIdExterno` el id de club en ese proveedor (`partidos.club_id_externo`/`rival_club_id_externo`, `clasificaciones.club_id_externo`) — devuelve la imagen vía `construirAdaptador.obtenerEscudoDelProveedor()`, que resuelve a `FMVBAdapter.obtenerEscudoFMVB()`/`RFEVBAdapter.obtenerEscudoRFEVB()` según el proveedor, evitando hotlinkear la federación directamente desde el navegador. Usado por `DetalleProximoPartidoModal`/`DetallePartidoJugadoModal`/`ClasificacionCard` (Dashboard del Jugador). Techdebt #738: ya no descarga de la federación en cada petición — responde `302` a la URL pública del escudo guardado en el bucket `escudos` (`urlEscudoGuardado`, que lo descarga y guarda solo la primera vez), con `Cache-Control: private, max-age=2592000, immutable`; `404` si la federación no lo tiene (o no responde), y el componente pinta `Shield`. Techdebt #1039: la carga perezosa solo admite un club que aparezca en una competición de ese proveedor (`clasificaciones`, `partidos` o `partidos_competicion`); un id inventado da `404` sin pedirlo a la federación ni dejar fila en `escudos_clubes`. |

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
trabajo de cron-job.org de cada club (cada 15 min) es hoy su disparador,
pero es deliberadamente desechable: cambiar de herramienta de cron en el
futuro solo implica sustituir ese trabajo, sin tocar `route.ts` ni
`lib/cerrarSesionesVencidas.ts`. Se descartó `pg_cron` (evita una
dependencia de infraestructura específica de Supabase, la misma que la
épica #120 retiró de Auth) y Vercel Cron (ver `docs/DECISIONES.md`).

**Server Actions** (`'use server'`): ningún componente del navegador habla
con la base ni con el SDK de Supabase. Cada pantalla llama a las acciones de
su propia carpeta (o de `lib/actions/`), que resuelven el usuario de la
sesión en el servidor (nunca lo reciben del cliente) y se escriben con
`accionConPermiso` y sus variantes (§Patrones, «Server Actions: autorización
y errores»). Los avisos por email se lanzan desde la propia acción, sin
retrasar la respuesta, con `enSegundoPlano(etiqueta, () => notificarX(...))`
(`lib/segundoPlano.ts`): en serverless la función se congela al responder y
una promesa suelta perdería el email sin error, así que `enSegundoPlano` usa
`after()` de `next/server`, registra el fallo sin datos personales y, fuera
de una petición (scripts, tests sin mock), ejecuta la tarea al momento. Los
crons y Route Handlers que deben esperar el envío usan `await`
(`lib/generarSesiones.ts`). `tests/lib/sinPromesasSueltas.test.ts` falla si
en `app/` o `lib/` un `notificar*`/`avisar*`/`enviar*` queda sin `await` ni
`enSegundoPlano`. Los tests que mockean `next/server` deben incluir `after`.

| Módulo | Fichero | Funciones | Usada por |
|---|---|---|---|
| Auth | `lib/actions/auth.ts` | `cerrarSesion`, `iniciarSesion`, `solicitarRecuperacion`, `restablecerContrasena`, `aceptarInvitacion`, `aprobarCambioEmailDesdeEnlace`, `confirmarEmailDesdeEnlace`, `cambiarContrasenaInicial`, `registrarAcusePrivacidad` (ver «Autenticación») | las pantallas de `login`, `recuperar-contrasena`, `restablecer-contrasena`, `aceptar-invitacion`, `aprobar-cambio-email`, `confirmar-email`, `cambiar-contrasena-inicial` y `acuse-privacidad`; `MenuUsuario`, `FilaCerrarSesionMas` |
| Cuenta propia (feature #723) | `lib/actions/cuentaPropia.ts` | `guardarDatosCuentaPropia`, `enviarEnlaceCambioContrasena` — cualquier rol, siempre la cuenta de la sesión | `useCuentaPropia` ("Mi cuenta" de las cuatro áreas y Ajustes › Administrador) |
| Pabellones | `app/admin/pabellones/actions.ts` (pabellón) y `canchasActions.ts` (canchas) | `crearPabellon`, `actualizarPabellon`, `borrarPabellon`, `crearCancha`, `actualizarCancha`, `borrarCancha`, `cerrarPabellon`, `reabrirPabellon`, `cerrarCancha`, `reabrirCancha` (issue #258 — cerrar calcula afectados con `equipos_sesiones_afectados_por_cierre()` e inserta la incidencia en la misma transacción), `obtenerPabellonesExternos` (issue #509 — catálogo de pabellones del club en un proveedor de competiciones activo, vía `obtenerPabellonesDelProveedor`) | `FormularioPabellon`, `FilaPabellon`, `FilaCancha`, `FormularioCancha`, `FormularioCierre`, `SelectorDireccionFederacion` |
| Partidos (admin) | `app/admin/temporadas/partidosActions.ts` | `crearPartido`, `actualizarPartido`, `cambiarEstadoPartido`, `comprobarConflictoHorarioPartido` (issue #346/#348; feature #755: las usa `/admin/partidos`, que las pasa por props a `NuevoPartido`/`PartidosExplorer`) | sección Partidos de `/admin/temporadas/[id]` (retirada en la #755) |
| Equipos | `app/admin/temporadas/[id]/equipos/actions.ts` | `crearEquipo`, `actualizarEquipo`, `borrarEquipo` | `EquiposExplorer`, `FormularioEquipo` |
| Ficha de equipo | `app/admin/temporadas/[id]/equipos/[equipoId]/` — `actions.ts` (entrenadores y puntuales), `horariosActions.ts` (horarios) y `deportistasActions.ts` (deportistas del equipo) | `actualizarEntrenadoresEquipo`, `borrarEntrenamientoPuntual`, `comprobarSolapamientoHorarios`, `crearHorarioEquipo`, `guardarHorarioEquipo`, `borrarHorarioEquipo` | `EditarEntrenadoresEquipo`, `FilaEntrenamientoPuntual`, `FilaHorarioEquipo`, `FormularioHorarioEquipo` |
| Horarios (compartido) | `lib/actions/horarios.ts` | `comprobarReasignacionSesionPlanificadaHoy`, `sincronizarEntrenadorSesionPlanificadaHoy` | `useDecisionCambioEntrenador()` (`lib/sincronizarEntrenadorHorario.ts`, issues #71/#79), usado desde `FilaHorarioEquipo` |
| Equipo desde la ficha del deportista (feature #638) | `app/admin/personas/deportistas/[id]/actions.ts` | `asignarEquipoDeportista`, `cambiarEquipoDeportista` (baja del alta anterior + alta nueva en una transacción) — `gestionarPersonas` y `gestionarDeportivo`, solo equipos de la temporada activa; ambas vía `darDeAltaEnEquipo()` (`lib/db/equipoDeportistas.ts`), que impone un solo equipo por temporada en todas las vías de alta. Quitar y editar dorsal/posiciones reutilizan `darDeBajaDeportista`/`guardarDorsalYPosicionesDeportista` de la ficha de equipo | `FichaDeportista`, `ModalEquipoDeportista` (con `CamposDorsalPosiciones`, extraído de `ModalDorsalPosiciones`) |
| Personas | `app/admin/personas/actions.ts` y `cuentaPersonaActions.ts` | `actualizarDatosPersona`, `obtenerDniPersona`, `alternarActivoPersona`, `alternarActivoFamilia` (con `comprobarPermisoSobrePersonas`); `enviarEnlaceRestablecerContrasenaPersona(personaId)` y `generarContrasenaTemporalPersona` (`cuentaPersonaActions.ts`). Una sola acción para todos los roles: `usuarios.id` ya identifica a la persona | `PersonasExplorer` y fichas; `BotonRestablecerContrasena` (llave de lista y fichas) y `ModalContrasenaTemporal` (confirmar y mostrar una vez; también desde `ModalOperacion`), con `ContrasenaTemporalGenerada` (la contraseña y «Copiar», también en las altas sin email). Las altas (`FormularioEntrenador`/`FormularioDeportista`/`FormularioFamilia`) van por `fetch()` a `/api/entrenadores`, `/api/deportistas` y `/api/familias` |
| Operaciones (admin) | `app/admin/operaciones/actions.ts` | `reasignarOperacion`, `obtenerHistorialOperacion`, `actualizarEstadoIncidencia`, `crearTarea`, `actualizarEstadoOperacion`, `resolverOperacionesEnMasa`, `obtenerUrlFotoIncidencia` (URL firmada de 5 minutos, `lib/fotoIncidencia.ts`) y `generarContrasenaTemporalDesdeSolicitud` (solicitud de restablecimiento de una cuenta sin email → `generarContrasenaTemporalPersona`, con su `gestionarPersonas`): `accederOperaciones` y que la operación sea visible para quien la toca (`lib/operaciones/visibilidad.ts`). `eliminarOperacionesEnMasa` (borra también las fotos del bucket `incidencias`) y `guardarConfiguracionAlertas`, `gestionarClub` | `ModalOperacion`, `ModalNuevaTarea`, `OperacionesExplorer` (barra de acciones masivas), `ModalConfigurarAlertas` |
| Incidencias (entrenador) | `app/entrenador/incidencia/nueva/actions.ts` | `cargarContextoIncidencia`, `crearIncidencia`: quién puede reportar lo decide `puede_reportar_incidencia()`. `crearIncidencia` comprueba el permiso antes de subir la foto, la recodifica con `procesarFotoIncidencia` (§Patrones, «Imágenes y fotos que sube una persona»), da de alta la incidencia con `altaIncidencia` y borra la foto si el alta falla | `FormularioIncidencia` |
| Alta de incidencia (techdebt #996) | `lib/operaciones/altaIncidencia.ts` | `altaIncidencia(client, datos)` — llama a `crear_incidencia()`, que da de alta la operación y el detalle de `incidencias` con el mismo id, con el RLS de quien la reporta (docs/DATABASE.md §«Operaciones e incidencias») | `crearIncidencia` (`app/entrenador/incidencia/nueva/actions.ts`), `cerrarPabellon` y `cerrarCancha` (`app/admin/pabellones/`) |
| Solicitud (entrenador/tutor) | `lib/operaciones/crearSolicitud.ts` | `crearSolicitud`: entrenador o tutor; un único fichero para los dos roles. Con `partidoId` (solicitud de aplazamiento) comprueba que quien pide lleva el partido y su `estado`, y pasa `partidos.estado` a `solicitud_aplazamiento` en la misma transacción | `FormularioSolicitud` (`app/entrenador/solicitud/nueva/`, también desde `app/familia/solicitud/nueva/`, sin `partidoId`); `AccionesPartidoEntrenador` (`PantallaPartido` y el detalle de un visitante en Hoy) |
| Solicitud de restablecimiento (feature #646) | `lib/auth/recuperacion.ts` | `registrarSolicitudRestablecimiento` — `tipo = 'solicitud'` sin `creador_id`, con `persona_id`, Administración, descripción con el prefijo `MARCADOR_SOLICITUD_RESTABLECIMIENTO` (`lib/operaciones/solicitudRestablecimiento.ts`, que da también la condición SQL para identificarla); una abierta por persona como máximo | `solicitarRecuperacion()` |
| Página huérfana (issue #310) | `lib/operaciones/registrarPaginaHuerfana.ts` | `registrarPaginaHuerfana` — tercera fuente de `tipo = 'alerta'` en `operaciones`, junto a `detectarAlertasEntrenamientoInsuficiente()`; a diferencia de esa, se dispara al vuelo en vez de por barrido bajo demanda; solo con sesión, una alerta abierta por ruta, tope de 5 abiertas y ruta acotada a 300 caracteres (bugfix #888). Desde la #570 no inserta nada si la alerta `pagina_no_encontrada` está desactivada | `PaginaNoEncontrada` (`app/PaginaNoEncontrada.tsx`) |
| Intentos de acceso repetidos (techdebt #654) | `lib/auth/limiteIntentos.ts` | `registrarFalloLogin` — quinta fuente de `tipo = 'alerta'`: al tercer bloqueo en 24 horas de una cuenta existente, una alerta con su `persona_id` (como mucho una al día: el tercer bloqueo dura 24 horas). No inserta nada si la alerta `intentos_acceso_repetidos` está desactivada | `iniciarSesion` (`lib/actions/auth.ts`) |
| Configuración de alertas (issue #570) | `lib/operaciones/configuracionAlertas.ts` | `CATALOGO_ALERTAS` (código/nombre/descripción de cada alerta automática), `obtenerConfiguracionAlertas`, `alertaActiva` (sin fila → activa) sobre `configuracion_alertas` | `detectarAlertasEntrenamientoInsuficiente`, `registrarPaginaHuerfana`, `detectarAlertasInvitacionNoAceptada`, `registrarFalloLogin`, `app/admin/operaciones/page.tsx`, `ModalConfigurarAlertas` |
| Visibilidad de operaciones (features #603/#604) | `lib/operaciones/visibilidad.ts` | `filtroOperacionesVisibles(client)` (condición SQL sobre `operaciones o`: `true` con `gestionarClub`; con `accederOperaciones`, la unión de los ámbitos (`AMBITOS`) de los roles del usuario — director técnico: área "Dirección Técnica"; responsable de material: área "Material" o incidencia de subtipo `material` —, más responsable o creador con ese rol; `null` sin acceso) y `comprobarOperacionesVisibles(client, ids)` | `app/admin/operaciones/page.tsx` y `actions.ts`, `lib/resumen/obtenerOperacionesPendientes.ts` |
| Invitación no aceptada (feature #585) | `lib/operaciones/detectarAlertasInvitacionNoAceptada.ts` | `detectarAlertasInvitacionNoAceptada` — cuarta fuente de `tipo = 'alerta'`: un único `INSERT ... SELECT` por cada cuenta activa de hace 30 días o más sin ningún login, de una persona de alta; idempotente por `persona_id` | `app/admin/operaciones/page.tsx` |
| Baja, supresión y exportación (feature #585) | `app/admin/personas/actions.ts`, `lib/compliance/exportarDatosPersona.ts` | `darDeBajaPersona`/`reactivarPersona`/`exportarDatosPersona` (`gestionarPersonas` sobre esa persona) y `suprimirPersona` (`suprimirPersonas`, llama a `suprimir_persona()`); `obtenerDatosExportablesPersona` arma el JSON | `BloqueProteccionDatos` (`app/admin/personas/`), en las fichas de deportista, entrenador y familia (uno por tutor) |
| Purga (feature #585) | `lib/compliance/purgarDatosVencidos.ts` | `purgarDatosVencidos` — `purgar_datos_vencidos()` como sistema (todas las reglas de la base, también el resumen de operaciones) y, después, las fotos de incidencias resueltas hace más de un año y las de la checklist de cierre subidas hace más de un mes, estén o no en un cierre (primero Storage, luego `foto_ruta = null`) | `app/api/purgar-datos-vencidos/route.ts` |
| Uso del almacenamiento (techdebt #914) | `lib/compliance/usoAlmacenamiento.ts` | `obtenerUsoAlmacenamiento(client)` (`uso_almacenamiento()`, en la transacción de la página), límites del plan gratuito, `formatearTamano`, `porcentajeDelLimite` | `app/admin/ajustes/administrador/datos.ts` |
| Cuadrante | `app/entrenador/cuadrante/actions.ts` | `cancelarCuadrante`, `deshacerCancelacionCuadrante` | `BotonCancelarCuadrante`, `BotonDeshacerCuadrante`, `BotonDeshacerCancelacion` (reutiliza `deshacerCancelacionCuadrante`, `modo: 'sesion'`); `BotonBorrarPuntual` reutiliza `borrarEntrenamientoPuntual` del módulo equipos, sin duplicarla |
| Sesión | `app/entrenador/sesion/[id]/actions.ts` | `actualizarBalonesRecibidos`, `actualizarBalonesPerdidos`, `reasignarSesion`, `guardarNotaHorario`, `cancelarEntrenamientoSesion`, `deshacerCancelacionSesion`, `finalizarSesion` (quién puede editar: `puedeEditarSesion`, `lib/entrenador/puedeEditarSesion.ts`, compartida con la checklist de cierre) | `PantallaSesion` |
| Partido (entrenador) | `app/entrenador/partido/[id]/actions.ts` | `actualizarBalonesEntregados`, `actualizarDevolucionBalones` (solo si `es_local = true`) y `reasignarPartido`: quién lleva el partido, `puedeLlevarPartido` (`lib/actions/autorizaciones.ts`) | `PantallaPartido` (`app/entrenador/partido/[id]`) |
| Puntual | `app/entrenador/puntual/actions.ts` | `cargarDatosEntrenamientoPuntual`, `comprobarConflictoHorarioPuntual`, `crearEntrenamientoPuntual` | `PantallaEntrenamientoPuntual` (`app/entrenador/puntual/`) |
| Utilidad | `lib/origenPeticion.ts` | `origenActual()` | origen de los enlaces absolutos: recuperación (`lib/auth/recuperacion.ts`), invitación y privacidad (`lib/auth/invitacion.ts`), cambio de email (`lib/auth/cambioEmail.ts`) y `redirect_uri` de Google (`app/api/auth/google/*`). Sale de `APP_URL`; sin ella, en Producción falla y fuera de ella usa `Host` (ver «Cabeceras de seguridad») |

## Proxy

`proxy.ts` (convención «proxy» de Next.js 16, siempre en runtime Node.js)
corre en todas las rutas salvo los estáticos (`matcher`: `_next/static`,
`_next/image`, `favicon.ico` y los ficheros `.png`, `.jpg`, `.jpeg`, `.svg`,
`.ico`, `.webp`, `.gif`), **también en las de `app/api`**. Hashea la cookie
de sesión con `hashToken()` (`lib/auth/tokenHash.ts`) y, en una sola
transacción (`resolverSesionYPerfil()`), lee la sesión con
`usuarios.activo` y `usuarios.debe_cambiar_contrasena` y renueva su
caducidad (`resolverSesion()` de `lib/auth/sesion.ts`, ver §Autenticación)
y, si va a poder navegar, el acuse de privacidad pendiente
(`consultarAcusePendiente()`, ya en nombre del usuario). Lo que el `matcher`
deja fuera no queda sin control: el estado de la cuenta lo comprueba también
`obtenerUsuarioActual()`.

**Rutas públicas** (`RUTAS_PUBLICAS`, por prefijo): `/login`,
`/recuperar-contrasena`, `/restablecer-contrasena`, `/aceptar-invitacion`,
`/aprobar-cambio-email`, `/confirmar-email`, `/api/auth/google`, `/privacidad`, `/api/privacidad`,
los cuatro endpoints de cron (se protegen ellos mismos con `CRON_SECRET`),
`/api/club/icono`, `/manifest.webmanifest` (aplicación instalable),
`/api/ligas/` (API pública de liga), `/robots.txt` y
`/.well-known/security.txt`.

Reglas, en este orden:

1. **Cuenta desactivada** en una ruta protegida: borra la cookie y redirige
   a `/login`, igual que a quien no tiene sesión y sin indicar el motivo. Las
   rutas públicas no entran aquí: el login, la recuperación, el
   restablecimiento y la invitación comprueban `activo` ellas mismas, con su
   mensaje genérico.
2. **Contraseña temporal** (`debe_cambiar_contrasena`): cualquier ruta
   protegida redirige a `/cambiar-contrasena-inicial`.
3. **Acuse de privacidad pendiente**: cualquier ruta protegida redirige a
   `/acuse-privacidad` (primer acceso, versión nueva del texto o un hijo
   menor de 14 recién vinculado a un tutor).
4. **Sin sesión** en una ruta protegida: a `/login`, salvo que la ruta no
   exista (`rutaExiste()`, `lib/rutaExiste.ts`, recorre `app/` con `fs`): se
   deja pasar para que Next.js sirva `app/not-found.tsx` en vez de un login
   engañoso. Ante una convención de rutas que no modela, da la ruta por
   existente.
5. **Con sesión en `/login`**: a `/`.

El resto de respuestas sale por `continuarConCsp()` (ver «Cabeceras de
seguridad»). El proxy no comprueba roles: lo hace el layout de cada área
(`cargarLayoutArea`) y cada página con `exigirPermiso` (ver «Autenticación»).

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
  `/aceptar-invitacion`, `/aprobar-cambio-email`, `/confirmar-email`) llevan `Referrer-Policy:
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

**CSP efectiva:** con `CSP_SOLO_INFORME = false` la CSP va como
`Content-Security-Policy` y con `upgrade-insecure-requests` (excepto en
desarrollo). Se validó recorriendo Producción de los dos clubes con la
consola abierta, sin avisos (#571). Poniéndola a `true` pasa a
`Content-Security-Policy-Report-Only`: el navegador avisa en la consola sin
bloquear y sin `upgrade-insecure-requests`, que en ese modo se ignora; sirve
para depurar un bloqueo inesperado. `X-Frame-Options: DENY` repite
`frame-ancestors 'none'` para los navegadores que no aplican la CSP.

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

**Contacto de seguridad (techdebt #1043):** `/.well-known/security.txt`
(RFC 9116) lo sirve `app/.well-known/security.txt/route.ts`, público y sin
base de datos, con el contenido de `lib/securityTxt.ts` (`Contact`,
`Expires` a 180 días calculado en cada petición, `Preferred-Languages`). La
web pública lleva el mismo fichero en su raíz: lo reescribe
`npm run datos:web-publica` en cada regeneración.

## Autenticación

Identidad propia sobre Postgres: la app no usa Supabase Auth (`auth.users`
existe porque es de la plataforma, pero nada cuelga de ella). Las tablas de
credenciales (`credenciales_usuario`, `sesiones_autenticacion`, `tokens_credencial`,
`intentos_acceso`, `historial_intentos_acceso_bloqueado`) solo se tocan por el
camino de sistema (`conTransaccionSistema`); ver `docs/DATABASE.md` §«Row
Level Security».

### Piezas

| Módulo | Qué hace |
|---|---|
| `lib/auth/contrasena.ts` | `hashContrasena`/`verificarContrasena`: `scrypt` asíncrono (no bloquea el hilo) y `timingSafeEqual`. Formato `scrypt$N$r$p$salt$hash` en hex, con N = 2^17, r = 8, p = 1 (OWASP; unos 128 MB y medio segundo por hash). Verifica con los parámetros guardados en el hash, también el formato antiguo `salt:hash` (N = 2^14); `necesitaRehash()` dice si un hash es más débil que los actuales, y el login lo sustituye. |
| `lib/auth/validarContrasena.ts` | `validarContrasenaNueva()`: entre 8 y 128 caracteres. Sin dependencias de servidor: la usan el formulario y la acción. |
| `lib/auth/contrasenaFiltrada.ts` | `comprobarContrasenaElegida()`: la política de `validarContrasenaNueva` más la consulta de contraseñas filtradas en Have I Been Pwned (ver «Contraseñas filtradas»). Solo en el servidor. |
| `lib/auth/tokenHash.ts` | `hashToken()` (sha256): ningún token se guarda en claro. |
| `lib/auth/sesion.ts` | `crearSesion`/`destruirSesion`, `revocarAccesosUsuario`, `cerrarOtrasSesiones`, `resolverSesion` (la sesión de un token con el estado de su cuenta; también la usa `proxy.ts`), `obtenerSesionActual()` (con `cache()`) y `obtenerUsuarioActual()`. `crearSesion` solo la llama `verificacionPendiente.ts`. |
| `lib/auth/verificacionPendiente.ts` | `abrirSesionTrasCredenciales()`: lo único que abre sesiones (login, Google, enlaces de recuperación e invitación). Sin verificación en dos pasos, abre la sesión y apunta `ultimo_login_en`; con ella, deja el login a medias (ver «Verificación en dos pasos»). |
| `lib/auth/segundoFactor.ts` | Verificación en dos pasos sobre `credenciales_usuario`: estado, alta, comprobación de códigos (`comprobarCodigoConLimite`, con el límite del login), códigos de recuperación y baja. |
| `lib/auth/totp.ts`, `cifradoTotp.ts`, `codigoQr.ts` | TOTP (RFC 6238) con `node:crypto`; cifrado AES-256-GCM del secreto con `TOTP_CLAVE_CIFRADO` (`server-only`); el QR del alta como trazado SVG (`qrcode-generator`). |
| `lib/auth/tokens.ts` | Tokens de un solo uso en `tokens_credencial`: `recuperacion` (1 hora), `invitacion` (7 días), `aprobacion_cambio_email` y `cambio_email` (24 horas cada uno, guardan el email nuevo) y `segundo_factor` (10 minutos, el login a medias). Crear uno anula los pendientes del mismo tipo de la cuenta: solo vale el último (una aprobación nueva anula también la confirmación pendiente). `consumirToken` marca `usado_en` en el propio `UPDATE … RETURNING`: dos consumos simultáneos no pasan los dos; `tokenVigente`/`usuarioDeTokenVigente` lo comprueban sin consumirlo. |
| `lib/auth/limiteIntentos.ts` | Límite de intentos sobre `intentos_acceso` (ver abajo). |
| `lib/auth/accesoBloqueado.ts` | Cuentas desactivadas: `comprobarBloqueoTrasLogin`, `perfilEstaBloqueado`, `buscarCuentaParaRecuperacion` y la auditoría en `historial_intentos_acceso_bloqueado`. |
| `lib/auth/recuperacion.ts`, `invitacion.ts`, `cambioEmail.ts` | Emails con enlace (`origenActual()`, que sale de `APP_URL`) y su token. |
| `lib/auth/restablecerAcceso.ts` | `fijarContrasenaTemporal()`: contraseña aleatoria que el club entrega a mano. |
| `lib/auth/google.ts` | URL de autorización e intercambio del código por el perfil de Google. |
| `lib/auth/roles.ts`, `permisos.ts` | Identidad, roles y matriz de permisos (ver «Roles y permisos»). |
| `lib/auth/secretoCron.ts` | `autorizadoComoCron()`: `Authorization: Bearer CRON_SECRET` con comparación de tiempo constante. |

### Sesión

Token aleatorio de 256 bits en una cookie `httpOnly` y `SameSite=Lax`, y su
hash en `sesiones_autenticacion`. En Producción la cookie es
`__Host-sesion`: el prefijo obliga al navegador a exigir `Secure`, `Path=/`
y ningún `Domain` (también al borrarla: `opcionesCookieSesion()`); en local,
sin HTTPS, es `sesion_token`.

- **Caducidad**: 14 días sin usarla y 90 como mucho desde que se abrió.
  `proxy.ts` renueva `expira_en` en cada petición (`resolverSesion` con
  `renovar`) hasta 14 días desde ahora, sin pasar de los 90, y solo si
  avanza más de un día: como mucho una escritura al día por sesión.
  «Recordarme» deja la cookie con `maxAge` de 90 días; desmarcado, sin
  `maxAge` (se borra al cerrar el navegador). La inactividad la vigila el
  servidor. La purga diaria borra las filas caducadas.
- **Estado de la cuenta**: `obtenerUsuarioActual()` solo devuelve el usuario
  si la cuenta está activa y no tiene pendiente cambiar la contraseña
  temporal. Así lo cumplen todas las Server Actions (`accion.ts`) y rutas de
  `app/api`, también las que el `matcher` de `proxy.ts` no cubre (las que
  acaban en `.png`, `.svg`…). `obtenerSesionActual()` da la sesión sin
  filtrar, con `activo` y `debeCambiarContrasena`: solo la usa
  `cambiarContrasenaInicial`. El acuse de privacidad pendiente lo bloquea
  solo el proxy, al navegar: es un aviso, no un control de acceso. También
  solo el proxy lleva a `/configurar-verificacion` a un rol de gestión sin la
  verificación en dos pasos (ver abajo).
- **Cerrar sesión** borra la fila y la cookie. **Fijar una contraseña** por
  cualquier vía cierra lo que daba acceso a la cuenta
  (`revocarAccesosUsuario`): sus sesiones abiertas y sus enlaces pendientes
  (recuperación, invitación y cambio de email). El enlace de recuperación o
  de invitación cierra todas las sesiones y abre una nueva; el cambio de la
  contraseña inicial conserva solo la actual; la contraseña temporal del club
  las cierra todas. El rehash del login no cierra nada. **Cerrar las demás
  sesiones** (Mi cuenta, `cerrarOtrasSesionesCuentaPropia`) borra las de la
  cuenta salvo la de la petición (`cerrarOtrasSesiones`), sin tocar los
  enlaces pendientes, y devuelve cuántas estaban vigentes.

### Flujos (`lib/actions/auth.ts` y `app/api/auth/google/`)

Las acciones de autenticación no pasan por `accionConPermiso`: el login y la
recuperación no tienen sesión, y el cambio de contraseña inicial y el acuse
se piden antes de cualquier permiso de rol.

- **Login** (`iniciarSesion`): un solo campo acepta email o nombre de
  usuario. Con la cuenta o la IP bloqueadas, responde como a unas
  credenciales incorrectas sin mirar la contraseña. Sin cuenta o sin
  contraseña (sin `password_hash` en `credenciales_usuario`: invitación sin
  aceptar o cuenta solo de Google) verifica igualmente contra un hash ficticio, para tardar lo mismo.
  Una cuenta desactivada recibe el mismo mensaje y queda auditada. Con la
  contraseña correcta, si el hash es más débil que los parámetros actuales
  (`necesitaRehash`), lo sustituye por uno nuevo de la misma contraseña, y
  sigue con `abrirSesionTrasCredenciales`: sin verificación en dos pasos
  olvida los fallos y abre la sesión; con ella, devuelve `segundoFactor` y el
  formulario lleva a `/verificar-codigo`.
- **Recuperación** (`solicitarRecuperacion`): mismo campo que el login y
  siempre el mismo mensaje de éxito. Pasado el límite, o con la cuenta
  desactivada, no envía nada. El enlace va al email de login; si no hay, al
  de contacto (`personas.email`); si tampoco, a los tutores activos de sus
  familias. Sin ninguno, queda como solicitud de restablecimiento en
  Operaciones, para que el club genere una contraseña temporal.
- **Restablecer e invitación** (`restablecerContrasena`, `aceptarInvitacion`,
  páginas `/restablecer-contrasena` y `/aceptar-invitacion`, que leen el
  token de `searchParams`): validan la longitud de la contraseña y, con el
  enlace vigente (`tokenVigente`, sin consumirlo), que no esté filtrada.
  Solo entonces consumen el token: ningún error de la contraseña gasta el
  enlace, y sin uno vigente nadie puede lanzar en bucle la consulta a Have I
  Been Pwned. Después comprueban que la cuenta no esté desactivada, fijan la
  contraseña, revocan sesiones y enlaces y siguen con
  `abrirSesionTrasCredenciales`: sin verificación en dos pasos quitan los
  bloqueos del login y abren sesión; con ella, el email no basta y pasan por
  `/verificar-codigo`, sin quitar los bloqueos. Las invitaciones las envían
  `POST /api/entrenadores`, `/api/deportistas`, `/api/familias`,
  `/api/familias/[id]/tutores` y la importación de deportistas, al dar de
  alta la cuenta sin contraseña.
- **Contraseña temporal**: el club la genera desde la ficha de la persona, desde
  la solicitud de restablecimiento en Operaciones o al dar de alta una cuenta
  solo con usuario, y la ve una vez;
  `debe_cambiar_contrasena` obliga a pasar por `/cambiar-contrasena-inicial`
  (`cambiarContrasenaInicial`, que no admite repetir la temporal ni una
  contraseña filtrada). Solo funciona con esa marca: sin ella, cambiar la
  contraseña pide el enlace del email, no basta con una sesión abierta.
- **Cambio de email** (`lib/auth/cambioEmail.ts`, feature #1084): una sesión
  abierta no basta para cambiar el correo de acceso, ni el propio (Mi cuenta,
  Ajustes › Administración) ni el de otra persona (Admin › Personas, que ya no
  escribe `usuarios.email` salvo para vaciarlo). `solicitarCambioEmail` envía
  un enlace `aprobacion_cambio_email` al correo de quien lo pide (la cuenta de
  la sesión: el actual si es la propia, el de quien gestiona si es otra); sin
  un correo válido no se puede pedir. Aprobarlo en `/aprobar-cambio-email`
  envía el enlace `cambio_email` a la dirección nueva, y confirmarlo en
  `/confirmar-email` lo aplica y avisa a la dirección anterior. Las dos
  páginas actúan con un botón (los escáneres de enlaces del correo no lo
  gastan). Solo vale el último enlace enviado.
- **Google** (`/api/auth/google` → `/callback`): `state` de un solo uso en
  una cookie de 10 minutos; `redirect_uri` desde `APP_URL`. El callback
  vincula el `google_id` (en `credenciales_usuario`) a la cuenta cuyo email coincide exactamente (sin
  mayúsculas, nunca `ilike`) y no da de alta cuentas: sin cuenta o con la
  cuenta desactivada, vuelve a `/login?error=google_sin_cuenta` (la
  desactivada queda auditada). Google no cuenta como segundo factor: con la
  verificación activa, el callback lleva a `/verificar-codigo`.
- **Acuse de privacidad** (`registrarAcusePrivacidad`): guarda la versión del
  texto que se mostró, con IP y user agent.

### Verificación en dos pasos

TOTP (RFC 6238: HMAC-SHA1, 6 cifras, pasos de 30 segundos, uno de margen a
cada lado), el de Google Authenticator y similares (techdebt #1056).
Obligatoria para los roles que entran en Administración
(`ROLES_DE_ADMINISTRACION`: admin, secretaría, dirección técnica y
responsable de material) y opcional para el resto, desde Mi cuenta. Cuenta
igual entrando con contraseña, con Google o con un enlace del email.

- **Datos**: columnas `totp_*` de `credenciales_usuario` (solo el camino de
  sistema). El secreto va cifrado con AES-256-GCM y la clave
  `TOTP_CLAVE_CIFRADO` del club (`lib/auth/cifradoTotp.ts`, formato
  `v1:iv:etiqueta:cifrado`): una copia de la base no basta para generar
  códigos. `totp_ultimo_paso` impide usar dos veces el mismo código (ni uno
  anterior), y los 10 códigos de recuperación (`xxxxx-xxxxx`, 50 bits) solo
  se guardan como sha256 y se borran al usarse. Cada comprobación gasta el
  código en el propio `UPDATE`: dos peticiones con el mismo no pasan las dos.
- **Login en dos pasos**: con las credenciales comprobadas,
  `abrirSesionTrasCredenciales` no abre sesión: crea un token
  `segundo_factor` de 10 minutos en su propia cookie (`__Host-verificacion`
  en Producción, con «Recordarme» delante). `/verificar-codigo` (pública)
  acepta el código de la app o uno de recuperación
  (`verificarSegundoFactor`), gasta el token y abre la sesión. Nadie tiene
  una sesión, ni a medias, sin el segundo factor. «Volver al inicio de
  sesión» anula el token (`cancelarSegundoFactor`).
- **Límite de intentos**: todo código que se comprueba contra una
  verificación activa (el login y las acciones de Mi cuenta) pasa por
  `comprobarCodigoConLimite`: los fallos cuentan como contraseñas
  incorrectas para la misma cuenta y la misma IP (`registrarFalloLogin`).
  Con la verificación activa, los fallos se olvidan al acertar el código,
  no la contraseña.
- **Obligatoria**: `proxy.ts` lleva a `/configurar-verificacion` a un rol de
  gestión que no la tiene, también con una sesión ya abierta, y no le deja
  salir hasta activarla (antes que el acuse de privacidad). Las acciones no
  lo comprueban: quien solo tiene la contraseña de una cuenta sin
  verificación podría igualmente activarla con su móvil, así que lo que
  protege es el segundo paso del login de las cuentas que ya la tienen.
- **Alta** (`lib/actions/segundoFactor.ts`, Mi cuenta y
  `/configurar-verificacion`, componente `AltaSegundoFactor`): secreto nuevo
  sin activar, QR del enlace `otpauth://` (con el nombre del club como
  emisor) o la clave para escribirla; se activa con el primer código y
  enseña una sola vez los códigos de recuperación. Activada, Mi cuenta pide
  un código para generar códigos nuevos o para desactivarla (esto último, no
  a un rol de gestión).
- **Móvil perdido**: con un código de recuperación se entra como con el de la
  app. Sin ninguno, quien gestiona personas quita la verificación desde la
  ficha o la lista de Personas o desde Ajustes › Administrador
  (`quitarSegundoFactorPersona` → `quitar_segundo_factor_usuario()`, con el
  permiso de fijar contraseñas y una fila en `auditoria_datos_personales`).
  Un rol de gestión tendrá que volver a configurarla al entrar.

### Contraseñas filtradas

Una contraseña elegida por la persona (enlace de recuperación, invitación y
cambio de la contraseña inicial) se comprueba con `comprobarContrasenaElegida`
contra Have I Been Pwned (NIST SP 800-63B). Se usa *k-anonymity*: solo sale
del servidor el principio (5 caracteres) del SHA-1 de la contraseña, nunca
la contraseña ni un dato de la persona, y con `Add-Padding` todas las
respuestas tienen un tamaño parecido. Si el servicio no responde en 3
segundos o falla, la contraseña se acepta: no bloquea a nadie. Las
contraseñas temporales que genera el club son aleatorias y no se consultan.
En los tests, `tests/setup/sinRedContrasenasFiltradas.ts` responde por el
servicio con un rango vacío.

### Límite de intentos

Sobre `intentos_acceso`, solo con hashes de la cuenta y de la IP, y 24 horas
(la propia inserción borra lo anterior):

- **Login por cuenta** (también los códigos de la verificación en dos pasos): 5 fallos en 15 minutos la bloquean, con bloqueos
  progresivos dentro de 24 horas (15 min, 1 hora, 24 horas); el tercero abre
  la alerta «Intentos de acceso repetidos» en Operaciones. Se cuenta también
  lo que no es una cuenta, para que el bloqueo no revele cuáles existen.
- **Login por IP**: 20 fallos en 15 minutos, sin progresión (más alto para
  no bloquear una conexión compartida).
- Los intentos que llegan ya bloqueados no cuentan (alargarían el bloqueo de
  una víctima).
- **Recuperación**: 3 solicitudes por email y 10 por IP en una hora.
- **Cambio de email de la cuenta** (techdebt #1039, `admitirSolicitudCambioEmail`): 3 solicitudes por cuenta y 3 por dirección de destino en una hora; cada solicitud admitida deja dos filas (`cambio_email` y `cambio_email_destino`, con hashes). La cuenta es la que pide el cambio (la de la sesión). Cuenta todas las solicitudes, esté libre el correo o no, y la respuesta no los distingue: si el correo ya tiene cuenta, al aprobar el cambio no se le envía nada y se contesta como si se hubiera enviado (`aprobarCambioEmail`). Admin › Personas sí avisa de un correo repetido, porque quien gestiona personas ya ve los de las cuentas del club.

### Roles y permisos

- `obtenerIdentidad()` (`lib/auth/roles.ts`, con `cache()`): persona,
  usuario y roles de la sesión. Una persona puede tener varios roles
  (`persona_roles`); las columnas que dicen «el entrenador de X» apuntan a
  `usuarios.id`.
- `lib/auth/permisos.ts` es el único punto de decisión: todo pregunta por un
  **permiso**, nunca por un rol (`puede`, `tienePermiso`, `rutaInicial`,
  `exigirPermiso`, `comprobarPermiso`, `comprobarPermisoSobrePersonas`). La
  matriz y qué ve cada rol están en `docs/DATABASE.md` §«Matriz de
  permisos»; las mismas reglas, para RLS, en las funciones SQL `es_admin()`,
  `puede_gestionar_personas()`, `puede_gestionar_deportivo()` y
  `puede_ver_estadisticas()` (`tests/rpc/matrizPermisosSql.test.ts` comprueba
  que coinciden).
- **Layouts**: los de las cinco áreas empiezan con `cargarLayoutArea`, que
  manda a `/login` sin sesión y a `rutaInicial()` a quien no pertenece al
  área. Entrenador, deportista y familia usan `redireccionArea()`
  (`lib/auth/areas.ts`): solo expulsan a quien no tiene su permiso, nunca a
  quien además tiene otra área, y `LayoutArea` (prop `area`) pinta el
  selector de área a quien tiene más de una (feature #613). `app/page.tsx` redirige a `rutaInicial()` (admin, operaciones,
  árbitro, entrenador, deportista, familia o `/sin-acceso`). El menú de
  Administración se filtra por el permiso de cada entrada.
- **Páginas**: `exigirPermiso(permiso)` antes de cualquier consulta (layout y
  página se renderizan en paralelo); sin él, redirige a la ruta de
  aterrizaje.
- **Server Actions y Route Handlers**: `accionConPermiso` y sus variantes
  (ver §Patrones, «Server Actions: autorización y errores»); los Route
  Handlers, `comprobarPermiso` dentro de su transacción.
- **Sobre otras personas**: `comprobarPermisoSobrePersonas()` impide que una
  secretaria edite o desactive a quien entra en Administración (con su email
  de login, «recuperar contraseña» le daría la cuenta).
- **DNI**: llega enmascarado a los componentes (`enmascararDni`,
  `lib/dni.ts`); el completo solo con `obtenerDniPersona()`, al abrir la
  edición con `gestionarPersonas`. Se guarda en `datos_federativos_persona`.

## Variables de entorno (solo nombres, tal como aparecen en `.env.local`)

Desde la feature #785 cada club tiene las suyas en `.env.local.<club>`
(`npm run dev:club -- <club>`); la plantilla comentada es `.env.club.example`.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (ningún código la lee: la app no tiene cliente de Supabase en el navegador)
- `SUPABASE_SERVICE_ROLE_KEY`
- `SMTP_HOST` (techdebt #586 — servidor SMTP del proveedor de email; Brevo: `smtp-relay.brevo.com`)
- `SMTP_PORT` (techdebt #586 — `587`, STARTTLS obligatorio: `requireTLS`, techdebt #1034)
- `SMTP_USER` (usuario de acceso SMTP; con Brevo es el login SMTP de la cuenta, no la dirección remitente)
- `SMTP_PASSWORD` (clave SMTP del proveedor)
- `SMTP_FROM` (techdebt #586 — dirección remitente verificada en el proveedor; la usa `remitente()` de `lib/email/transportador.ts`; el dominio de esa dirección lleva SPF, DKIM y DMARC, `docs/INSTALACION_CLUB.md` §16)
- `DATABASE_URL` (techdebt #149 — conexión Postgres como dueño (`postgres`). Desde la feature #583 solo la usan las migraciones (`node-pg-migrate`) y la siembra/limpieza de tests; la app usa `DATABASE_URL_APP`). Sin `sslmode` ni otros parámetros de SSL: el TLS lo pone `lib/db/conexionSegura.ts` (techdebt #1034), igual en todas las URLs de Postgres de esta lista
- `DATABASE_URL_APP` (feature #583 — conexión de `lib/db/pool.ts` con el rol `app_voleibol`, no propietario y sujeto a RLS; obligatoria, sin fallback a `DATABASE_URL`. En Producción, por el Transaction pooler (puerto 6543) con usuario `app_voleibol.<ref>`; ver docs/CI.md)
- `FMVB_API_BASE_URL` (issue #360 — URL base de la API de intranet.fmvoley.com que consume `FMVBAdapter`, `lib/competiciones/proveedores/FMVBAdapter.ts`; API sin autenticación). Issue #460: también la usa `obtenerEscudoFMVB()` del mismo fichero (`GET /api/escudos/[proveedor]/[clubIdExterno]`).
- `RFEVB_API_BASE_URL` (issue #505 — URL base de la API de rfevb.fontventa.com que consume `RFEVBAdapter`, `lib/competiciones/proveedores/RFEVBAdapter.ts`; API sin autenticación, mismo criterio que `FMVB_API_BASE_URL`). También la usa `obtenerEscudoRFEVB()` del mismo fichero.
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (issue #502 — acceso con Google; opcionales: sin ellas el botón no funciona. Las de desarrollo solo cubren `localhost`)
- `CRON_SECRET` (secreto compartido de las rutas `/api/*` que lanzan los crons; uno por club: en Producción, variable de su proyecto de Vercel, con copia en cron-job.org —las frecuentes— y en el secreto `CRON_SECRET_<CLUB>` de Actions —las diarias—)
- `TOTP_CLAVE_CIFRADO` (techdebt #1056 — 64 caracteres hexadecimales, una por club y para siempre: cifra los secretos de la verificación en dos pasos, `lib/auth/cifradoTotp.ts`. Cambiarla deja inservible la verificación de todas las cuentas. Obligatoria en Producción; en local, solo para activar la verificación o entrar con un rol de gestión)
- `MARCADOR_URL` / `MARCADOR_TOKEN` (feature #1108 — dirección del marcador en directo y credencial del club, las lee `lib/marcador/configuracion.ts`, solo en el servidor. Opcionales: sin las dos no se puede activar el marcador en Ajustes › General. La URL tiene que ser `https`, salvo contra `localhost`)
- `APP_URL` (techdebt #891 — origen público de la app, p. ej. `https://app.club.es`: lo usa `origenActual()` para los enlaces de los emails y el `redirect_uri` de Google. Obligatoria en Producción; en una *preview*, la URL de esa preview. Es la misma que llaman los crons (`APP_URL_<CLUB>` en las variables de Actions). En local no hace falta)
- `WEB_PUBLICA_SLUG` / `WEB_PUBLICA_DATABASE_URL` (feature #793 — por club en `.env.local.<club>`, solo si publica su web; las lee `npm run web-publica:clubes`, que de `APP_URL` saca la `appUrl` del secreto). `WEB_PUBLICA_SLUG` además va como variable del proyecto de Vercel del club (feature #774): es el slug que `POST /api/visitas-web-publica` acepta; sin ella la ruta no cuenta nada
- `COPIA_DATABASE_URL` / `COPIA_S3_ACCESS_KEY_ID` / `COPIA_S3_SECRET_ACCESS_KEY` (techdebt #903 — por club en `.env.local.<club>`: conexión con el rol `copia_seguridad` y clave S3 de Storage; las lee `npm run copias:clubes`, que con ellas monta el secreto `COPIAS_CLUBES` del workflow «Copia de seguridad». La app no las usa)
- `APP_VERSION` y `APP_FECHA_COMPILACION` no se configuran: las fija `next.config.ts` al compilar (la `version` de `package.json` y la fecha del build) y las lee `lib/versionAplicacion.ts` para Ajustes › Identidad (versión y fecha) y el pie de las pantallas previas al login (solo la versión)
- `WEB_PUBLICA` / `NEXT_PUBLIC_WEB_PUBLICA` (internas de la compilación de la web pública, `npm run build:web-publica`; no van en `.env`)
- `WEB_PUBLICA_SLUGS` (feature #728 — solo al compilar la web pública, `npm run build:web-publica`: slugs de los clubes separados por comas; no va en `.env.local`)
- `WEB_PUBLICA_CLUBES` (feature #728 — solo para `npm run datos:web-publica`: JSON con `slug`, `databaseUrl` y, opcional, `appUrl` de cada club; en GitHub Actions, secreto del mismo nombre. No va en `.env.local`)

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
`CRON_SECRET`, `APP_URL`, `TOTP_CLAVE_CIFRADO`) el arranque falla nombrándolas todas; si faltan las de Google
(opcionales) solo avisa. Una variable vacía o en blanco cuenta como ausente.
`DATABASE_URL` no entra: solo la usan migraciones y tests.

El layout raíz (`app/layout.tsx`) es `force-dynamic`: lee el club de la base y
toda la app depende de la sesión, así que ninguna ruta es estática. Gracias a
eso `next build` no necesita base de datos (CI lo compila con variables
ficticias).

`.env.club.example` (feature #785) es la plantilla versionada de un club, con el origen de cada variable; excepción explícita al `.env*` de `.gitignore`.

Los tests fijan valores ficticios de `SMTP_*` en `tests/setup/config.ts` (nodemailer está mockeado, nunca se conecta).

`vercel.json`, común a los proyectos de todos los clubes, fija la región de las funciones, `dub1` (Dublín, UE, junto a Supabase `eu-west-1`), y que solo se despliegue `main` (`git.deploymentEnabled`, techdebt #1118; lo comprueba `tests/lib/vercelSoloMain.test.ts`).

### Marcador en directo (`lib/marcador/`, features #1109 y #1110)

- `configuracion.ts`, `disponible.ts` y `cliente.ts`: la conexión, si el club lo usa y las dos rutas del marcador.
- `plazos.ts`: reglas puras de cuándo se anota y se sigue (`accionesMarcador`, `puedeTenerMarcador`); las comparten el servidor y `AccionesMarcador`.
- `partido.ts`: el partido visto desde el marcador (`obtenerContextoMarcador`): qué puede hacer quien mira (`relacion_marcador_partido()`), equipos, sets y las dos filas de un derbi. Cada equipo lleva en `logoUrl` su escudo (feature #1122): `clubes.escudo_url` el propio y el de `escudos_clubes` el rival, solo si es una dirección del almacenamiento público de la instalación; no se descarga ninguno en ese momento.
- `registro.ts`: `marcadores_partido`, por el camino de sistema. La clave de edición solo sale hacia el marcador y dentro del enlace que recibe quien puede anotar.
- `lib/actions/marcador.ts`: `obtenerSituacionMarcadorAction` (qué botones salen, sin la clave) y `anotarPartidoAction` (vuelve a comprobarlo todo y devuelve el enlace). También `recogerMarcadoresAction` y `obtenerCronologiaPartidoAction`. `LayoutArea` las pasa a `ProveedorMarcador`, que sin `marcadorDisponible()` solo da la cronología ya guardada: ni botones ni consultas. La web pública no las importa.
- `recogida.ts`: pregunta al marcador y guarda el resultado y la cronología (`detalle.ts` valida la respuesta campo a campo). La lanzan las pantallas (`AccionesMarcador`, `RecogidaMarcador`) y, por si nadie abre la app, `/api/actualizar-partidos-jugados` y `/api/actualizar-competiciones` con `recogerMarcadoresPendientes()`, que no falla nunca. A las 24 h del partido se cierra y se borra la clave; el marcador lo borra todo a los 30 días.
- `resultado.ts`: lo guardado, con la sesión de quien mira. `consultarPartidosCalendario` aplica `conResultadoMarcador` a cada partido: con `resultadoProvisional`, los sets son los del marcador y `estado` sigue sin ser `finalizado`. Las listas preguntan si está jugado con `partidoJugado()` (`lib/partidos/resultadoProvisional.ts`), nunca comparando `estado`; clasificaciones, alertas y sincronización siguen mirando solo el oficial.
- `cronologia.ts`: reglas puras para pintarla por sets (`setsDeCronologia`).
- Ninguna llamada al marcador se hace con una transacción abierta ni al pintar la página: `AccionesMarcador` pregunta al montarse y al volver a la pestaña.
