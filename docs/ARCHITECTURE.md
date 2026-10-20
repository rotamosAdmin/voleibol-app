# Arquitectura del proyecto

> Referencia de la estructura del código.
> Fuente de verdad: el propio repositorio.

## Alcance

Este documento describe exclusivamente la organización del código y la responsabilidad de cada módulo.

Incluye:

- estructura de carpetas
- componentes
- rutas
- utilidades compartidas
- relaciones entre módulos

No incluye:

- historia de bugs
- cronología de implementación
- decisiones descartadas
- backlog

Para el contexto histórico consultar `docs/PROJECT_HISTORY.md`.

## Árbol comentado

```
voleibol-app/
├── proxy.ts                   # Guarda de sesión + rutas públicas (convención "proxy", antes "middleware")
├── lib/
│   ├── rutaExiste.ts          # rutaExiste(): recorre app/ con fs para saber si una ruta existe de verdad, sin lista paralela (issue #371) — usada por proxy.ts antes de redirigir a login a un anónimo
│   ├── supabaseAdmin.ts       # Cliente con service role key — SOLO rutas API (se salta RLS)
│   ├── generarSesiones.ts     # materializarOcurrencia(client, horarioPlanificadoId, fecha) (issue #540): crea evento+sesión de una ocurrencia concreta de un horario recurrente, para cualquier fecha (idempotente, respeta vigencia/temporada cerrada/cancelación pendiente) — recibe el `client` de la transacción del llamante (p. ej. registrarRespuestaAsistenciaDeportista.ts). asegurarSesionesDeHoy(): genera sesiones del día desde horarios planificados llamando a materializarOcurrencia() para "hoy" por cada horario del entrenador, copiando duracion_minutos del horario a la sesión (bug corregido: antes se dejaba NULL, y coalesce(duracion_minutos, 90) en las comprobaciones de conflicto trataba cualquier planificado como si durara 90 min, dando falsos positivos de solape con el siguiente horario de la misma cancha) (si la ocurrencia de hoy tenía un override en horarios_ocurrencias_canceladas, nace ya cancelada); si el trigger de conflicto marca alguna, dispara notificarIncidencia() directamente (server-side, sin fetch); filtra las canceladas cuyo hueco ya ha sido ocupado (sesion_sigue_en_conflicto)
│   ├── notificarIncidencia.ts # Envío de emails del sistema: nueva incidencia, conflicto resuelto, hueco liberado, hueco ocupado y cambio de entrenador de una sesión.
│   ├── fotoIncidencia.ts      # Bucket privado `incidencias` (techdebt #590): firmarUrlFotoIncidencia() (URL firmada de 5 min) y descargarFotoIncidencia() (para adjuntarla al email). incidencias.foto_ruta guarda la ruta, no una URL
│   ├── cerrarSesionesVencidas.ts # cerrarSesionesVencidas() (issue #32): un único UPDATE con CTE marca 'finalizada' toda sesión 'pendiente'/'en_curso' cuya fecha_hora + duracion_minutos quedó hace más de 60 minutos, e inserta una fila en historial_cierres_automaticos por cada una — la sola existencia de esa fila es la prueba auditable de que el cierre fue del sistema, no del entrenador; el WHERE estado IN (...) del propio UPDATE evita condición de carrera con un cierre manual simultáneo. Invocada por app/api/cerrar-sesiones-vencidas/route.ts, sin relación con lib/generarSesiones.ts.
│   ├── email/pieEmail.ts      # pieEmail(colores): línea final "Enviado con Rotamos" (texto y HTML, `textoSecundario`) que añaden los 9 envíos de auth/invitacion.ts, auth/recuperacion.ts, auth/cambioEmail.ts y notificarIncidencia.ts (feature #733).
│   ├── email/transportador.ts # crearTransportador(): configuración SMTP compartida por notificarIncidencia.ts, auth/recuperacion.ts y auth/invitacion.ts (extraída en la sub-issue 120.3, issue #179); remitente(nombreClub): cabecera `from` con SMTP_FROM y solo el nombre del club (feature #733, antes "Gestión {club}"). Techdebt #586: proveedor por variables SMTP_* (Brevo, UE, con DPA), no Gmail fijo en el código; falla con error claro si falta alguna.
│   ├── email/coloresEmail.ts # Feature #715: coloresEmail(paleta) / obtenerColoresEmail() — colores en línea de los emails HTML (invitación, recuperación, notificarIncidencia.ts) a partir de la paleta de Ajustes › Apariencia (obtenerPaletaClub(), valores por defecto sin paleta); el aviso mezcla el secundario al 20 % sobre tarjetas (mezclarHex) en un hex sólido.
│   ├── compliance/plantillaPoliticaPrivacidad.ts # Techdebt #784: leerPlantillaPoliticaPrivacidad() (texto publicable de compliance/03, desde "Información básica", con LF) y rellenarPlantillaPoliticaPrivacidad(plantilla, datos) — mismo resultado que el INSERT de la migración que publica la versión vigente (sin DPD, quita su línea). Fuera de la app: la usa la base de los tests (tests/setup/clubPiloto.ts) para publicar la política del club piloto, que una base nueva ya no recibe de las migraciones.
│   ├── textosLegales.ts       # Textos legales versionados (feature #577, épica #572): consultarTextoLegalVigente(client, tipo) / obtenerTextoLegalVigente(tipo) — versión vigente de `textos_legales` del club (la de vigente_desde más reciente ya llegada); recibe `client` para que el acuse (#578) lea en la misma transacción. extraerPrimeraCapa(contenido): tabla "Información básica" de la política como pares etiqueta/valor, para el email de invitación (auth/invitacion.ts) y la pantalla de acuse (#578)
│   ├── acuseTextosLegales.ts  # Acuse de la información de privacidad (feature #578, épica #572): consultarAcusePendiente(client, usuarioId) — versión vigente y quién falta (el usuario y cada hijo menor de 14, o sin fecha de nacimiento, de su familia), `null` si nada o club sin política; la usan proxy.ts y /acuse-privacidad. registrarAcuse(client, …): una fila por persona pendiente en `aceptaciones_textos_legales`, solo si la versión acusada sigue siendo la vigente
│   ├── fechaNacimiento.ts     # Feature #579 (art. 7 LOPDGDD): interpretarFechaNacimiento() ("2012" → 31/12, o "01/07/2012"), calcularEdad(), puedeTenerCuentaPropia() (14 años; sin fecha = menor) y formatearFechaNacimiento() ("2012" si solo se conoce el año). EDAD_MINIMA_CUENTA_PROPIA vive aquí (la usa también acuseTextosLegales.ts). Pura, sin base de datos: la usan el alta (cliente y servidor), la ficha y actualizarDatosPersona
│   ├── zonaHoraria.ts         # Fecha/hora del club en Europe/Madrid, independiente del huso del servidor. etiquetaZonaClub() (feature #674): "Europe/Madrid (GMT+02:00)" para Ajustes › General (zona fija; configurable en la issue #720)
│   ├── clasificacionEquipos.ts# Catálogos (tipo de liga, categoría, género) y tipoBalonDeEquipo(). CATEGORIAS va en orden de jerarquía (feature #630); categoriaDeClave() traduce el nombre de competición normalizado de FMVB/RFEVB a una categoría (alias "superliga" → superliga1)
│   ├── motivosCancelacion.ts  # Catálogo de motivos de cancelación de un entrenamiento (lista fija de 6)
│   ├── motivosDeshacerCancelacion.ts # Catálogo de motivos al deshacer una cancelación (lista fija de 2: ya no aplica el motivo / se canceló por error)
│   ├── entrenamientoTerminado.ts # Bugfix #146: entrenamientoTerminado(fechaHora, duracionMinutos) — inicio + duración (90 si nula) ya pasados. Hoy, sesión y cuadrante del Entrenador no ofrecen cancelar ni deshacer en uno terminado; mismo criterio que las cuatro funciones SQL de cancelar/deshacer, que son la barrera real
│   ├── diasSemana.ts          # Catálogo de días de la semana (orden de visualización lunes→domingo)
│   ├── ordenarCanchas.ts      # Ordenación natural de canchas y pabellones para toda la aplicación.
│   ├── pabellones/faltantes.ts # Feature #843: faltantesDeCancha()/resumenFaltantesPabellon() — faltantes de balones por tipo (disponibles < asignados, mismo criterio que FilaCancha); canchas afectadas y balones que faltan de un pabellón. tiposBalon.ts (feature #845): catálogo de tipos de balón (V4000/V5000), validación de cantidades esperadas y tipos `BalonesAsignados`/`BalonesAGuardar`; añadir un tipo es añadir una entrada. tipos.ts: TIPOS_PABELLON (pabellon/exterior), límite de 500 de la descripción y su validación (compartido por el formulario y las Server Actions). checklist.ts / cierrePabellon.ts / fotosCierre.ts (feature #450): reglas puras de la checklist de cierre (elementos sin completar, ruta de la foto con la hora del servidor), consultas de «última actividad del día» (`requiereChecklist`, `actividadesAbiertas`, `entrenadoresDelUltimoTurno`, guardado y cierres pendientes) y fotos en el bucket `incidencias` bajo `cierres/`. Server Actions del entrenador en `app/entrenador/cierre-pabellon/actions.ts`. incidenciasBalones.ts (feature #267): `sincronizarBalonesSesion`/`sincronizarBalonesPartido` abren, actualizan o retiran la incidencia de material por balones que faltan (vía `sincronizar_incidencia_balones()`), `faltantesAlIniciar` y los textos; las llaman iniciar (contador de recibidos), finalizar entrenamiento, cierre de pabellón y cierre del material de un partido, y `avisarIncidenciasBalones` manda el email tras confirmar.
│   ├── ordenPlantilla.ts      # Feature #640: ordenarPlantilla()/siguienteOrdenPlantilla() — plantilla de un equipo por dorsal (sin dorsal siempre al final), nombre o fecha de alta, con el ciclo asc → desc → por defecto de DataTable. La usan DeportistasEquipo (ficha del equipo) y DetalleMiEquipoModal
│   ├── capitaniaEquipo.ts     # Feature #640: catálogo de equipo_deportistas.capitania (capitan/subcapitan) y etiquetaCapitania() según equipos.genero (Capitán/Capitana/Capitán/a), abreviatura C/SC
│   ├── rolEntrenador.ts       # Calcula el rol efectivo de un entrenador respecto a un equipo (principal, segundo, temporal o sin asignar).
│   ├── sincronizarEntrenadorHorario.ts # useDecisionCambioEntrenador(): hook de estado — ANTES de guardar un cambio de entrenador_habitual_id, pedirDecision() comprueba (RPC comprobar_reasignacion_sesion_planificada_hoy) si la sesión de HOY ya materializada y sin arrancar (pendiente/en_curso) está reasignada a un tercero distinto del candidato; si lo está, expone `conflicto` para que el componente muestre ModalConflictoEntrenadorHabitual (tres opciones: cambiar también hoy / solo futuros entrenamientos / cancelar toda la operación sin guardar nada) y decidir() resuelve la promesa pendiente con la elección del admin, en vez de guardar primero y preguntar después (bug #71, ampliada en la feature #79, con un modal propio tras probar que dos confirm() encadenados eran demasiado trabajo). sincronizarEntrenadorSesionDeHoy(): tras guardar, aplica la decisión (RPC sincronizar_entrenador_sesion_planificada_hoy) y, si de verdad sustituye a un entrenador ya reasignado, dispara el email de aviso al saliente (notificarCambioEntrenadorSesion)
│   ├── pabellonCancha.ts      # usePabellonCancha(): hook de estado del selector pabellón→cancha en cascada — al cambiar de pabellón, resetea la cancha o la autoselecciona si el pabellón tiene una única cancha, en el propio cambio (sin useEffect). Techdebt #198: unifica la lógica que antes estaba duplicada (con una variante muerta vía useEffect) en FormularioHorarioEquipo, FilaHorarioEquipo, FormularioPartido, ModalPartido y app/entrenador/puntual/page.tsx.
│   ├── erroresSupabase.ts     # Traduce el error 23503 (FK) a un mensaje legible
│   ├── auth/accesoBloqueado.ts # Lógica de bloqueo de perfiles inactivos y comprobación de acceso durante la autenticación. buscarCuentaParaRecuperacion(): busca por email o usuario (feature #646) y audita si está desactivada.
│   ├── auth/contrasena.ts     # hashContrasena()/verificarContrasena() (node:crypto scrypt) — mecanismo de identidad propia (issue #177), en uso desde la 120.2 en iniciarSesion().
│   ├── auth/permisos.ts       # Matriz de permisos por rol (feature #581): PERMISOS_POR_ROL, puede()/comprobarPermiso(client, ...)/comprobarPermisoSobrePersonas()/exigirPermiso()/rutaInicial(). Punto único de decisión de acceso — sustituye a lib/db/comprobarEsAdmin.ts (techdebt #411) y a los tieneRol() de layouts.
│   ├── auth/sesion.ts         # crearSesion()/destruirSesion()/obtenerUsuarioActual()/buscarSesionPorToken() sobre sesiones_autenticacion (issue #177) — obtenerUsuarioActual() es la resolución de identidad de todo el código servidor desde la 120.2 (issue #178); buscarSesionPorToken() la reutiliza proxy.ts.
│   ├── auth/tokens.ts         # crearToken()/consumirToken() (recuperación/invitación, un solo uso) sobre tokens_credencial (issue #177) — tipo `recuperacion` en uso desde la 120.3 (issue #179), tipo `invitacion` desde la 120.4 (issue #180). Feature #675: crearTokenCambioEmail()/consumirTokenCambioEmail()/emailPendienteDeConfirmar() — tipo `cambio_email` (24 h) con el email nuevo en `email_nuevo`; crear uno anula los pendientes de la misma cuenta.
│   ├── auth/cambioEmail.ts    # Feature #675: solicitarCambioEmail(usuarioId, email) — valida, envía el enlace de confirmación a la dirección nueva y avisa a la actual, sin tocar usuarios.email; confirmarCambioEmail(token) — consume el token y aplica el email en la misma transacción, como el propio usuario (sin aplicar nada si otra cuenta ya lo usa).
│   ├── auth/privilegios.ts    # Feature #675: ROLES_EQUIPO_ADMINISTRACION, NOMBRE_ROL y privilegiosDe(roles) — qué puede y qué no puede hacer una persona, en palabras, a partir de PERMISOS_POR_ROL (resumen de Ajustes › Administrador). Solo servidor.
│   ├── auth/limiteIntentos.ts # Techdebt #654: límite de intentos de iniciarSesion()/solicitarRecuperacion() sobre intentos_acceso (solo hashes, 24 h) — loginBloqueado()/registrarFalloLogin() (por cuenta con bloqueo progresivo 15 min/1 h/24 h, por IP), olvidarFallosLogin() (login correcto o contraseña fijada con enlace), admitirSolicitudRecuperacion(); el tercer bloqueo en 24 h crea la alerta intentos_acceso_repetidos.
│   ├── auth/tokenHash.ts      # hashToken(): hash compartido por sesion.ts, tokens.ts y proxy.ts para no duplicar la consulta.
│   ├── auth/recuperacion.ts   # enviarEnlaceRecuperacion(personaId): crea el token de recuperación y envía el enlace a su destino — email de login → email de contacto → tutores activos de sus familias con email (un correo por tutor) (feature #646); compartida por solicitarRecuperacion() y enviarEnlaceRestablecerContrasenaPersona(). personasConEmailDeRecuperacion(): qué personas tienen destino (la llave de Personas decide enlace o contraseña temporal). registrarSolicitudRestablecimiento(): sin ningún email, solicitud en Operaciones (Administración), sin duplicar. Resuelve el remitente con obtenerClubActual() (issue #241).
│   ├── auth/contrasenaTemporal.ts # generarContrasenaTemporal(): 12 caracteres aleatorios (crypto.randomInt), sin 0/O/1/l/I (feature #646).
│   ├── auth/restablecerAcceso.ts # fijarContrasenaTemporal(): hash + debe_cambiar_contrasena en la cuenta activa de la persona y resuelve sus solicitudes de restablecimiento abiertas, dentro de la transacción de quien llama (feature #646).
│   ├── auth/invitacion.ts     # enviarInvitacion(): crea el token de invitación para un perfil ya insertado y envía el enlace por email — llamada por POST /api/entrenadores (issue #180). Resuelve el remitente con obtenerClubActual() (issue #241). Desde la feature #577 incluye la primera capa de la política vigente (extraerPrimeraCapa() de textosLegales.ts) y el enlace a /privacidad; sin política publicada, sale sin ese bloque.
│   ├── auth/constantesAuth.ts # Tipo MetodoAutenticacion — sin dependencias de Node (a diferencia de auth/contrasena.ts) para poder importarse también desde componentes cliente (issue #502). CONTRASENA_INICIAL_POR_DEFECTO ('PASSWORD') se eliminó en la feature #647.
│   ├── auth/altaUsuario.ts    # validarEmailCuenta()/insertarPersona()/crearUsuario()/existeCuentaConEmail(): alta de persona (nombre en tres partes) y de su cuenta — usado por POST /api/entrenadores, /api/deportistas, /api/familias y /api/familias/[id]/tutores (issue #502). Feature #144: sin método de acceso — el usuario nominal lo asigna la base de datos (trigger asignar_username_nominal) y crearUsuario() lo devuelve; el email es opcional. Sin email, crea con una contraseña temporal aleatoria (generarContrasenaTemporal(), feature #647; antes la fija 'PASSWORD') y debe_cambiar_contrasena = true, sin enviar invitación (no hay a quién), y la devuelve en claro (`contrasenaTemporal`) para que la ruta la incluya en su respuesta — única vez que se ve.
│   ├── personas/nombrePersona.ts # Feature #144: validarNombrePersona() (nombre y primer apellido obligatorios, segundo opcional) y nombreCompleto() (igual que la columna generada personas.nombre). Sin dependencias de Node.
│   ├── personas/posiblesDuplicados.ts # Bugfix #668: personas del club con el nombre y apellidos iguales o casi iguales (claveNombre(): sin tildes, mayúsculas ni espacios repetidos; distanciaHasta() ≤ MAX_DIFERENCIAS = 2 letras, por las erratas) y sus roles — POST /api/deportistas pregunta antes de crear otra, POST /api/importar-deportistas da error en la fila.
│   ├── auth/google.ts         # construirUrlAutorizacionGoogle()/intercambiarCodigoPorPerfilGoogle(): flujo OAuth 2.0 de Google hecho a mano (fetch directo, sin librería) contra GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET — usado por app/api/auth/google/ (issue #502).
│   ├── producto.ts            # NOMBRE_PRODUCTO = 'Rotamos' (feature #733): nombre propio de la aplicación, distinto del del club. Lo usan generateMetadata() de app/layout.tsx ("{club} · Rotamos"), el pie de AuthLayout y email/pieEmail.ts. Los textos legales lo llevan escrito.
│   ├── club.ts                # obtenerClubActual(): nombre, nombreCorto, escudoUrl y loginImagenUrl (feature #672) del club único (tabla `clubes`, issue #240) — análoga a auth/sesion.ts::obtenerUsuarioActual() pero sin sesión (siempre una fila). Sustituye el nombre hardcodeado "Collado Villalba" en AppHeader/AuthLayout/generateMetadata() de app/layout.tsx y en el remitente de los emails de auth/ y notificarIncidencia.ts (issue #241, Fase 0 de la #239). obtenerResponsableTratamiento(): razón social, CIF, domicilio, email de protección de datos y contacto del DPD del club (feature #575, épica #572) — sin llamadores en la app desde la #577 (la página de privacidad lee `textos_legales`, que ya trae estos datos rellenos); función aparte para no mandar esos datos a los componentes cliente que reciben `Club`. obtenerIdentidadClub() (feature #672): todos los datos de Ajustes › Identidad. obtenerPaletaClub() (feature #673): `clubes.paleta` completada con los valores por defecto, para app/layout.tsx y Ajustes › Apariencia. obtenerDuracionEntrenamientoClub() (feature #674): duración por defecto de un entrenamiento (Ajustes › General), para FormularioHorarioEquipo y /entrenador/puntual. obtenerConfiguracionGuardadaClub() (feature #677): Identidad + paleta + duración + URLs de imagen en una sola lectura, para "Exportar configuración".
│   ├── configuracionPortable.ts # Feature #677: formato del JSON de "Exportar configuración" (FORMATO_CONFIGURACION, VERSION_ESQUEMA_CONFIGURACION, tipo ConfiguracionPortable) y construirConfiguracionPortable() — lista cerrada de campos — y nombreArchivoConfiguracion(). Sin dependencias de servidor. Ver §"Exportación de configuración portable".
│   ├── importarConfiguracion.ts # Issue #725: interpretarConfiguracionPortable() (formato, versión del esquema, cada valor con validarIdentidadClub/validarPaleta/validarDuracionEntrenamiento, claves desconocidas ignoradas, `data:` URI decodificados; todo o nada) y resumirCambiosConfiguracion() (antes → después, campo a campo). Sin BD ni `sharp`. Ver §"Exportación de configuración portable".
│   ├── duracionEntrenamiento.ts # Feature #674: mínimo/máximo/por defecto de la duración de un entrenamiento (el máximo de 180 lo comparten FormularioHorarioEquipo, FilaHorarioEquipo, /entrenador/puntual y la importación CSV) y validarDuracionEntrenamiento() — compartida por PestanaGeneral y guardarAjustesGenerales.
│   ├── partirNombreClub.ts    # partirNombreClub(nombre, nombreCorto): línea grande = nombre corto de Ajustes › Identidad; línea pequeña = lo que lo precede en el nombre oficial ("Club Voleibol"), vacía si el oficial no termina en él — feature #672, sustituye a la heurística de Fase 0 (issue #241, 2 primeras palabras). Issue #725: avisoNombreCortoNoEncaja() — aviso cuando el oficial no termina en el corto (importación de configuración y ModalDatosClub).
│   ├── identidadClub.ts       # Feature #672: validarIdentidadClub() (obligatorios, longitudes, formatos y normalización: email en minúsculas, web con https://, redes como usuario aunque se pegue la URL; ignora claves desconocidas) — pura, compartida por ModalDatosClub y guardarIdentidadClub. Feature #812: exporta esEmailValido/esTelefonoValido/esUrlWeb/normalizarWeb, que reutiliza lib/patrocinadores.ts.
│   ├── patrocinadores.ts      # Feature #812: tipos (Patrocinador, DestinoLogo, AccionContacto), validarPatrocinador() (nombre y web obligatorios, formatos de web/email/teléfono, acción de contacto solo hacia un dato rellenado; ignora claves desconocidas) — pura, compartida por ModalPatrocinador y las actions — y enlaceContactoPatrocinador() (web, `mailto:` o `tel:`, para los puntos de visualización #813-#815). Feature #813: PatrocinadorVisible (lo que necesita un logotipo) y agruparPatrocinadores() (grupos del carrusel). Feature #814: PatrocinadorContacto (lo que llega a la modal de la cabecera: todo menos activo y orden). Feature #819: barajarPatrocinadores() (Fisher-Yates, generador inyectable para los tests).
│   ├── obtenerPatrocinadores.ts # Feature #812 (servidor): obtenerPatrocinadores({ soloActivos }) en su `orden`, sin sesión (conTransaccionSistema, como obtenerClubActual: el login también los mostrará); listarPatrocinadores(client) para las actions. Feature #819: leerOrdenAleatorioPatrocinadores(client) (`clubes.patrocinadores_orden_aleatorio`), obtenerAjustesPatrocinadores() (lista + opción, para la pestaña) y obtenerPatrocinadoresAMostrar() (activos en su orden o barajados; para login, cabecera y pie, que antes hacen `await connection()` fuera de su try/catch para que el login no se prerenderice con un orden fijo).
│   ├── formatoImagenClub.ts   # Feature #672: formatos (PNG/JPG/WEBP), 10 MB de original, 450 KB ya reducida y lado máximo por tipo (escudo 512 PNG, login 1600 JPEG; feature #812: `TipoImagenAlmacenada` añade el logotipo de patrocinador, 512 PNG) — puro, compartido cliente/servidor.
│   ├── reducirImagenClub.ts   # Feature #672 (navegador): reduce con canvas la imagen elegida para que el envío quepa en el límite de 1 MB de las Server Actions.
│   ├── imagenesClub.ts        # Feature #672 (servidor): procesarImagenClub() (contenido real con `sharp`, recodifica y quita EXIF), subir/borrar en el bucket público `club` con la service role, rutaEnBucketClub(), versionIconoClub(). Feature #677: recodificarImagenClub() (la parte de procesarImagenClub() sin límite de entrada), leerContenidoImagenClub() (de `public/` o del bucket, nunca de una URL arbitraria; también la usa el favicon) e imagenClubParaExportar() (`data:` URI o motivo para cargarla aparte). Issue #725: procesarImagenClub() admite un límite de tamaño propio (lo usa la importación de configuración).
│   ├── paletaClub.ts          # Feature #673: roles editables de la paleta (token de @theme que sustituye, etiqueta, valor por defecto), normalizarHex(), contraste WCAG (comprobarContraste: texto 4,5:1 bloquea, controles/bordes 3:1 avisa), validarPaleta() — pura, compartida por PestanaApariencia y guardarPaletaClub —, paletaDesdeBD() y cssPaleta() (regla `:root` sin capa que inyecta app/layout.tsx).
│   ├── versionAplicacion.ts   # Feature #672: versión y fecha de compilación (`env` de next.config.ts), entorno (`VERCEL_ENV` o "Local") y ultima_migracion_aplicada().
│   ├── cuentaPropia.ts        # Feature #723 (servidor): PersonaCuenta/CuentaPropia (nunca contraseñas, hashes ni tokens), SELECT_PERSONA_CUENTA + aPersonaCuenta() (compartidos con Ajustes › Administrador), obtenerCuentaPropia() (la cuenta de la sesión, de cualquier rol; el destino del enlace de recuperación se consulta como sistema, solo de la propia persona) y usuarioCabecera() (iniciales, nombre, rol principal y `/<área>/cuenta` para MenuUsuario).
│   ├── inicialesPersona.ts    # Feature #723: inicialesDe() — pura, también en cliente (ResumenCuenta).
│   ├── useAvisoCambiosSinGuardar.ts # Hook cliente: aviso al salir con cambios pendientes (beforeunload + enlaces internos) — Ajustes (Identidad, Apariencia, General, Administrador) y "Mi cuenta" (antes en app/admin/ajustes/, movido en la feature #723).
│   ├── actions/cuentaPropia.ts # Feature #723: guardarDatosCuentaPropia (nombre vía la función SQL actualizar_nombre_cuenta_propia, correo con cambio verificado) y enviarEnlaceCambioContrasena — cualquier usuario activo sin `debe_cambiar_contrasena`, siempre sobre su propia cuenta (antes, en app/admin/ajustes/administrador/actions.ts, solo `gestionarClub`).
│   ├── actions/auth.ts        # Server Actions de autenticación: iniciar sesión, cerrar sesión, recuperación, restablecimiento y aceptación de invitación — todo con el mecanismo propio desde la 120.4 (issue #180). restablecerContrasena()/aceptarInvitacion() comparten el helper interno fijarContrasenaDesdeToken().
│   ├── competiciones/CompetitionService.ts # Única capa de integración con proveedores de competición (issue #358, Fase A del análisis #356): recibe ya construido el CompetitionProvider (inyección de dependencia — quién construye qué adaptador es cosa del llamante, no de esta clase). actualizarCatalogo() vuelca listCompetitions() en catalogo_competiciones_proveedor; sincronizarCompeticion() hace upsert de eventos/partidos deduplicando por external_id, reemplaza el snapshot de clasificaciones y registra el intento en historial_sincronizaciones_competicion (éxito o error, en una transacción aparte si la principal hizo ROLLBACK). Primer módulo del repo con clases en vez de funciones sueltas — deliberado, lo pide el propio diseño de adaptadores de la #356. Issue #488: junto a sets_favor/sets_contra, persiste r.detalleSets en las 5 parejas de columna set1_favor/set1_contra … set5_favor/set5_contra. Issue #524: buscarCompeticionPorId(proveedorId, externalId) llama a provider.buscarPorId() y, si la encuentra, la upsertea en catalogo_competiciones_proveedor (upsertCatalogo(), extraído de actualizarCatalogo() para reutilizarlo en ambos) — vía de escape cuando listCompetitions() no trae una competición que el club sí tiene de verdad; error explícito si el provider no implementa buscarPorId (ManualAdapter/CSVAdapter).
│   ├── competiciones/proveedores/CompetitionProvider.ts # Interfaz común a todo adaptador (listCompetitions/getFixtures/getResults/getStandings) + sus DTOs — issue #358. `FixtureDTO.clubIdExterno`/`rivalClubIdExterno` (issue #460): id de club (propio/rival) en el proveedor, normalizado a la perspectiva del equipo propio (igual que `rival`) — `null` en proveedores que no distinguen id de club (CSVAdapter/ManualAdapter). `ResultadoDTO.detalleSets` (issue #488): puntos por set, mismo criterio/disponibilidad que `setsFavor`/`setsContra`. `CompeticionCatalogoDTO.tipoCompeticion` (issue #501): tipo de competición del proveedor (FMVB: "Federadas"/"Copa CAM"/...), ya lo trae `getDatosGrupoCompeticion` — usado por `FormularioCompeticion` para el selector en dos niveles (tipo → competición). `buscarPorId?(externalId)` (issue #524): método opcional, búsqueda directa de una competición por id — implementado por FMVBAdapter/RFEVBAdapter sobre `getDatosGrupoCompeticion` (mismo endpoint que ya usa `listCompetitions()` por grupo), sin implementar en ManualAdapter/CSVAdapter. `listarTiposCatalogo?()`/`listarCompeticionesDeTipo?(tipoId)`/`listarDivisionesDeCompeticion?(competicionId)`/`listarFasesDeDivision?(divisionId)`/`listarGruposDeFase?(faseId)` (issue #524): exploración en cascada del catálogo completo del proveedor (`OpcionCatalogoExterno` = `{id, nombre}`), consumida por `ExploradorCatalogoCompleto.tsx` — deliberadamente sin un método que traiga el catálogo entero de golpe (un solo tipo de FMVB ya son ~275 grupos en 167 llamadas). `PabellonExternoDTO` (issue #509): pabellón del catálogo de club del proveedor (`{externalId, nombre, direccion, poblacion, codigoPostal}`) — fuera de la interfaz `CompetitionProvider` (no es un concepto de competición), expuesto por `obtenerPabellonesClubFMVB`/`obtenerPabellonesClubRFEVB` (mismo criterio que `obtenerEscudoFMVB`/`obtenerEscudoRFEVB`) y consumido por `app/admin/pabellones/SelectorDireccionFederacion.tsx`. Feature #750: `CampoConfiguracionOrganizador` y `camposConfiguracion` (opcional) en la interfaz — los datos del club que pide el organizador por temporada (FMVB: `clubId`; RFEVB: `clubId` + `gruposIds`; Manual/CSV, ninguno); la pantalla de Temporadas pinta un campo por cada uno sin conocer el proveedor. Feature #762: `escudoOrganizador` (opcional) — logo del organizador en `public/organizadores/`, el mismo para todos los clubes (no está en la base de datos ni es editable).
│   ├── competiciones/proveedores/LigaAdapter.ts # Adaptador de una liga organizada por el club (feature #833, analysis #826): lee las tablas `liga_*` (misma forma que tendrá la API de la #834). `camposConfiguracion` = «Id del club en la liga» (`ligaClubId`, `liga_clubes.id`); `listCompetitions` = participantes de ese club en las ediciones de la temporada (`external_id` = participante); `getFixtures`/`getResults` = partidos del participante desde su perspectiva (`external_id` = id de `liga_partidos`, `clubIdExterno` = id del participante, sin los `no_jugado`); `getStandings` = `obtenerClasificacionEdicion`. Accede con `conTransaccionSistema`.
│   ├── competiciones/derbisDeLiga.ts # `SQL_DERBI_CLAVE` y `sinDerbisRepetidos` (feature #833): un derbi de liga (dos equipos del club, mismo `external_id` en la competición de cada uno) se ve una sola vez en Partidos y Hoy.
│   ├── competiciones/proveedores/ManualAdapter.ts # Adaptador no-op (issue #358): catálogo vacío, sin sincronización — el admin sigue rellenando competiciones/partidos a mano (crearPartido), como hoy. Proveedor sembrado por defecto (migrations/1790013705627_357-modelo-datos-competiciones.sql).
│   ├── competiciones/proveedores/CSVAdapter.ts # Adaptador CSV (issue #358): construido con el texto ya subido por el admin, mismo patrón que app/api/importar-horarios/route.ts (parser/detección de separador duplicados aquí, esa ruta no está en su alcance). Una fila = un partido (getFixtures/getResults); sin listCompetitions/getStandings en este primer corte.
│   ├── competiciones/proveedores/RFEVBAdapter.ts # Adaptador contra la API de la Real Federación Española de Voleibol (issue #505) — segundo CompetitionProvider real, mismo backend/forma de payload que FMVBAdapter.ts (rfevb.fontventa.com, del mismo proveedor de software que intranet.fmvoley.com), confirmado contra la API real. Sin equivalente a getEquiposByClubDeVoley de FMVB: listCompetitions() se alimenta de los ids de grupo del organizador en la temporada (`gruposIds` de `temporada_organizadores`, mantenidos a mano en Temporadas › Organizadores; variable de entorno RFEVB_GRUPOS_IDS hasta la feature #751) en vez de descubrir los grupos del club. Feature #751: el constructor recibe el `ContextoOrganizador` (id del club e ids de grupo de la temporada), igual que FMVBAdapter; sin él, solo fallan los métodos que los necesitan (listCompetitions, getFixtures/getResults/getStandings, obtenerPabellonesClubRFEVB), con un error para el administrador que dice qué falta y en qué temporada (`datoClubOrganizador`). obtenerEscudoRFEVB() en el mismo fichero. buscarPorId() (issue #524, también en FMVBAdapter.ts): mismo getDatosGrupoCompeticion de listCompetitions() pero para un único grupoId ya localizado por el admin (vía la exploración en cascada, nunca un id escrito a mano) — un id inexistente responde 200 con los campos a null (sin marcar Error.HasError), no 404, comprobado contra la API real. listarTiposCatalogo()/listarCompeticionesDeTipo()/listarDivisionesDeCompeticion()/listarFasesDeDivision()/listarGruposDeFase() (issue #524, también en FMVBAdapter.ts): un nivel cada uno del mismo selector Tipo→Competición→División→Fase→Grupo que ya usa el buscador público de fmvoley.com/clasificaciones-y-resultados (getTiposCompeticion/getCompeticiones/getCompeticionesTemporada/getFasesCompeticion/getGruposCompeticion, endpoints confirmados leyendo el JS de esa página), mismo backend que FMVB. obtenerPabellonesClubRFEVB() (issue #509, también obtenerPabellonesClubFMVB() en FMVBAdapter.ts): pabellones del club vía equipos/getPabellonesClub — mismo backend/forma de respuesta, fuera de la interfaz CompetitionProvider igual que obtenerEscudoRFEVB().
│   ├── competiciones/partidosCompeticion.ts, obtenerPartidosCompeticion.ts # Feature #868: guardarPartidosCompeticion() (upsert de todos los partidos del grupo en `partidos_competicion` en cada sincronización, que borra los que el proveedor ya no devuelve y no toca nada con una respuesta vacía; corregirActaIrregularCompeticion) y obtenerPartidosCompeticion()/mapearPartidoCompeticion() (lectura, compartida con la vista web_publica_partidos_competicion). `CompetitionProvider.getCompetitionMatches?` lo implementan FMVBAdapter y RFEVBAdapter.
│   ├── partidos/resultadosCompeticion.ts # Feature #868: tipos PartidoCompeticion/ResultadosJornada/ResultadoRival y resultadosRestoJornada() / historialRival() (solo partidos anteriores al nuestro). Los usan la Server Action de la app y la web pública.
│   ├── partidos/actaLiga.ts          # Feature #877: tipo ActaLigaClub (acta de un partido de liga guardada en `partidos.acta_liga`; sin árbitro ni correcciones en la web pública). La rellena `LigaAdapter.getResults` (`ResultadoDTO.acta`) y la guarda `CompetitionService`.
│   ├── competiciones/actasPartidos.ts # Feature #860: obtenerActasPendientes() (pide `provider.obtenerActa` de los finalizados sin `acta_url`, solo si `proveedores_competicion.ofrece_acta`; un fallo no falla la sincronización) y guardarActas(). `CompetitionProvider.obtenerActa?` lo implementa FMVBAdapter (getPartido → `imagenActa`, `enlaceActaFMVB`); `adaptadorObtieneActas()` en construirAdaptador.ts.
│   ├── competiciones/proveedores/construirAdaptador.ts # Resuelve el CompetitionProvider a partir de proveedores_competicion.adaptador (issue #359: manual→ManualAdapter, fmvb→FMVBAdapter, rfevb→RFEVBAdapter desde la #505, liga→LigaAdapter desde la #833) — quién construye qué adaptador es responsabilidad del llamante (app/admin/temporadas/competicionesActions.ts), nunca de CompetitionService. csv lanza en vez de construir un ManualAdapter en silencio: no tiene fila de proveedor sembrada ni flujo de subida desde esta pantalla. También expone obtenerEscudoDelProveedor(proveedorCode, clubIdExterno) (issue #505), el mismo criterio de resolución por code pero para la función de escudo de cada adaptador — usado desde la techdebt #738 solo por lib/competiciones/escudosGuardados.ts (la primera descarga de cada club); `proveedorConEscudos(code)` dice si un proveedor tiene escudos. Y obtenerPabellonesDelProveedor(proveedorCode) (issue #509), mismo criterio para el catálogo de pabellones del club — manual/csv devuelven [] en vez de lanzar, usado por app/admin/pabellones/actions.ts::obtenerPabellonesExternos. Y camposConfiguracionDelAdaptador(adaptador) (feature #750): los `camposConfiguracion` del adaptador, `[]` para csv o uno desconocido. Y escudoOrganizadorDelAdaptador(adaptador) (feature #762): el `escudoOrganizador` del adaptador (`/organizadores/fmvb.png`, `/organizadores/rfevb.png`), `null` para manual/csv o uno desconocido. Feature #751: `construirAdaptador(adaptador, contexto?)` y `obtenerPabellonesDelProveedor(code, contexto)` reciben el `ContextoOrganizador` (datos del club del organizador en la temporada, lib/competiciones/contextoOrganizador.ts) que FMVB/RFEVB leían antes de variables de entorno; sin él (exploración del catálogo completo, `buscarPorId`, campos de configuración) solo fallan los métodos que necesitan el club.
│   ├── competiciones/obtenerClasificaciones.ts # Clasificación de una o varias competiciones enlazadas a una lista de equipoIds (issue #363) — compartida por el módulo Partidos (vía lib/partidos/obtenerClasificacionesPartidos.ts, feature #704), /deportista y /familia, mismo patrón que lib/calendario/obtenerSemanaEntrenamientos.ts. obtenerFilasClasificacion(client, competicionId): la de una sola competición, que ModalCompeticion pide al abrirse (feature #754, obtenerClasificacionCompeticionAction).
│   ├── competiciones/desgloseClasificacion.ts # Feature #742: columnas del desglose de la clasificación completa (ganados 3-0/3-1 y 3-2, perdidos 2-3 y 0-3/1-3, sets y puntos a favor y en contra) y su conversión a DesgloseClasificacion — compartida por obtenerClasificaciones.ts y lib/webPublica/obtenerDatosWebPublica.ts (módulo sin acceso a BD).
│   ├── competiciones/contextoOrganizador.ts # Feature #751: `contextoDeCompeticion(client, competicionId)` (temporada del equipo de la competición) y `contextoDeTemporada(client, temporadaId | null, proveedorId)` (una temporada o, con `null`, la activa — Pabellones) leen `temporada_organizadores` y devuelven el `ContextoOrganizador` con el que `construirAdaptador` construye FMVB/RFEVB (`configuracion: null` si el organizador no está habilitado en la temporada). `enlaceSiFaltanDatos(adaptador, contexto)`: `/admin/temporadas/<id>` si al organizador le faltan datos, para el «Ir a la temporada» (`EnlaceIrATemporada`) que acompaña al error en «Hoy en el club», Partidos y Pabellones. Lo usan las Server Actions de app/admin/temporadas/competicionesActions.ts, sincronizarCompeticionesActivas.ts y app/admin/pabellones/actions.ts.
│   ├── competiciones/proveedores/datoClubOrganizador.ts # Feature #751: `datoClubOrganizador(contexto, campo, organizador)`: valor de un campo de `camposConfiguracion` en el contexto del adaptador, o un error para el administrador («Configura «Id del club en FMVB» para la temporada 2025/2026 en Temporadas › Organizadores.», «FMVB no está habilitado como organizador de la temporada …») — sin variables de entorno ni detalles técnicos.
│   ├── competiciones/escudosGuardados.ts # Techdebt #738: escudos de las federaciones guardados en la app (bucket público `escudos` + tabla `escudos_clubes`, docs/DATABASE.md). `urlEscudoGuardado(enTransaccion, proveedor, clubIdExterno)` — URL pública del guardado o `null`; si falta, lo descarga una sola vez (`obtenerEscudoDelProveedor`), lo normaliza y lo sube (carga perezosa, la usa `/api/escudos`). `guardarEscudosQueFaltan(enTransaccion, proveedor, clubIds)` — los que falten de una competición, al sincronizarla (`CompetitionService`, nunca lanza). Sin refresco: un club sin escudo se reintenta pasados `DIAS_REINTENTO_SIN_ESCUDO` (7); un fallo de red no se registra. Concurrencia resuelta con `upsert` en Storage y `on conflict` en la tabla.
│   ├── competiciones/normalizarEscudo.ts # `normalizarEscudo()`: PNG de 128 px de lado como máximo (`sharp`) — extraída de `scripts/web-publica/generarDatos.ts` en la techdebt #738; la usan ese script (escudo del club) y `escudosGuardados.ts`.
│   ├── competiciones/escudoDelClubPropio.ts # escudoDelClubPropio(proveedorCode, clubIdExterno): URL de `/api/escudos/[proveedor]/[clubIdExterno]` del club propio — desde la feature #751 el llamante pasa el `clubId` del organizador en la temporada del equipo (`temporada_organizadores`), antes `FMVB_CLUB_ID`/`RFEVB_CLUB_ID` (`undefined` sin proveedor con escudo o sin ese dato, para caer en `clubes.escudo_url`) — extraída de obtenerMiEquipoDeportista en la issue #529 para compartirla con obtenerMisEquiposEntrenador.
│   ├── partidos/fechaPorConfirmar.ts # Feature #689: TEXTO_FECHA_POR_CONFIRMAR ("Fecha y hora por confirmar") para un partido con `partidos.fecha_por_confirmar` (sincronizado, aún sin programar por la federación) — en lugar de la hora; la fecha de su jornada se muestra igualmente (feature #743)
│   ├── partidos/casarPabellonClub.ts, ocupacionPartido.ts, useOcupacionPartido.ts # Feature #841: `casarPabellonClub()` casa el `lugar` de un partido sincronizado con un pabellón del club (nombre o dirección normalizados, sin empates); `ocupacionPartido.ts` guarda dónde juega un partido local (`guardarOcupacionEvento`: pabellón completo en `eventos.pabellon_id`, una cancha en `cancha_id`, varias en `evento_canchas`), la elección manual (`guardarOcupacionManual`, marca `partidos.canchas_manual`) y la asignación automática de la sincronización (`asignarPabellonPartidoSincronizado`, que no pisa lo manual); `useOcupacionPartido` es el estado del selector.
│   ├── partidos/lugarPartido.ts # Feature #634: textoLugarPartido ("Local · pabellón · cancha", o "Local · <lugar del proveedor>" en un local sincronizado sin cancha; de visitante el lugar tal cual) y enlaceMapsPartido ("Ver en Google Maps"), compartidos por todas las ventanas que muestran el lugar de un partido.
│   ├── partidos/obtenerClasificacionesPartidos.ts # Feature #704: clasificaciones de los equipos de la temporada activa — todos (Admin) o los que entrena (Entrenador) — con sus nombres, para el módulo Partidos.
│   ├── partidos/obtenerPartidosAdmin.ts # Feature #632 (feature #704: también obtenerPartidosEntrenador, mismos datos acotados a los partidos en los que puede entrar el entrenador, el criterio de /entrenador/partido/[id]): partidos de todos los equipos en un rango de días o de la temporada activa, para /admin/partidos (solo `gestionarDeportivo`). Elige los partidos del intervalo, añade el grupo de competición (etiquetaCompeticion o el texto libre partidos.competicion) y `resultadoSincronizable`, y toma el resto de datos de obtenerPartidosCalendarioPorIds (la misma consulta que el calendario de Deportista). Devuelve también los equipos para el filtro y la temporada activa. Feature #636: entrenador responsable de cada partido (`coalesce(entrenador_real_id, entrenador_id)`) y los entrenadores responsables de la temporada activa o del intervalo, para el filtro. Feature #755: en Admin, cada partido lleva `edicion` (entrenador asignado, cancha, competición libre) para «Gestionar partido»; ni Entrenador ni la web pública lo reciben.
│   ├── partidos/analisisRival.ts, posicionEquipo.ts, resultadoManual.ts # Feature #799: cálculo del análisis del rival (compartido app/web pública), texto de la posición al comenzar el partido («Equipo (3º) vs Rival (5º)») y validación del resultado manual. Sin imports de servidor.
│   ├── competiciones/filaRivalClasificacion.ts # Feature #799: regla única para localizar un equipo en la clasificación (nombre normalizado o id de club con un solo equipo) — posición guardada por CompetitionService, análisis y asterisco de resultados manuales (marcarResultadosManuales).
│   ├── partidos/gestionPartidos.ts # Feature #755: tipos de la gestión de partidos de Admin (PartidoEditable, EquipoOpcion/EntrenadorOpcion/PabellonOpcion, AccionesGestionPartidos — las Server Actions de app/admin/temporadas/actions.ts que llegan por props —, OpcionesGestionPartidos) y textoFechaPartido (antes fechaTexto de PartidosDeTemporada). Sin imports de servidor: lo usa PartidosExplorer.
│   ├── partidos/obtenerOpcionesGestionPartidos.ts # Feature #755: opciones de «Nuevo partido»/«Gestionar partido» (equipos de la temporada activa y abierta con su entrenador principal, entrenadores activos, pabellones con canchas), solo `gestionarDeportivo`. Consultas que antes hacía /admin/temporadas/[id] para PartidosDeTemporada.
│   ├── temporadas/datosTemporada.ts # Feature #749: TemporadaResumen, formatoFechaSolo (dd/mm/aaaa sin pasar por Date), estadoTemporada y validarDatosTemporada (errores por campo: obligatorios, fin no anterior al inicio) — la usan el formulario de alta, la tarjeta de datos generales y crearTemporada/actualizarTemporada en servidor.
│   ├── temporadas/obtenerTemporadas.ts # Feature #749: todas las temporadas (de la más reciente a la más antigua) para el selector de Temporadas.
│   ├── competiciones/actualizarPartidosJugados.ts # Feature #601: actualización automática del resultado de cada partido sincronizado, sin sesión (`conTransaccionSistema`). Partido pendiente = sincronizado, ni finalizado/cancelado/aplazado, con hora programada, competición de proveedor real y activo, temporada abierta y competición vigente, empezado hace entre 120 min y 24 h. El intento que le toca es el último vencido de `INTENTOS_MINUTOS` (120/150/180) y está hecho si su competición se sincronizó después por cualquier vía (`historial_sincronizaciones_competicion`); si no, sincroniza la competición (una vez aunque tenga varios partidos, con `sincronizarFilas` de sincronizarCompeticionesActivas.ts). Después crea la alerta «Partido sin resultado» (`partido_sin_resultado`) de los que siguen sin finalizar tras el intento de los 180 min, una por partido. La invoca app/api/actualizar-partidos-jugados/route.ts.
│   ├── competiciones/reglasCompeticion.ts # Feature #764: modalidad (pista/playa), sets por partido (5/3/null = sin número fijo) y fecha de fin de una competición — opciones y validación (errorReglasCompeticion, mismas reglas que los CHECK), setsParaGanar (acta irregular), competicionTerminada (fecha de fin inclusiva, hora del club) y sqlCompeticionVigente (misma condición en SQL para el cron, «Actualizar todo» y el flag «Actualizar resultado»).
│   ├── temporadas/competicionesDeTemporada.ts # Feature #754: tipos y utilidades de las competiciones de una temporada (importable desde cliente: sin pg), organizadores habilitados para el alta (obtenerProveedoresDeTemporada), catálogo cacheado, recuento por estado_sync, agrupación por competición (organizador + external_id), filtros del listado y mensajeErrorSincronizacion (último error sin URLs, recortado). Tipos CompeticionRow/ProveedorOpcion/CatalogoOpcion, antes en CompeticionesDeTemporada.tsx. Feature #764: CompeticionRow lleva modalidad/setsPorPartido/fechaFin/terminada, y esSincronizable excluye las terminadas. Feature #762: CompeticionRow y GrupoCompeticion llevan proveedorEscudo (logo del adaptador, escudoOrganizadorDelAdaptador).
│   ├── temporadas/obtenerCompeticionesDeTemporada.ts # Bugfix #849: obtenerCompeticionesDeTemporada, solo servidor (usa construirAdaptador → pg); apartada para que ningún componente de cliente lo arrastre (guard: tests/lib/clienteSinBaseDeDatos.test.ts)
│   ├── temporadas/equiposDeTemporada.ts # Feature #753: equipos de una temporada con entrenadores y competiciones (obtenerEquiposDeTemporada), recuento con/sin competición, orden por categoría de «Equipos destacados» y filtros del listado.
│   ├── temporadas/organizadoresTemporada.ts # Feature #750: tipos del bloque «Organizadores» (OrganizadorCatalogo, OrganizadorSeleccionado, ConfiguracionOrganizador) y validarConfiguracionOrganizador (obligatorios, solo dígitos, listas por comas sin vacíos ni repetidos, solo las claves que declara el adaptador), faltanDatosOrganizador, resumenConfiguracionOrganizador y mismaConfiguracion. Sin dependencias de servidor: lo usan la pantalla y las Server Actions.
│   ├── temporadas/organizadoresDeTemporada.ts # Feature #750: obtenerCatalogoOrganizadores (proveedores activos con los campos y, desde la #762, el logo de su adaptador, federaciones primero), obtenerOrganizadoresDeTemporada (con nº de competiciones en la temporada), obtenerPropuestaOrganizadores (los de la temporada más reciente por fecha de inicio) y guardarOrganizadoresDeTemporada (valida por adaptador salvo lo que no cambia, rechaza quitar uno con competiciones, borra y hace upsert en temporada_organizadores). Permiso y temporada cerrada los comprueba el llamante.
│   ├── partidos/jornadaPartidos.ts # Feature #807: jornadas de unos partidos en orden numérico, jornada actual (la del próximo partido pendiente desde hoy o la última) y jornadas vecinas del selector ‹ Jornada N ›. Funciones puras.
│   ├── partidos/eventoCalendario.ts # Feature #807: «Guardar en calendario» — puedeGuardarEnCalendario(), evento de un partido («Voleibol: local vs visitante», 2 h, lugar; descripción con club, competición y jornada), enlaces de Google Calendar y Outlook y fichero .ics. Sin servidor (vale en la web pública).
│   ├── partidos/intervaloPartidos.ts # Feature #632: resolverIntervaloPartidos() pasa `?intervalo=jornada|semana|mes|temporada&inicio=` a fechas (Jornada, feature #807, carga como Temporada toda la temporada); rangoDelIntervalo/navegacionDelIntervalo/claveIntervalo para las tres páginas; cookie `partidos_intervalo` con el último periodo elegido (intervaloPreferido, leer/guardar en el navegador). (lunes-domingo o día 1-último día, con inicio anterior/siguiente); sin `intervalo` o con uno no válido, `INTERVALO_POR_DEFECTO` (el mes, feature #758), más el texto del selector y el catálogo de órdenes. Funciones puras.
│   ├── partidos/puedeActualizarResultadoPartido.ts # Issue #620, extraída en la feature #632: condición de "Actualizar resultado" (ya empezado, de cualquier día desde la #632, ni finalizado ni cancelado, competición sincronizable), compartida por BloqueHoyEnElClub y /admin/partidos. actualizarResultadoPartidoAction la vuelve a comprobar en servidor.
│   ├── competiciones/etiquetaCompeticion.ts # etiquetaCompeticion(): nombre si lo hay (proveedor "Manual"), si no categoría/género/división/grupo, con tipoCompeticion antepuesto cuando lo hay (issue #513, p. ej. "Copa CAM · ...") — extraída de CompeticionesDeTemporada.tsx (issue #363, componente retirado en la #754) para poder reutilizarla desde lib/ sin que ese módulo importe de app/.
│   ├── calendario/construirSemanaCuadrante.ts # Techdebt #412: motor de datos compartido por las 3 implementaciones paralelas que armaban "la semana con overlay de estado real" (app/admin/cuadrante, app/entrenador/cuadrante, lib/calendario/obtenerSemanaEntrenamientos.ts) — query de horarios_planificados+ocurrencias_canceladas+sesiones materializadas (con el filtro de visibilidad que replica a mano la RLS de "sesiones" solo cuando lo pide entrenador), resolución de nombres de entrenador vía nombres_usuarios(), y el builder de entradas recurrentes de un día (hueco-libre/objetivo de pareja fusionada solo cuando `paraAcciones` — solo entrenador). Lo que NO se unificó a propósito, por divergir de verdad: origen de los puntuales, partidos, filtros de pabellón/cancha/entrenador y el montaje de TrainingCard/StatusBadge (cada pantalla monta el suyo). Desde la techdebt #697 exporta también los tipos de fila y de entrada que comparten sus consumidores (`HorarioSemana`, `OcurrenciaCancelada`, `SesionMaterializada`, `EntradaRecurrente`/`EntradaRecurrenteConAcciones` — una firma por `paraAcciones` —, `FilaPuntualCuadrante` de la RPC `cuadrante_entrenamientos_puntuales()`, `FilaPartidoCuadrante` y `CanchaCuadrante` de los dos cuadrantes): el motor de la semana y sus 4 consumidores no usan `any`. Desde la bugfix #700 exporta también `mapaSesionesPorOcurrencia()`, la clave `${horarioId}_${fecha}` con la que `entradasRecurrentesDelDia()` empareja cada ocurrencia con su sesión materializada — el día en Europe/Madrid, no en UTC — para que sus 5 consumidores no la repitan.
│   ├── calendario/obtenerSemanaEntrenamientos.ts # Semana de solo lectura (sin acciones) para /deportista/calendario y /familia/calendario, sobre construirSemanaCuadrante.ts — devuelve datos puros (sin JSX, techdebt #412): el Server Component que llama monta TrainingCard/StatusBadge con esos datos como props. Desde la feature #694 incluye los partidos de los equipos y los de las convocatorias puntuales de `personasConvocadas` (feature #630), con la composición del Cuadrante; sin los de fecha por confirmar.
│   ├── calendario/obtenerEventosSemanaEquipos.ts # Issue #533: núcleo de consultas de "Mi semana" (lunes-domingo, entrenamientos recurrentes/puntuales + partidos de una lista de equipoIds, pasados y cancelados incluidos), extraído de lib/deportista/obtenerMiSemanaDeportista.ts para compartirlo con lib/entrenador/obtenerMiSemanaEntrenador.ts. Cada llamador decide qué hace con los eventos de cada día (Deportista elige uno por tipo; Entrenador los lista todos).
│   ├── csv.ts                 # Lectura de CSV compartida por las importaciones de Administración (feature #637): parsearCSV/detectarSeparador (antes inline en app/api/importar-horarios/route.ts), leerCSV (quita el BOM + detecta ";"/",") y descargarCSV (plantilla con BOM y CRLF, en el navegador). CSVAdapter de competiciones mantiene su propia copia (fuera de alcance).
│   ├── comparticionHorarios.ts # Feature #827: parejaCompartible() (horario de otro equipo en la misma cancha y franja exacta, con el que se puede compartir entrenamiento) y canchaConPareja() («Cancha 1 · con ADULTOS 2»). Puro; lo usan la ficha de equipo, la importación CSV, los cuadrantes, el Inicio del entrenador.
│   ├── decisionComparticionHorarios.ts # Feature #827: useDecisionComparticion(), pregunta «¿Entrenan juntos?» (ModalCompartirEntrenamiento) con el patrón de promesa de useDecisionFusionHorarios.
│   ├── db/comparticionHorarios.ts # Feature #827: actualizarComparticionHorario() — escribe horarios_planificados.compartido_con_id en ambos sentidos, revalidando la pareja en el servidor y liberando la anterior.
│   ├── db/equipoDeportistas.ts # Feature #637: reemplazarPosicionesDeportista() (usada por guardarDorsalYPosicionesDeportista de la ficha de equipo) y darDeAltaEnEquipo() (alta + dorsal + posiciones en la transacción de quien llama, usada por la importación de deportistas).
│   ├── deportista/altaDeportista.ts # Feature #637: validarAltaDeportista() (pura) e insertarDeportista(client) (persona + rol + cuenta, sin invitación), extraídas de POST /api/deportistas para compartirlas con POST /api/importar-deportistas.
│   ├── deportista/importarDeportistas.ts # Feature #637: columnas (desde la #144, nombre;apellido1;apellido2 y crear_cuenta en vez de usuario) y plantilla del CSV de deportistas, interpretarPosicion() (código, etiqueta o forma femenina, sin tildes) e interpretarFilaDeportista() — lo que no toca la base de datos.
│   ├── deportista/obtenerFichaDeportista.ts # Ficha mínima del deportista (issue #250): datos propios + equipos con alta activa (equipo_deportistas, issue #249). Consumida hoy por app/deportista/page.tsx.
│   ├── deportista/         # Capa de datos del dashboard del deportista (issue #432, épica #430). Consumida por components/deportista/ProximoEntrenamientoCard (issue #435) y ProximoPartidoCard (issue #436). Nomenclatura "deportista" unificada en todo el repo por la techdebt #453 (antes solo esta carpeta usaba "deportista" mientras el resto seguía en "jugador").
│   │   ├── obtenerProximoEntrenamientoDeportista.ts # Próximo entrenamiento no cancelado de cualquiera de los equipos del deportista, en una ventana de 6 semanas: combina los helpers de lib/calendario/construirSemanaCuadrante.ts (horarios recurrentes) con una lectura directa de sesiones/eventos por equipo_id para los puntuales — no reutiliza la RPC cuadrante_entrenamientos_puntuales() porque esa función no devuelve equipo_id (ver nota en el propio archivo; posible bug ya existente en lib/calendario/obtenerSemanaEntrenamientos.ts, sin corregir aquí por ser de otro tipo de rama). Devuelve también `eventoId` (issue #435/#458): `null` si el horario recurrente todavía no está materializado — no hay fila en `eventos` hasta que el entrenador visita su Inicio ese mismo día; y `horarioPlanificadoId` (issue #540, `null` para un puntual) para poder materializarlo bajo demanda al confirmar asistencia.
│   │   ├── obtenerProximoPartidoDeportista.ts # Próximo partido no cancelado/finalizado por equipo_id — mismo criterio de consulta que app/entrenador/partido/page.tsx (allí es por entrenador_id). `eventoId` nunca es null (partidos.evento_id es NOT NULL). Devuelve también tipoLiga/categoria del equipo y competicionGrupo (competiciones.grupo vía partidos.competicion_id, null en partidos manuales) para ProximoPartidoCard (issue #436); desde la issue #460 también `origen`/`clubIdExterno`/`rivalClubIdExterno` (escudos reales, solo en `origen = 'sincronizado'`); desde la issue #488 también `jornada` (partidos.jornada); desde la issue #505 también `proveedorCode` (proveedores_competicion.code de la competición enlazada, vía join con esa tabla — null sin competición enlazada) para construir `/api/escudos/[proveedor]/[clubIdExterno]` — mismos campos que obtenerCalendarioPartidosDeportista.ts y obtenerMiSemanaDeportista.ts añaden a sus propias consultas de `partidos`, al compartir el tipo `ProximoPartidoDeportista`.
│   │   ├── obtenerCalendarioPartidosDeportista.ts # Calendario completo (pasados+futuros) de partidos de los equipos del deportista. Ampliada en la issue #444 con los mismos campos que obtenerProximoPartidoDeportista (eventoId, tipoLiga, categoria, competicionGrupo, direccion/pabellonDireccion, respuestaActual) + setsFavor/setsContra, para components/deportista/CalendarioPartidosCard. Desde la issue #615 exporta también `obtenerPartidosCalendarioPorIds(client, partidoIds, usuarioId)` (misma consulta, por id de partido y dentro de una transacción ya abierta), que usa lib/resumen/obtenerAgendaHoy.ts para el resultado/detalle de los partidos de "Hoy en el club".
│   │   ├── obtenerMensajeEntrenadorDeportista.ts # Mensaje vigente más reciente de mensajes_equipo (issue #431) para los equipos del deportista — primer consumidor real de esa tabla.
│   │   ├── convocatoria.ts # Feature #546: tipo EstadoConvocatoria y sqlEstadoConvocatoria(persona) — expresión SQL compartida que calcula en_convocatoria/fuera_convocatoria/NULL (sin convocatoria o quien mira no es deportista del equipo ni convocada) para el campo `convocatoria` de ProximoPartidoDeportista (próximo partido, calendario, Mi semana). Feature #630: sqlConvocadaEnPartido(persona) — condición que suman (`or`) las consultas de partidos de Deportista/Familia para incluir los de otros equipos a los que la han convocado (en obtenerCalendarioPartidosDeportista y obtenerEventosSemanaEquipos, opcional porque Entrenador las reutiliza).
│   │   ├── registrarRespuestaAsistenciaDeportista.ts # Alta/actualización de la respuesta de asistencia a un evento (asistencias_evento, issue #431) en un único upsert sobre su unicidad (evento_id, deportista_id) — primer consumidor real de esa tabla. RLS deny-all: la comprobación de que el evento pertenece a un equipo con alta activa del llamante vive aquí, en código. Desde la issue #540, acepta también `horarioPlanificadoId`+`fecha` en vez de `eventoId`: comprueba la pertenencia al equipo del horario, materializa la ocurrencia (`lib/generarSesiones.ts#materializarOcurrencia`, mismo `client`/transacción) y sigue con el flujo normal — rechaza si la ocurrencia ya está cancelada. Feature #580: `personaDeportistaId` opcional — el llamante responde por esa persona si es él mismo o un hijo de su familia (familia_tutores → familiares_deportista); la pertenencia al equipo se comprueba sobre esa persona y `respondido_por` guarda la cuenta del llamante. Feature #546: rechaza la respuesta a un partido con convocatoria si esa persona no está convocada. Feature #630: también autoriza a quien está convocada puntualmente desde otro equipo.
│   │   ├── obtenerMiEquipoDeportista.ts # Datos de "Mi equipo" (issue #441): equipo (categoría/género/tipo de liga, grupo vía competiciones.equipo_id, escudo del club — no hay escudo por equipo, vía `/api/escudos/[proveedor]/[clubIdExterno]` con el id del club del proveedor de la competición enlazada en la temporada del equipo (`temporada_organizadores`, feature #751; antes `FMVB_CLUB_ID`/`RFEVB_CLUB_ID`) si está configurado, si no `clubes.escudo_url` como respaldo manual — issue #479, generalizado a más de un proveedor en la #505: ya no basta con que la variable de entorno exista, tiene que ser la del proveedor real de la competición de este equipo), jugadores con alta activa (ordenados por dorsal, con posiciones combinadas y `esYo`) y cuerpo técnico (entrenador_principal_id/entrenador_secundario_id). Con varios equipos activos a la vez, toma el primero de `equipoIds`.
│   │   └── obtenerDashboardDeportista.ts # Orquestador único del dashboard (ficha + próximo entrenamiento/partido + clasificación + mensaje del entrenador + mi equipo, en paralelo) — mismo patrón Promise.all que app/admin/page.tsx (Resumen, issue #385).
│   ├── entrenador/         # Capa de datos del dashboard del entrenador (issue #508, épica #506). Mismo criterio "sin JSX" que lib/deportista/ — el renderizado pertenece a las features de interfaz de la propia épica (#525-#535).
│   │   ├── gestionarMensajeEquipo.ts # obtenerEquiposEntrenador() ({id, nombre} donde es principal o secundario — usada por el selector de equipo del formulario de comunicado, app/entrenador/mensaje/); obtenerMensajeVigenteEquipo()/guardarMensajeEquipo() (issue #440, evolucionado a N:M equipo↔mensaje en la #507): alta/edición del comunicado vigente de un equipo (mensajes_equipo + mensajes_equipo_destinatarios), sin histórico — ver docs/DATABASE.md. Desde la issue #527: guardarMensajeEquipos() (uno o varios equipos destinatarios; guardarMensajeEquipo() es su caso de un único equipo) y obtenerComunicadosVigentesEntrenador() (comunicados vigentes de todos sus equipos con sus equipoIds, del más reciente al más antiguo), consumidas por components/entrenador/MensajeEntrenadorEditable vía app/entrenador/mensaje/actions.ts.
│   │   ├── limiteMensaje.ts # LIMITE_CONTENIDO_MENSAJE (300, issue #527) — módulo aparte para que el componente cliente lo importe sin arrastrar `pg` al bundle.
│   │   ├── obtenerEventosHoyEntrenador.ts # Entrenamientos y partidos de hoy del entrenador (`getTodayEvents`): sesiones propias (asegurarSesionesDeHoy, sin tocar — ya materializaba lo que faltara antes de esta issue), partidos de hoy (partidos.entrenador_id) y sesiones de hoy "como segundo entrenador" (equipos donde es entrenador_secundario_id, excluidas las ya presentes en sesiones) — bundle único que reemplazó las tres consultas que antes vivían inline en app/entrenador/page.tsx, ahora su único consumidor. El filtrado de "mostrar todas/ocultar finalizados" sigue siendo de la página. Feature #599: a los partidos visitantes les añade `detalle` (obtenerPartidosCalendarioPorIds) y a todos `entrena_equipo` (convocatoria).
│   │   ├── convocatoriaPartido.ts # Feature #546: obtenerConvocatoriaPartidoEntrenador(usuarioId, partidoId) (roster activo con casilla — sin convocatoria, marcadas las que ya confirmaron — y respuesta; desde la #630 también `otrosEquipos`, las ya convocadas de otros equipos), obtenerConvocablesOtrosEquipos(usuarioId, partidoId) (feature #630: deportistas de otros equipos que cumplen esConvocableEnPartido, con equipo, categoría y aviso de solape con un partido/entrenamiento de su equipo) y guardarConvocatoriaPartido(usuarioId, partidoId, personaIds) (acepta a las de otros equipos solo si son convocables, comprobado en servidor) (sustituye la lista de convocatorias_partido, marca partidos.convocatoria_generada_en y borra las respuestas de quien queda fuera, en una transacción). Solo entrenador principal o segundo del equipo; guardar, solo en partidos futuros no cancelados/finalizados. Vía app/entrenador/actions.ts (cargarConvocatoriaPartido/cargarConvocablesOtrosEquipos/guardarConvocatoriaPartidoEntrenador).
│   │   ├── convocablesOtrosEquipos.ts # Feature #630: esConvocableEnPartido(equipoPartido, equipoDeportista) — reglas puras de la convocatoria puntual entre equipos (mismo organizador, categoría estrictamente inferior según CATEGORIAS, mismo género con la excepción de mixto).
│   │   ├── obtenerAsistenciaEventoEntrenador.ts # obtenerAsistenciaEventoEntrenador(usuarioId, eventoId) (issue #530): roster activo del equipo del evento con su respuesta (confirmado/rechazado/pendiente si no hay fila) y motivo — mismo criterio que obtenerResumenAsistenciaEntrenador. Feature #546: en un partido con convocatoria, solo las convocadas. null si el evento no es de un equipo suyo (principal o secundario) o el id no es un uuid: asistencias_evento es RLS deny-all, esta comprobación es la barrera real. Detalle de AsistenciaEquipoEntrenador vía app/entrenador/actions.ts.
│   │   ├── obtenerMisEquiposEntrenador.ts # getCoachTeams(): equipos donde es principal o secundario, con categoría/género/tipo de liga y tamaño del roster activo (equipo_deportistas.fecha_baja is null) — distinta de obtenerEquiposEntrenador() (gestionarMensajeEquipo.ts) para no ensanchar el tipo de retorno de esa, ya con llamantes propios. Desde la issue #529 también grupo y escudoUrl (mismo criterio que obtenerMiEquipoDeportista, vía lib/competiciones/escudoDelClubPropio.ts), y obtenerDetalleEquipoEntrenador(usuarioId, equipoId): comprueba que el equipo es suyo (principal o secundario; null si no, o si el id no es un uuid) y delega en obtenerMiEquipoDeportista con personaId null — detalle de MisEquiposEntrenador vía app/entrenador/actions.ts.
│   │   ├── obtenerMiSemanaEntrenador.ts # obtenerMiSemanaEntrenador(equipoIds, inicioSemana) (issue #533): los 7 días de la semana con todos los entrenamientos y partidos de los equipos del entrenador, por hora, con `cancelado` marcado — sobre lib/calendario/obtenerEventosSemanaEquipos.ts. La semana actual va en obtenerDashboardEntrenador; las demás, vía cargarMiSemanaEntrenador (app/entrenador/actions.ts). Bugfix #618: también la usa lib/resumen/obtenerResumenSemanal.ts con todos los equipos del club.
│   │   ├── obtenerResumenAsistenciaEntrenador.ts # getAttendanceSummary(equipoIds): confirmadas/no asisten/pendientes de los eventos de hoy (no cancelados) de los equipos indicados, agregado y por evento. asistencias_evento no siembra fila 'pendiente' al crear el evento (issue #431/#432) — "pendientes" se calcula como roster activo del equipo menos quienes ya tienen fila de respuesta para ese evento. Feature #546: en un partido con convocatoria, el roster es el de las convocadas. Feature #630: las respuestas solo cuentan si son de la plantilla del equipo (una convocada de otro equipo responde, pero no cuenta).
│   │   └── obtenerDashboardEntrenador.ts # getCoachDashboard(): orquestador único (equipos + eventos de hoy + resumen de asistencia + clasificaciones (obtenerClasificaciones, reutilizada tal cual) + resultados (obtenerResultados, issue #531, pestaña "Resultados" del detalle de ClasificacionEntrenador) + calendario de partidos de todos sus equipos (obtenerCalendarioPartidosDeportista reutilizada tal cual desde la issue #532 — sustituyó a obtenerProximosPartidosEntrenador de la #508, que solo traía los 2 próximos sin los campos del detalle; respuestaActual siempre null para un entrenador) + la semana actual de "Mi semana" (obtenerMiSemanaEntrenador, issue #533), en paralelo tras resolver equipoIds) — mismo patrón Promise.all que obtenerDashboardDeportista. El comunicado (obtenerMensajeVigenteEquipo/guardarMensajeEquipo) queda fuera del bundle por ser por-equipo y depender del selector de la propia pantalla, igual que "Mi equipo"/"Mi semana" quedan fuera del dashboard del deportista.
│   ├── mapas/enlaceComoLlegar.ts # enlaceComoLlegar(): URL de búsqueda de Google Maps a partir de la dirección guardada del pabellón, con el nombre como respaldo (issue #435, botón "Cómo llegar"). `pabellones` no tiene coordenadas propias, solo `direccion`. Issue #438: también partidos de visitante (`partidos.direccion`). Issue #534: también en la cabecera de `/entrenador/sesion/[id]` (prop `enlaceComoLlegar` de TrainingSessionHeader); `/entrenador/partido/[id]` lo muestra desde la feature #587 como "Ver en Google Maps" de CabeceraDetallePartido.
│   ├── partidos/            # Feature #587 (entrenador responsable de un partido): conflictosPartido.ts recoge las incidencias de solape de partidos que los triggers de BD abren/resuelven en la transacción (por now()) y envía los emails tras el COMMIT (notificarIncidencia/notificarConflictoResuelto); entrenadorPorDefecto.ts prellena "Entrenador" con el principal del equipo en FormularioPartido/ModalPartido.
│   └── db/                    # Infraestructura del driver PostgreSQL: pool de conexiones (rol app_voleibol, sujeto a RLS — feature #583) y transacciones: conTransaccion(fn, usuarioId) para un usuario con sesión, conTransaccionSistema(fn) para procesos sin usuario.
├── migrations/                 # Migraciones gestionadas mediante node-pg-migrate.
├── scripts/club/               # Feature #785: un entorno por club (`.env.local.<club>`, plantilla `.env.club.example`). entornoClub.ts lee el fichero del club y comprueba que NEXT_PUBLIC_SUPABASE_URL, DATABASE_URL y DATABASE_URL_APP son del mismo proyecto Supabase (y que la app no conecta como dueño); dev.ts (`npm run dev:club`, next dev con las variables del club y vacías las de `.env.local` que el club no define), migrar.ts (`migrate:club`, `migrate:clubes -- --dry-run`) esquemaInicial.ts (`esquema:club`, esquema en la base vacía de un club nuevo) e instalar.ts + instalarClub.ts (`club:instalar`, feature #786: datos del club y del responsable, política de privacidad v1 y primer administrador con contraseña temporal; la lógica en instalarClub.ts, sin consola, para poder testearla). publicarWebPublica.ts + webPublica.ts (`web-publica:clubes`, feature #793: valida WEB_PUBLICA_SLUG/WEB_PUBLICA_DATABASE_URL de todos los clubes, resume lo que se publicaría leyendo con el rol web_publica y, con `--subir`, reescribe el secreto WEB_PUBLICA_CLUBES con gh y lanza el workflow con «estructura»). Ver docs/CI.md, "Un entorno por club" e "Instalar un club nuevo".
├── lib/design/useHrefActivo.ts # Hook `usePathname()` + "href más específico que encaje" — issue #228, extraído de TopTabs para que TopTabs y BottomNav compartan la misma lógica de ruta activa (docs/DESIGN.md §21) sin duplicarla. Único archivo real en lib/design/ (techdebt #405: colors.ts/radius.ts/spacing.ts/typography.ts se eliminaron por no tener consumidores — la fuente única de verdad de los tokens es @theme en app/globals.css, documentada en docs/DESIGN.md §2).
├── components/ui/               # Librería de componentes del Design System V2 (AppHeader, TopTabs, BottomNav, PageHeader, PrimaryButton, SecondaryButton, StatusBadge, FormField, WeekSelector, TrainingCard, WeekGridDesktop, WeekGrid, WeekGridMobile, DiaColumnaCuadrante, Modal, ActionRow, CounterField, TrainingSessionHeader, VolleyballIcon, AdminPageHeader, SegmentTabs, FilterBar, DataTable) — épica #72 (issues #96, #203, #219, #224, #228) y épica #24 (issue #276, que construyó AdminPageHeader/SegmentTabs/FilterBar/DataTable antes de lo previsto en la Fase 4.5 de la épica #72). Presentacionales, sin lógica de negocio; usados desde las 4 pantallas de autenticación desde la issue #202 (Fase 4.1), desde la issue #203 (Fase 4.2) en app/entrenador/layout.tsx/app/admin/layout.tsx y las 3 pantallas de cuadrante, y desde la issue #276 en app/admin/personas — el resto de app/admin y app/entrenador sigue sin migrar (llega con el resto de las Fases 4.x de la épica #72).
├── components/ui/BottomNav.tsx # Navegación inferior fija de móvil (issue #228, docs/DESIGN.md §21) — sustituye a TopTabs por debajo de md en Entrenador; mismas rutas, etiqueta corta e icono por acceso (Home/CalendarDays/Zap/TriangleAlert). Usa lib/design/useHrefActivo.ts, igual que TopTabs.
├── components/ui/TrainingSessionHeader.tsx # Cabecera de la pantalla de sesión (issue #224) — distinta de TrainingCard (exclusiva de la lista de Hoy): balón + equipo a gran tamaño, sin eje horario ni ChevronRight. Issue #534: prop opcional `enlaceComoLlegar` → botón outline "Cómo llegar" al pie (oculto si está cancelada). VolleyballIcon.tsx es SVG propio (geometría calcada de public/Mocks/BalonVoley.svg, `fill="currentColor"`) porque lucide-react no tiene icono de balón de voleibol.
├── components/partidos/PartidosExplorer.tsx # Cliente: módulo Partidos de Admin (feature #632, movido aquí desde app/admin/partidos/), Entrenador (feature #704, prop `modo`) y web pública (feature #728, `modo="publico"`: sin filtro Entrenador ni "Actualizar resultado", pendiente → detalle de solo lectura; "Actualizar resultado" llega por la prop `actualizarResultado`, no importada, para permitir la exportación estática): FilterBar con intervalo (Jornada/Semana/Mes/Temporada + ‹ Hoy ›; Mes por defecto, `INTERVALO_POR_DEFECTO`, feature #758; Jornada con ‹ Jornada N › en el navegador y el último periodo guardado en cookie, feature #807) y filtros Equipo/Jornada/Sede (+Entrenador en Admin) en la URL, lista de FilaPartidoModulo (todos juntos, por fecha, tandas de 30) y PanelClasificacionPartidos a la derecha. Feature #758: si los filtros ocultan todos los partidos del intervalo, EmptyState "Demasiados filtros" con "Quitar filtros". Disputado → DetallePartidoJugadoModal; pendiente → /entrenador/partido/[id] (Entrenador) o DetalleProximoPartidoModal (Admin); "Actualizar resultado" solo en Admin. Feature #755 (Admin): prop `gestion` (acciones + opciones) — «Gestionar partido» en el `pie` del detalle abre ModalPartido. Feature #807: casilla «Ocultar partidos jugados» (marcada al entrar, `?jugados=mostrar` al desmarcarla) y GuardarEnCalendario en las filas y el detalle de los partidos pendientes.
├── components/patrocinadores/CarruselPatrocinadores.tsx # Cliente, feature #813: logotipos de los patrocinadores activos — cuántos a la vez según el ancho del contenedor (ResizeObserver, hasta 4; 2 por debajo de sm), fila estática si caben todos y si no carrusel por grupos (5 s, translateX en caja overflow-hidden, puntos, pausa con ratón/foco, se detiene al elegir grupo o tocar, deslizar con el dedo cambia de grupo, sin avance con prefers-reduced-motion, grupos ocultos `inert`). Prop `variante` (feature #815): `login` (por defecto: hasta 4, 2 en móvil, 56/80 px de alto) o `pie` (hasta 8, 3 en móvil, 40/48 px y 32 px con poca altura de pantalla) — medidas en VARIANTES_CARRUSEL.
├── components/patrocinadores/PatrocinadoresLogin.tsx # Servidor, feature #813: obtenerPatrocinadoresAMostrar() (feature #819; con `connection()`: /login pasa a ser dinámica) → CarruselPatrocinadores bajo el formulario de /login, en su propio Suspense; sin activos o con error, null (el error se registra, el login no depende de él). Solo pasa al cliente id, nombre, logotipo, web y destino.
├── components/patrocinadores/PatrocinadoresPie.tsx # Servidor, feature #815: obtenerPatrocinadoresAMostrar() (feature #819) → FranjaPatrocinadores (línea border-line + CarruselPatrocinadores variante="pie"; extraída en el bugfix #823 y reutilizada tal cual por WebPublicaClub) al final del contenido; lo pasan los layouts de admin/entrenador/deportista/familia en `patrocinadores` de AppLayout dentro de su propio Suspense. Sin activos o con error, null (ni la línea; se registra). Solo pasa al cliente id, nombre, logotipo, web y destino.
├── components/patrocinadores/PatrocinadoresCabecera.tsx # Servidor, feature #814: obtenerPatrocinadoresAMostrar() (feature #819) → BotonPatrocinadores; lo pasan los layouts de admin/entrenador/deportista/familia en `acciones` de AppLayout dentro de su propio Suspense. Sin activos o con error, null (se registra). No pasa al cliente `activo` ni `orden`.
├── components/patrocinadores/BotonPatrocinadores.tsx # Cliente, feature #814: «Patrocinadores» de AppHeader (Handshake + rótulo, a la izquierda de MenuUsuario) y su Modal con los patrocinadores activos — logotipo (enlace según destinoLogo), nombre, descripción y LineasContactoPatrocinador con enlace; foco al título al abrir y de vuelta al botón al cerrar.
├── components/patrocinadores/LineasContactoPatrocinador.tsx # Feature #814: líneas de contacto con icono (dirección, persona, teléfono, email, web), extraídas de PestanaPatrocinadores (#812); con `conEnlace`, la de la acción de contacto es el enlace (enlaceContactoPatrocinador(): web en pestaña nueva, mailto: o tel:).
├── components/patrocinadores/LogoPatrocinador.tsx # Cliente, feature #816: logotipo de un patrocinador; si el archivo no carga (onError, o ya fallido antes de hidratarse), un texto en su lugar — el nombre en CarruselPatrocinadores y BotonPatrocinadores, «Logotipo no disponible» en PestanaPatrocinadores. Mismo patrón que EscudoEquipo.
├── components/partidos/GuardarEnCalendario.tsx # Cliente, feature #807: «Guardar en calendario» (botón del detalle o icono CalendarPlus de la fila) y Modal que pregunta Google Calendar / Outlook / Apple (.ics), con lib/partidos/eventoCalendario.ts.
├── components/partidos/NuevoPartido.tsx # Cliente, feature #755: «+ Nuevo partido» de la cabecera de /admin/partidos (CabeceraPartidos `acciones`) → FormularioPartido en un Modal; oculto sin equipos de la temporada activa y abierta.
├── components/partidos/SelectorOcupacionPartido.tsx # Cliente, feature #841: pabellón + «Pabellón completo» / «Solo algunas canchas» de un partido local; sustituye a `SelectorPabellonCancha` en `FormularioPartido` y `ModalPartido`.
├── components/partidos/FormularioPartido.tsx, ModalPartido.tsx # Cliente: alta y gestión (edición + cambio de estado) de un partido (issue #346), movidos aquí desde app/admin/temporadas/[id]/ en la feature #755 — reciben las Server Actions por la prop `acciones` en vez de importarlas.
├── components/partidos/FiltrosPartidosMovil.tsx # Cliente, feature #741: filtros del módulo Partidos en móvil (lo monta PartidosExplorer por debajo de md, en lugar de la FilterBar) — barra plegada "Filtros (n)" y panel en Modal posicion="superior" con los mismos campos; cambios provisionales hasta "Aplicar" (la semana/mes provisional se calcula con resolverIntervaloPartidos), "Limpiar filtros" vuelve al mes actual (feature #758) y todo en "Todos". Feature #810: Periodo y su navegación (prop `periodo`, la construye PartidosExplorer) van fuera del panel, bajo la barra, y navegan al momento; el panel solo tiene filtros y "Limpiar filtros" no cambia el periodo. Barra y panel: BarraFiltrosMovil/PanelFiltrosMovil (feature #743).
├── components/ui/PanelFiltrosMovil.tsx # Cliente, feature #743 (extraído de FiltrosPartidosMovil): BarraFiltrosMovil (barra plegada embudo + texto + ChevronDown) y PanelFiltrosMovil (Modal posicion="superior" con cabecera embudo · título · X y pie [acción secundaria] · "Aplicar"). Usados por FiltrosPartidosMovil y ListaClasificaciones en móvil.
├── components/partidos/FilaPartidoModulo.tsx # Feature #704: fila del mockup Partidos_Entrenador_Desktop.png — casilla de fecha, "EQUIPO · competición", equipos local–visitante con escudo (EscudoEquipo de ClasificacionCard) y marcador o "-", hora/lugar o parciales, estado y ChevronRight.
├── components/partidos/EquipoDetallePartido.tsx, AnalisisRivalModal.tsx, ProveedorAnalisisRival.tsx # Cliente, feature #799: equipo (escudo, nombre, «3º en la tabla») del bloque de escudos de los detalles de partido; el rival, con un ProveedorAnalisisRival encima y competición sincronizada, abre AnalisisRivalModal. El proveedor da la función de carga: obtenerAnalisisRivalAction (lib/actions/analisisRival.ts) en los cuatro layouts de la app, cálculo sobre datos.json en la web pública (components/webPublica/ProveedorAnalisisRivalWebPublica.tsx) — un componente compartido no puede importar la Server Action (bugfix #802).
├── components/partidos/EnlaceResultadosJornada.tsx, ResultadosJornadaModal.tsx, ResultadosRival.tsx # Cliente, feature #868: «Resultados de la jornada» bajo «Ver acta» (abre la modal con el resto de encuentros de la jornada) y desplegable «Resultados del rival (N)» de AnalisisRivalModal. `ProveedorAnalisisRival` da, además de `cargar`, `cargarJornada` (obtenerResultadosJornadaAction en la app, lib/webPublica/resultadosJornadaWebPublica.ts en la web pública).
├── components/partidos/BloqueResultadoManual.tsx # Cliente, feature #799: bloque «Resultado» de ModalPartido (sets obligatorios, parciales opcionales, validarResultadoManual de lib/partidos/resultadoManual.ts); acciones guardarResultado/quitarResultado de AccionesGestionPartidos.
├── components/partidos/PanelClasificacionPartidos.tsx # Feature #704: columna derecha — clasificación de un equipo cada vez; selector si el filtro Equipo está en Todos y hay varios equipos con clasificación.
├── components/partidos/CabeceraPartidos.tsx # Feature #704: PageHeader del módulo Partidos con el icono del sidebar de cada rol y, con `base` (solo Admin), PestanasPartidos.
├── components/partidos/PestanasPartidos.tsx # Cliente: pestañas Partidos / Clasificación de Admin (SegmentTabs variante="bloque" con href, como Ajustes #670); la activa sale de usePathname.
├── components/competiciones/ListaClasificaciones.tsx # Cliente, feature #704: pestaña Clasificación de Admin › Partidos — selección múltiple de equipos (casillas, tarjeta "Equipos") y una tarjeta por competición con TablaClasificacionCompacta (`expandida` desde la feature #742, una sola columna). Desde la feature #743, en móvil la tarjeta "Equipos" se pliega en BarraFiltrosMovil y se elige en un PanelFiltrosMovil (provisional hasta "Aplicar").
├── components/competiciones/EnlaceIrATemporada.tsx # Feature #751: «Ir a la temporada» (`Link` a `/admin/temporadas/<id>`) junto al error cuando faltan los datos del club de un organizador (`enlace` del resultado de las Server Actions) — en BloqueHoyEnElClub, PartidosExplorer y SelectorDireccionFederacion; no en la propia pantalla de la temporada.
├── components/ui/EnlacePrivacidad.tsx # Enlace discreto "Política de privacidad" → /privacidad (feature #577): pie de AuthLayout (las 4 pantallas pre-login) y prop `pie` de AppLayout en Deportista/Familia, que no tienen sidebar ni "Más".
├── components/ui/Interruptor.tsx # Interruptor on/off (`role="switch"`, feature #812): pista `bg-club` encendido / `bg-line` apagado y texto al lado; actúa al momento. «Activo» de cada patrocinador en Ajustes › Patrocinadores.
├── components/ui/LogoGoogle.tsx # Logo "G" de Google con sus colores de marca (feature #675): extraído del botón "Google" de FormularioLogin y reutilizado en Ajustes › Administrador (método de acceso).
├── components/ui/DistintivoCapitania.tsx # Distintivo de capitanía (feature #640): "C" verde sólido (capitán/a) o "SC" contorno verde (subcapitán/a), nombre accesible según el género del equipo. Ficha del equipo (DeportistasEquipo) y DetalleMiEquipoModal.
├── components/ui/Modal.tsx      # Diálogo centrado del Design System (Escape/clic fuera cierran, prop `ancho`). Bugfix #687: se monta en document.body con createPortal (solo en el cliente, tras hidratar), para que un contenedor con su propio stacking context (TrainingCard cancelada, `opacity-60`) no lo tape ni lo vuelva semitransparente.
├── components/ui/DetalleDiaSemanaModal.tsx # Detalle de un día de semana (entrenamientos y partidos, cancelados marcados) en un Modal — extraído de MiSemanaEntrenador en el bugfix #618 para reutilizarlo en BloqueResumenSemanal ("Esta semana" del Resumen de Admin, cuyos días ahora también cuentan partidos y son pulsables).
├── components/ui/ActionRow.tsx # Fila de dos acciones secundarias de igual peso visual (reasignar/incidencia) — issue #224, docs/DESIGN.md §20.5.
├── components/ui/CounterField.tsx # Contador de balones (título + botón menos + valor + botón más) — issue #224, docs/DESIGN.md §20.6.
├── components/ui/WeekGridDesktop.tsx # Cuadrícula semanal de 7 columnas — issue #203, renombrado de GridCalendar en la #219. Usado directamente por app/admin/cuadrante (sin vista móvil, fuera de alcance de la #219) y, dentro de WeekGrid, como mitad "escritorio" de app/entrenador/cuadrante.
├── components/ui/WeekGrid.tsx  # Contenedor del cuadrante de Entrenador (issue #219): monta WeekGridDesktop y WeekGridMobile a la vez, uno oculto por CSS (`hidden md:block` / `md:hidden`, breakpoint `md`) según el ancho — decisión por CSS, no JS, para no parpadear al hidratar. Ambos reciben los mismos `dias`, calculados una sola vez por la página.
├── components/ui/WeekGridMobile.tsx # Vista móvil del cuadrante (issue #219, `'use client'`): un único día a pantalla completa con flechas y swipe táctil (umbral 40px) para cambiar de día — solo dentro de la semana ya cargada, no cruza a la anterior/siguiente (eso lo sigue haciendo WeekSelector). Empieza en el día `esHoy` si está entre los `dias` recibidos.
├── components/ui/DiaColumnaCuadrante.tsx # Contenido de un día del cuadrante (líneas de hora + eventos repartidos en carriles, lib/calcularCarrilesEventos.ts) — issue #219, extraído de GridCalendar para que WeekGridDesktop (7 veces) y WeekGridMobile (1 vez) no dupliquen ese cálculo.
├── components/ui/IncidentForm.tsx # Formulario canónico de incidencias (issue #225, docs/DESIGN.md §20.8) — `mode="training"` (banda equipo/pabellón/pista/entrenador, sin selector de pabellón) o `mode="general"` (selector de pabellón obligatorio, sin banda). Usado por app/entrenador/incidencia/nueva/FormularioIncidencia.tsx, que se queda solo con la orquestación (searchParams, actions.ts, enlace "Volver", confirmación).
├── components/ui/SelectorPabellonCancha.tsx # Selector pabellón→cancha en cascada (techdebt #198) — único componente para las 3 combinaciones visuales que ya existían: `variante="formulario"` (FormField con htmlFor, partidos y entrenamiento puntual), `variante="con-etiqueta"` (label visual sin htmlFor, alta de horario de equipo) y `variante="sin-etiqueta"` (select suelto con la opción vacía como indicador, fila de horario de equipo en edición); `ocultarCanchaSiUnica` controla si el campo Cancha desaparece con una única cancha (horarios, puntual) o se queda deshabilitado (partidos); `disposicion="en-fila"` los coloca lado a lado (partidos). Usa usePabellonCancha() (lib/pabellonCancha.ts) para el estado. Usado por FormularioHorarioEquipo, FilaHorarioEquipo, FormularioPartido, ModalPartido y app/entrenador/puntual/page.tsx.
├── lib/ejeHorarioCuadrante.ts  # Eje horario del cuadrante (PX_POR_HORA, formatoHora()) — issue #219, extraído de GridCalendar para que WeekGridDesktop y WeekGridMobile compartan exactamente el mismo eje. 16:30–01:00 por defecto; desde el bugfix #561, calcularEjeHorario() lo amplía con los eventos de toda la semana (partidos de mañana) para que ninguno quede fuera del marco — un único eje por semana, no por día.
├── components/cuadrante/SelectorSemanaCuadrante.tsx # Cliente: conecta WeekSelector (controlado por callbacks) con la navegación por `?inicio=` de las páginas de cuadrante (Server Components) — épica #72, issue #203. Desde la feature #632 también lo usa /admin/partidos, que navega por semanas o por meses (prop `unidad`).
├── components/cuadrante/FiltrosCuadrante.tsx # Cliente: filtros de Pabellón/Cancha/Entrenador + check "Mostrar partidos" del cuadrante — cada cambio navega ya con `router.push()`, sin botón "Filtrar" (issue #203, comprobación manual). El entrenador sale de la RPC `entrenadores_activos()` (ya usada desde app/entrenador/sesion/[id]/page.tsx para el selector de reasignación).
├── components/cuadrante/LeyendaTiposLiga.tsx # Leyenda de color por tipo de liga (Federado/ADS/Nacional/Adultos) bajo el cuadrante — issue #203.
├── components/cuadrante/EtiquetaDiaCuadrante.tsx # Etiqueta de cabecera de un día ("Lun 24 nov" + badge "Hoy") — extraída de las 4 pantallas que la duplicaban idénticamente (admin, entrenador, deportista, familia) como parte de la unificación de la techdebt #412.
├── components/cuenta/           # Cuenta propia (feature #723, extraída de PestanaAdministrador): useCuentaPropia (estado, guardar/descartar, aviso al salir, enlace de contraseña), DatosCuentaPropia (nombre y apellidos, correo, métodos de acceso), CambiarContrasenaCuenta (solo con contraseña local), ResumenCuenta (columna Resumen con privilegios; "No puede" solo si `verNoPuede`), PaginaMiCuenta (servidor, la página de las cuatro rutas /<área>/cuenta), GuardarCuentaPropia (AvisoCambiosCuenta + BotonesGuardarCuenta) y MiCuenta (la pantalla "Mi cuenta" de las cuatro áreas). Las recompone también Ajustes › Administrador.
├── components/deportista/       # Componentes de interfaz del dashboard del deportista (épica #430) — no genéricos, no viven en components/ui/ (mismo criterio que components/resumen/, issue #380).
│   ├── ProximoEntrenamientoCard.tsx # Tarjeta "Próximo entrenamiento" (issue #435, mockup public/components/proximoEntrenamiento.png) — toda la tarjeta abre DetalleProximoEntrenamientoModal salvo "Cómo llegar" (enlace directo) y "No puedo asistir" (abre el modal con "No puedo ir" preseleccionado).
│   ├── DetalleProximoEntrenamientoModal.tsx # Modal de detalle (issue #435, mockup public/components/detalleProximoEntrenamiento.png), sobre components/ui/Modal.tsx. Botones de asistencia y motivo deshabilitados solo si ni `eventoId` ni `horarioPlanificadoId` existen (issue #540, sub-issue del análisis #458). "Guardar" llama a POST /api/deportistas/asistencia con `eventoId` o, si aún no existe, `horarioPlanificadoId`+`fecha` (materializa bajo demanda). Prop `deportistaId` (feature #580, también en DetalleProximoPartidoModal): se envía para responder por un hijo desde /familia; ProximoEntrenamientoCard, ProximoPartidoCard, CalendarioPartidosCard, DetalleCalendarioPartidosModal, MiSemanaCard y MiSemanaNavegable solo la pasan al modal (MiSemanaCard acepta además `titulo`, "Su semana" en Familia). Bugfix #686 (ambos modales): "Guardar" con éxito hace `router.refresh()` y cierra; cerrar con una respuesta sin guardar pide confirmación.
│   ├── respuestaSinGuardar.ts # Bugfix #686: `hayRespuestaSinGuardar()` (estado/motivo elegidos frente a `respuestaActual`) y el texto del `confirm()` al cerrar DetalleProximoEntrenamientoModal/DetalleProximoPartidoModal sin guardar.
│   ├── ProximoPartidoCard.tsx # Tarjeta "Próximo partido" (issue #436, mockup public/components/proximoPartido.png) — mismo patrón que ProximoEntrenamientoCard; toda la tarjeta abre DetalleProximoPartidoModal salvo "Google Maps" (enlace directo, solo si es local) y "Avisar ausencia" (abre el mismo modal, sin preselección: el modal no tiene toggle confirmado/rechazado). Issue #488: con `jornada` conocida, línea "Jornada N" (icono Hash) bajo el lugar.
│   ├── DetalleProximoPartidoModal.tsx # Modal de detalle (issue #436, mockup public/components/detalleProximoPartido.png), sobre components/ui/Modal.tsx. Solo ofrece "Avisar ausencia" (POST /api/deportistas/asistencia con estado 'rechazado') — confirmar en positivo es alcance de la #437. Badge de tipo y fila "Tipo" usan tipoLiga/claseTipoLiga/TIPOS_LIGA (lib/clasificacionEquipos.ts), no el texto literal "Liga" del mockup. Sin escudos reales de equipo (issue #460, sub-issue de la épica #430): icono `Shield` neutro en su lugar. Issue #488: con `jornada` conocida, fila más en "Información del partido" (icono Hash). Issue #532: prop sinAsistencia oculta "¿Asistirás?" (vista Entrenador, solo lectura). Feature #587: todo lo anterior a "¿Asistirás?" vive en CabeceraDetallePartido.
│   ├── CabeceraDetallePartido.tsx # Feature #587: cabecera común del detalle de un partido (fecha, escudos, "Ver en Google Maps", "Información del partido"), extraída de DetalleProximoPartidoModal para reutilizarla tal cual en /entrenador/partido/[id] (props opcionales estadoBadge y sinComoLlegar, solo vista Entrenador).
│   ├── MiEquipoCard.tsx # Tarjeta "Mi equipo" (issue #441, mockup public/components/miEquipo.png) — toda la tarjeta abre DetalleMiEquipoModal salvo sus pestañas propias (Jugadores/Cuerpo técnico/Información, SegmentTabs variante "subrayado", stopPropagation). Sin mockup para el contenido de "Cuerpo técnico"/"Información": decisión explícita del usuario, ver docs/DESIGN.md §"Deportista (épica #430)".
│   ├── DetalleMiEquipoModal.tsx # Modal de detalle (issue #441, mockup public/components/detalleMiEquipo.png), sobre components/ui/Modal.tsx. Mismas 3 pestañas que MiEquipoCard sin recorte de 5. Posición de cada jugador vía POSICIONES (lib/posicionesDeportista.ts), no el texto literal gendered del mockup. Feature #605: si llega `jugador.contacto` (solo desde el detalle de equipo del entrenador), añade edad y teléfonos de tutores (`tel:`). Feature #640: DistintivoCapitania junto al nombre y criterios Dorsal/Nombre/Alta clicables encima de la lista (lib/ordenPlantilla.ts).
│   ├── ClasificacionCard.tsx # Tarjeta "Clasificación" (issue #442, mockup public/components/clasificacion.png), sobre obtenerClasificaciones (issue #363, sin lib nueva) — a diferencia del resto de tarjetas del dashboard, solo "Ver completa" abre el modal (así lo pide la issue), no toda la tarjeta. Muestra la primera clasificación de la lista; top 5 por posición + el equipo propio añadido al final si queda fuera. Sin clasificaciones (ningún equipo con competición sincronizada) muestra EmptyState "Clasificación no disponible" en su lugar. También exporta TablaClasificacionCompacta (Pos/Equipo/Pts/PJ/PG/PP; con `expandida`, feature #742, todas las columnas de COLUMNAS_CLASIFICACION con Pos y Equipo fijos al hacer scroll horizontal, y el enlace «Leyenda»), reutilizada por DetalleClasificacionModal, ListaClasificaciones, PanelClasificacionPartidos, ClasificacionEntrenador, ModalCompeticion y Familia.
│   ├── DetalleClasificacionModal.tsx # Modal de detalle (issue #442, mockup public/components/detalleClasificacion.png), sobre components/ui/Modal.tsx. Con más de una clasificación disponible (varios equipos o varias competiciones) ofrece un <select> para elegir cuál ver; con una sola, texto plano. Pestañas Clasificación/Resultados (la segunda, issue #467). Desde la issue #531 admite un `selectorEquipo` opcional encima (dashboard de Entrenador) y muestra "Clasificación no disponible" si `clasificaciones` llega vacía.
│   ├── MarcadorPartido.tsx # Marcador en sets de un partido finalizado en una fila de agenda ("—" sin sets), extraído de BloqueHoyEnElClub (issue #615) y reutilizado en BloqueHoyEntrenador (feature #599).
│   ├── CalendarioPartidosCard.tsx # Tarjeta "Tus próximos partidos"/"Últimos resultados" (issue #444, mockups public/components/misProximosPartidos.png y calendarioPartidos.png — un único componente, título/icono por props). Próximos partidos no cancelados; sin ninguno, cae a resultados ya jugados (más reciente primero); con soloResultados (issue #488) muestra siempre los ya jugados. Badge de tipo reutiliza tipoLiga/claseTipoLiga/TIPOS_LIGA, mismo criterio que ProximoPartidoCard/BloqueProximosPartidos, no "Liga"/"Amistoso" literal del mockup. "Ver todos" abre DetalleCalendarioPartidosModal (con soloResultados, acotado de antemano a partidos finalizado). Issue #510: prop opcional filasMinimas reserva min-height para ese número de filas (aprovecha el espacio liberado al retirar AccesosRapidosCard de app/deportista/page.tsx), sin encoger la tarjeta con menos partidos. Issue #532: props sinAsistencia (propagada a los dos modales de detalle) y textoVerTodos ("Ver todas" en Entrenador).
│   ├── DetalleCalendarioPartidosModal.tsx # Modal de calendario completo de temporada (issue #444, mockup public/components/detalleCalendarioPartidos.png), sobre components/ui/Modal.tsx. Navegación por mes construida a mano (sin componente reutilizable — WeekSelector es de semanas); pestañas "Todos" + una por cada tipoLiga presente (SegmentTabs variante pildora). A diferencia de la tarjeta, sí muestra partidos cancelados (atenuados, no pulsables) — salvo con soloResultados (issue #488), que acota de antemano la lista a partidos finalizado (sin próximos ni cancelados). Cada fila abre DetalleProximoPartidoModal (futuro) o DetallePartidoJugadoModal (ya jugado). Propaga sinAsistencia (issue #532).
│   ├── DetallePartidoJugadoModal.tsx # Detalle de solo lectura de un partido ya jugado (issue #444, sin mockup propio) — misma composición visual que DetalleProximoPartidoModal sin mapa ni toggle de asistencia, con el resultado en sets en vez de "vs" entre los escudos. Issue #488: con `detalleSets`, línea centrada con el desglose por set bajo los escudos (lib/formatearDetalleSets.ts); con `jornada` conocida, fila más en "Información del partido" (icono Hash); corregidos también los escudos reales (bug de la propia #444, se quedó con `Shield` fijo sin la lógica de la #460 — mismo criterio que DetalleProximoPartidoModal: `origen === 'sincronizado'` + clubIdExterno/rivalClubIdExterno, fallback en onError).
│   └── DeportistaGridPrincipal.tsx # Compone las 2 columnas de app/deportista/page.tsx (issue #510) — mismo patrón ResizeObserver que components/resumen/ResumenGridPrincipal.tsx: sincroniza la altura de la fila MiEquipoCard/ClasificacionCard con el resto de la columna derecha (Tus próximos partidos + Últimos resultados) menos MiSemanaCard, para que el final de ambas columnas quede alineado tras retirar AccesosRapidosCard.
├── components/entrenador/       # Componentes de interfaz del nuevo dashboard de Entrenador (épica #506) — no genéricos, mismo criterio que components/deportista/. Construidos en aislado en /design-system (#526-#533, #547) y montados en app/entrenador/page.tsx desde la issue #525.
│   ├── AccionesPartidoEntrenador.tsx # Feature #599: Reasignar (con Deshacer), Aplazamiento e Incidencia de un partido (ActionRow + Modal, reasignarPartido/crearSolicitud), extraído de PantallaPartido; lo usan PantallaPartido y el detalle de un visitante en BloqueHoyEntrenador.
│   ├── BloqueHoyEntrenador.tsx # Bloque "Entrenamientos y partidos de hoy" (issue #526), filas con TrainingCard disposicion="agenda". Desde la issue #525, prop opcional `pie` (enlaces "Ver todo lo de hoy"/"como segundo entrenador" de la página). Feature #599: client component; un partido visitante (`partidoVisitante`) ofrece "Ver" y abre DetalleProximoPartidoModal (con convocatoria) o DetallePartidoJugadoModal, con MarcadorPartido en la fila si está finalizado; sin finalizar, el detalle lleva AccionesPartidoEntrenador (Reasignar/Aplazamiento/Incidencia) y refresca la página tras usarlas.
│   ├── BloqueEquiposEntrenador.tsx # Cliente (issue #525): zona central del dashboard — columna Mis equipos + Clasificación y columna Asistencia — y dueño del filtro de equipo compartido por esos tres bloques (`null` = "Todos los equipos"), que ningún otro bloque usa.
│   ├── AsistenciaEquipoEntrenador.tsx # Bloque "Asistencia del equipo" (issue #530, mockups public/components/asistencia.png y detalleAsistencia.png): recuadros Confirmadas/No asisten/Pendientes y una fila por sesión de hoy (punto por tipo de liga, hora, equipo · tipo, confirmadas/roster). Su selector es el mismo filtro compartido que MisEquiposEntrenador (`equipoSeleccionadoId`/`onSeleccionar`); filtra y agrega `obtenerResumenAsistenciaEntrenador` en cliente. Pulsar una sesión abre un Modal con "Sesiones de hoy" en acordeón; cada sesión carga sus jugadoras (estado + motivo) con `onCargarAsistenciaEvento`.
│   ├── ClasificacionEntrenador.tsx # Bloque "Clasificación" (issue #531, mockup public/components/clasificacionEntrenador.png): misma tabla (TablaClasificacionCompacta, top 5 + equipo propio) y mismo detalle (DetalleClasificacionModal, con Resultados) que la vista Deportista, más el selector del filtro compartido del dashboard. Con "Todos los equipos" muestra el primer equipo por orden alfabético.
│   ├── ProximosPartidosEntrenador.tsx # Bloque "Próximos partidos" (issue #532, mockup public/components/proximosPartidosEntrenador.png): CalendarioPartidosCard de Deportista tal cual (2 filas, "Ver todas" → DetalleCalendarioPartidosModal, mismo respaldo a resultados) con los partidos de todos los equipos del entrenador, sin selector de equipo ni filtro compartido; detalle sin "¿Asistirás?" (sinAsistencia); desde la feature #546, en su lugar ConvocatoriaPartidoEntrenador (pieDetalleProximo), con las Server Actions que le pasa app/entrenador/page.tsx.
│   ├── ConvocatoriaPartidoEntrenador.tsx # Feature #546: bloque "Convocatoria" del detalle de un próximo partido (pie de DetalleProximoPartidoModal): carga la convocatoria al abrirse, "Generar/Editar convocatoria" despliega casillas por deportista con su respuesta, "Guardar". Sin anular. Feature #630: casilla "Buscar deportistas de otros equipos" (prop opcional onBuscarOtrosEquipos, que BloqueHoyEntrenador/ProximosPartidosEntrenador reciben como onBuscarOtrosEquiposConvocatoria) y sección "De otros equipos" con equipo · categoría y aviso de solape (StatusBadge advertencia).
│   ├── UltimosResultadosEntrenador.tsx # Bloque "Últimos resultados" (issue #547, sin mockup propio): CalendarioPartidosCard de Deportista con soloResultados (icono History, 3 filas mínimas, "Ver todos" → DetalleCalendarioPartidosModal solo con resultados) con los partidos jugados de todos los equipos del entrenador, sin selector de equipo ni filtro compartido; misma fuente de datos que ProximosPartidosEntrenador.
│   ├── MiSemanaEntrenador.tsx # Bloque "Mi semana" (issue #533, mockup public/components/miSemanaEntrenador.png; sustituye a "Accesos rápidos"): una tarjeta por día lun-dom con "N eventos" activos (los cancelados no cuentan) y punto por tipo de evento (club = solo entrenamientos, competicion = algún partido), hoy resaltado; pulsar un día abre su detalle en un Modal (todos sus eventos, cancelados marcados); ‹/› cambian de semana con onCargarSemana (Server Action cargarMiSemanaEntrenador); "Ver calendario completo" → /entrenador/cuadrante?inicio=.
│   ├── SelectorEquipoEntrenador.tsx # <select> "Todos los equipos" + uno por equipo del filtro compartido (extraído de AsistenciaEquipoEntrenador en la issue #531); lo usan Asistencia y Clasificación, y sus detalles.
│   ├── MisEquiposEntrenador.tsx # Bloque "Mis equipos" (issue #529, mockup public/components/misEquiposEntrenador.png): hasta 3 tarjetas (escudo, categoría · grupo, nº de jugadoras). Tarjeta → `onSeleccionar` (filtro compartido del dashboard, `null` = "Todos los equipos", lo guarda quien lo monta — #525); `›` → detalle con DetalleMiEquipoModal (components/deportista/) cargado con `onCargarDetalle`. "Ver todos" (varios) abre la lista completa en un Modal; "Ver equipo" (uno) abre su detalle.
│   ├── BloqueOperacionesAvisos.tsx # Bloque "Operaciones / Avisos" (issue #528, mockup public/components/operacionesAvisos.png): accesos rápidos a los 4 tipos reales de `operaciones` (Incidencia/Alerta/Solicitud/Tarea, mismo icono y tono que BloqueOperacionesPendientes). "Ver todas" → `hrefOperaciones`; cada tarjeta → `hrefOperaciones?tipo=<tipo>` (pestaña correspondiente de OperacionesExplorer). Sin datos ni conteos propios.
│   └── MensajeEntrenadorEditable.tsx # Tarjeta "Mensaje del entrenador" (issue #527, mockup public/components/mensajeCreacionEntrenador.png): muestra el comunicado vigente (el más reciente con "Todos los equipos", el del equipo elegido en el selector) y "Editar mensaje" abre el editor en components/ui/Modal.tsx (destinatarios con casillas, título, contenido con contador /300, vigencia opcional). Recibe `onGuardar` (Server Action guardarMensajeMultiequipo) y `onGuardado` por props, sin acoplarse a la navegación.
├── layout/AppLayout.tsx          # Estructura maestra (cabecera + navegación + contenido) para las pantallas autenticadas que migren a components/ui — épica #72, issue #96. Admite `tabs`+`tabsMobile` (TopTabs/BottomNav, Entrenador — issue #228, docs/DESIGN.md §21, montados a la vez y ocultos por CSS según el breakpoint md, no por JS) o `sidebar` (Admin desde la issue #203, Entrenador desde la #565) como alternativas mutuamente excluyentes de navegación de desktop; `tabsMobile` (BottomNav) se combina con cualquiera de las dos. `pie` (feature #577): línea final bajo el contenido, dentro de `<main>` — hoy, EnlacePrivacidad en Deportista/Familia. Recibe `nombreClub` (issue #241) de los layouts servidor de admin/entrenador y lo reenvía a AppHeader. `usuario` (feature #723, sustituye a `nombre`): perfil de la cabecera (MenuUsuario — avatar con iniciales, nombre y rol; menú "Mi cuenta"/"Cerrar sesión"), que cada layout calcula con usuarioCabecera(). `acciones` (feature #814): lo que va a la izquierda del perfil — en las cuatro áreas, PatrocinadoresCabecera en su propio Suspense. `patrocinadores` (feature #815): franja al final de `<main>`, tras el contenido y antes de `pie` — en las cuatro áreas, PatrocinadoresPie en su propio Suspense.
├── layout/AuthLayout.tsx         # Shell de las 4 pantallas pre-login (panel foto con overlay verde + panel de formulario) — épica #72, issue #202 (Fase 4.1). No es AppLayout: no hay cabecera/navegación de usuario autenticado. Recibe `nombreClub` (issue #241) de cada page.tsx. Desde la feature #577 cierra con EnlacePrivacidad bajo el formulario.
├── app/
│   ├── design-system/page.tsx  # Referencia visual interna de components/ui (docs/DESIGN.md) — solo development, 404 en producción. No enlazada desde ninguna pantalla.
│   ├── layout.tsx             # Layout raíz: fuentes Oswald/Inter, <html lang="es">. generateMetadata() resuelve title/description con obtenerClubActual() (issue #241, antes hardcodeados). Desde la feature #673, con paleta personalizada inyecta `<style id="paleta-club">` (cssPaleta()) que redefine las variables de @theme para toda la app.
│   ├── entrenador/page.tsx     # Dashboard del Entrenador (issue #525, épica #506, mockup public/Mocks/Staff/VentanaEntrenador_Desktop.png): PageHeader "Hoy" + fecha/temporada; grid lg:3 columnas — izquierda (2/3) BloqueHoyEntrenador + BloqueEquiposEntrenador, derecha MensajeEntrenadorEditable, BloqueOperacionesAvisos, Próximos partidos y Últimos resultados — y MiSemanaEntrenador a todo el ancho. Datos de obtenerDashboardEntrenador + comunicados/equipos del mensaje + temporada activa. Las filas de Hoy se construyen aquí (fusionadas, reasignaciones, cancelar/deshacer, `?todas=1`, `?segundo=1`), como antes del rediseño.
│   ├── page.tsx                # "/" — redirige según permisos (rutaInicial(), lib/auth/permisos.ts): admin/DT → /admin, secretaria → /admin/personas, material → /admin/operaciones, entrenador → /entrenador, deportista → /deportista (issue #250), tutor → /familia, resto (tesorero, sin roles) → /sin-acceso (bugfix #653)
│   ├── sin-acceso/page.tsx     # Bugfix #653: aterrizaje de quien tiene sesión pero ningún área (tesorero, sin roles) — AuthLayout + EmptyState con "Cerrar sesión" (EstadoSinAcceso.tsx). Antes iban a /entrenador; ahora ese layout los expulsa y sin esta pantalla `/` ↔ /entrenador sería un bucle. Con algún área, redirige a la suya.
│   ├── privacidad/page.tsx      # Política de privacidad (feature #577, épica #572): versión vigente de `textos_legales` (obtenerTextoLegalVigente()), pintada por ContenidoTextoLegal.tsx (react-markdown + remark-gfm con los tokens del Design System). Ruta pública (RUTAS_PUBLICAS de proxy.ts), una sola para con y sin sesión: monta solo AppHeader (sin navegación de ningún rol) + PageHeader con "Última actualización · Versión N"; "Volver" va a `/`. Sin versión publicada → EmptyState. Enlazada desde AuthLayout, sidebar y "Más" de Admin/Entrenador y pie de Deportista/Familia.
│   ├── login/page.tsx           # Server Component: resuelve el club (obtenerClubActual(), issue #241) y lo pasa a AuthLayout; el formulario interactivo vive en FormularioLogin.tsx (issue #202/#241). Desde la issue #502: campo único email/usuario, checkbox Recordarme y botón "Entrar con Google" (redirige a /api/auth/google).
│   ├── cambiar-contrasena-inicial/page.tsx # Server Component, mismo patrón AuthLayout — pantalla obligatoria (bloqueada por proxy.ts) tras el primer login de una cuenta dada de alta solo con usuario; FormularioCambiarContrasenaInicial.tsx llama a cambiarContrasenaInicial() (issue #502).
│   ├── acuse-privacidad/page.tsx # Feature #578: mismo patrón AuthLayout — acuse obligatorio de la información de privacidad (bloqueado por proxy.ts tras el cambio de contraseña inicial). Primera capa de la versión vigente (extraerPrimeraCapa()), enlace a /privacidad, hijos menores de 14 cubiertos si es tutor y casilla "He leído…"; FormularioAcusePrivacidad.tsx llama a registrarAcusePrivacidad() (lib/actions/auth.ts, IP/user agent de ipYUserAgentActuales()). Sin nada pendiente → `/`.
│   ├── api/auth/google/route.ts, api/auth/google/callback/route.ts # Flujo OAuth 2.0 de Google (lib/auth/google.ts): la primera genera el `state` CSRF y redirige a Google; la segunda lo valida, intercambia el code, vincula por email (google_id) si ya existe un usuario con ese email y crea sesión — nunca da de alta una cuenta nueva (issue #502).
│   ├── recuperar-contrasena/page.tsx # Server Component: mismo patrón que login/page.tsx; el formulario vive en FormularioRecuperarContrasena.tsx (issue #202/#241).
│   ├── restablecer-contrasena/page.tsx # Server Component: lee `token` de `searchParams` y el club (obtenerClubActual(), issue #241), los pasa a AuthLayout/FormularioRestablecerContrasena.tsx (issue #202).
│   ├── aceptar-invitacion/page.tsx # Server Component: mismo patrón que restablecer-contrasena/page.tsx, con FormularioAceptarInvitacion.tsx (issue #202/#241).
│   ├── {admin,entrenador,deportista,familia}/cuenta/page.tsx # Feature #723: "Mi cuenta" dentro del layout de cada área (el layout ya decide quién entra), desde el avatar de la cabecera y desde "Más" (Admin/Entrenador): cada page.tsx reexporta components/cuenta/PaginaMiCuenta (obtenerCuentaPropia() + MiCuenta; "No puede" solo con `gestionarClub`). Siempre la cuenta de la sesión; `proxy.ts` sigue bloqueando a quien debe cambiar la contraseña inicial o aceptar la privacidad.
│   ├── confirmar-email/page.tsx # Feature #675: ruta pública (proxy.ts) del enlace de "Confirma tu nuevo correo"; FormularioConfirmarEmail confirma con un botón (confirmarEmailDesdeEnlace en lib/actions/auth.ts), no al abrir el enlace, para que los escáneres de correo no gasten el token.
│   ├── not-found.tsx            # 404 global (issue #310): Server Component, AppHeader + PaginaNoEncontrada.tsx — la usa Next.js para cualquier ruta sin match (incluida app/design-system fuera de development, línea de arriba).
│   ├── PaginaNoEncontrada.tsx    # Cliente: usePathname() (not-found.tsx no recibe la ruta como prop) + EmptyState (icono Compass) + botón "Volver al inicio"; dispara registrarPaginaHuerfana() una sola vez al montar (lib/operaciones/).
│   ├── admin/                  # Sección de administración (protegida: rol === 'admin')
│   │   ├── layout.tsx          # Comprueba rol; AppLayout con AppHeader + navegación lateral (sidebar, sin resaltado de ruta activa) — Design System V2 desde la issue #203
│   │   ├── page.tsx             # Resumen (épica #377, integrado en la issue #385): cabecera con saludo dinámico (lib/saludoPorHora.ts) + fecha larga, fila de 4 KpiCard, y los 5 bloques de components/resumen/ (Hoy en el club, Operaciones pendientes, Próximos partidos, Esta semana, Accesos rápidos) en un grid de 2 columnas en desktop/tablet que se apila en móvil
│   │   ├── pabellones/          # CRUD pabellones y canchas (balones por tipo en `canchas_balones`, `CamposBalones`, feature #845); disponibilidad a dos niveles con incidencia automática al cerrar (issue #258); checklist de cierre del pabellón en `ChecklistPabellon`/`CierresPabellonModal`/`checklistActions.ts` (feature #450; «Ver cierres» = `cierresDePabellon`)
│   │   │                        #   Feature #843: PabellonesExplorer (listado: PageHeader + FilterBar + KpiCard + DataTable), PanelPabellon (alta y edición en un Modal posicion="lateral": imagen, tipo, descripción, canchas), MenuFilaPabellon (⋮ de cada fila), useAccionesPabellon (cerrar/reabrir/borrar compartidos), modelo.ts y loading.tsx; sustituyen a FilaPabellon y FormularioPabellon
│   │   ├── horarios/            # CRUD horarios planificados (vista plana, alternativa a la ficha de equipo)
│   │   ├── personas/            # Módulo Personas (issue #276, épica #24 F-005.1): pestañas Entrenadores/Deportistas/Familias sobre AdminPageHeader+SegmentTabs+FilterBar+DataTable — sustituye a las antiguas entrenadores/, deportistas/ y familias/; alta contextual reutiliza POST /api/entrenadores, /api/deportistas y /api/familias sin tocarlas; alimenta también la lista de "deportistas disponibles" para fichar por equipo de admin/temporadas/[id]/equipos/[equipoId]
│   │   ├── temporadas/          # Feature #749 (mockup public/Mocks/seasons/Temporadas_Desktop.png): page.tsx redirige a la temporada activa (o EmptyState sin ella, SinTemporadaActiva); CabeceraTemporadas (PageHeader + SelectorTemporada + MenuTemporada ⋮ con ModalNuevaTemporada/ModalActivarTemporada/ModalCerrarTemporada); [id]/page.tsx: franja (FranjaTemporada) y tres columnas independientes — ConfiguracionTemporada (datos generales y, desde la #750, organizadores con SelectorOrganizadores + ModalDatosOrganizador; edición en la propia tarjeta) | BloqueEquiposTemporada (feature #753: KpiCard compactas + «Equipos destacados») | BloqueCompeticionesTemporada (feature #754: KpiCard compactas por `estado_sync` + «Últimas competiciones configuradas», agrupadas por competición, cada una a su ModalCompeticion). [id]/competiciones/page.tsx (feature #754): listado completo — CompeticionesExplorer (AdminPageHeader + FilterBar equipo/organizador/estado desde la URL + DataTable; «Actualizar todo», «Sincronizar ahora» y, desde la #764, «Borrar» (`Trash2`, ModalCompeticion con `inicialBorrado`) por fila, alta con FormularioCompeticion y detalle con ModalCompeticion en un Modal); sustituye a CompeticionesDeTemporada. «Ver competiciones» de un organizador que no se puede deshabilitar lleva ahí (`?organizador=`). FormularioTemporada (alta) propone los organizadores de la temporada más reciente vía obtenerOrganizadoresParaNuevaTemporada
│   │   ├── temporadas/[id]/equipos/[equipoId]/ # CRUD equipos + ficha de equipo (horarios, entrenadores, borrado de puntuales) — submódulo de Temporada (issue #362, análisis #356), ya no una sección propia de Administración; equipos/page.tsx es el índice de equipos de esa temporada (feature #753: EquiposExplorer — AdminPageHeader + FilterBar + DataTable, alta/edición con FormularioEquipo en un Modal, borrado con confirmación), equipos/[equipoId]/page.tsx la ficha
│   │   ├── cuadrante/           # Cuadrante semanal editable con importación, exportación y gestión de entrenamientos.
│   │   ├── operaciones/         # Bandeja central de Operaciones (issues #333/#334, Fase 4 del análisis #239): unifica incidencia/tarea/alerta/solicitud sobre la tabla "operaciones" (issue #331) con AdminPageHeader+SegmentTabs (tipo)+FilterBar (estado/prioridad/área/subtipo)+DataTable+EmptyState; reasignar responsable/área queda auditado en historial_operaciones_responsable (issue #331, primera función que la usa). Sustituye por completo a la antigua admin/incidencias/ (decisión del usuario: un único elemento de menú, no uno por tipo de operación) — ModalOperacion reúne detalle (con foto y subtipo si es incidencia), resolver/reabrir (actualizarEstadoIncidencia para incidencia, actualizarEstadoOperacion para tarea desde la #334) y reasignar; ModalNuevaTarea (issue #334, botón "+ Nueva tarea" de AdminPageHeader) crea una tarea directamente en "operaciones". Issue #567: selección múltiple (prop `seleccion` de DataTable) + barra de acciones masivas (marcar resueltas / eliminar con confirmación en Modal). Issue #570: enlace "Configurar alertas" en la pestaña Alerta → ModalConfigurarAlertas (activar/desactivar cada alerta automática, `guardarConfiguracionAlertas` sobre `configuracion_alertas`). Filas tipo 'incidencia' llegan por dual-write desde incidencias (issue #332); tipo 'tarea' se inserta ya directamente aquí (issue #334) — alerta/solicitud llegarán con su propio código de escritura en las issues #335-336
│   │   ├── reasignaciones/      # Historial y ranking de reasignaciones
│   │   ├── estadisticas/        # Balones perdidos, cumplimiento, comparativa por liga
│   │   └── ajustes/             # Ajustes de la instalación (feature #670, épica #669; solo `gestionarClub`): layout.tsx con PageHeader + PestanasAjustes (SegmentTabs `variante="bloque"` con `href`, activa según la URL) y una ruta por pestaña — identidad/, apariencia/, general/, administrador/ (pestaña «Administración»; feature #879: BloqueProteccionDatosClub + actions.ts::guardarEmailProteccionDatos, que usa lib/compliance/emailProteccionDatos.ts para cambiar el email y publicar la versión nueva de la política), patrocinadores/ (informacion/ retirada en la feature #672: no está en el mockup) —; page.tsx redirige a identidad/. Orden, etiquetas e iconos en pestanas.ts. (PestanaPendiente, el EmptyState provisional de cada pestaña, retirada en la feature #675 al quedar las cuatro implementadas.) identidad/ (feature #672): PestanaIdentidad (cliente: estado pendiente, Guardar/Descartar, aviso al salir), BloqueImagenClub, ModalDatosClub, BloqueVersionAplicacion, BloqueConfiguracionPortable (feature #677: "Exportar configuración", descarga del JSON; issue #725: "Importar configuración", contra POST /api/club/importar-configuracion), ModalImportarConfiguracion (issue #725: resumen de cambios y confirmación) y actions.ts::guardarIdentidadClub/exportarConfiguracionClub. apariencia/ (feature #673): PestanaApariencia (cliente: colores pendientes, Restaurar/Descartar/Guardar), SelectorColor (muestra + hex + cuentagotas), VistaPreviaApariencia (componentes reales con las variables CSS de la paleta pendiente, `inert`) y actions.ts::guardarPaletaClub. general/ (feature #674): PestanaGeneral (cliente: zona horaria e idioma de solo lectura, duración por defecto editable, Guardar) y actions.ts::guardarAjustesGenerales. administrador/ (feature #675): page.tsx + datos.ts::obtenerDatosAjustesAdministrador (cuenta de la sesión y equipo de administración — personas de alta con rol admin/secretaria/director_tecnico/responsable_material/tesorero —, con métodos de acceso reales y privilegios de lib/auth/privilegios.ts, calculados en el servidor), PestanaAdministrador (cliente: nombre y apellidos editables, correo con cambio verificado, métodos de acceso informativos, "Cambiar contraseña" = enlace de recuperación solo con contraseña local, lista del equipo con ModalEditarDatosPersonales y BotonRestablecerContrasena reutilizados tal cual, columna Resumen de la persona seleccionada con lo que puede y no puede hacer) — desde la feature #723 recompuesta con las piezas de components/cuenta/ y las acciones de lib/actions/cuentaPropia.ts, las mismas que "Mi cuenta"; datos.ts reutiliza obtenerCuentaPropia()/SELECT_PERSONA_CUENTA de lib/cuentaPropia.ts. patrocinadores/ (feature #812): page.tsx, PestanaPatrocinadores (cliente: lista con Interruptor «Activo», lápiz y ⋮; cada acción guarda al momento y sustituye la lista por la que devuelve el servidor; feature #819: Interruptor «Orden aleatorio» sobre la lista), ModalPatrocinador (alta/edición; el logotipo con BloqueImagenClub de identidad/, props `obligatorio` y sin `onEliminar`), MenuPatrocinador (Subir/Bajar/Eliminar con confirmación) y actions.ts::guardarPatrocinador/cambiarActivoPatrocinador/moverPatrocinador/eliminarPatrocinador/cambiarOrdenAleatorioPatrocinadores (feature #819); validación en lib/patrocinadores.ts y lectura en lib/obtenerPatrocinadores.ts. El aviso al salir con cambios pendientes es lib/useAvisoCambiosSinGuardar.ts. Enlazado desde el bloque "Administración" del sidebar (prop `seccion` de AdminSidebar) y desde /admin/mas
│   ├── entrenador/              # Sección de entrenador (protegida: rol 'entrenador' o, en su ausencia, cualquier rol sin pantalla propia — admin y deportista puro se redirigen a la suya, issue #250)
│   │   ├── layout.tsx           # Comprueba rol (sin sesión → /login; redirige a /admin si es admin, a /deportista si es deportista sin ser también entrenador — issue #250 —, y a `/` a cualquier otro sin `accederEntrenador` — bugfix #653); AppLayout con AppHeader (avatar MenuUsuario con "Mi cuenta" → /entrenador/cuenta y "Cerrar sesión", feature #723; antes saludo "Hola, [nombre]") + `AdminSidebar` plegable en desktop/tablet (issue #565, antes TopTabs) / BottomNav + "Más" en móvil (issue #228/#335) — Design System V2 desde la issue #203
│   │   ├── page.tsx              # Sesiones de hoy (propias y, opcionalmente, como segundo entrenador), con indicador de tipo (Planificado/Puntual) y rol (Principal/Segundo/Temporal, con color propio) por sesión; cada tarjeta no cancelada/finalizada tiene su propio botón "Cancelar" (sin necesidad de entrar en la sesión); las canceladas de hoy se siguen mostrando (con motivo y botón Deshacer) mientras el hueco no lo haya ocupado otro entrenamiento
│   │   ├── actions.ts            # Server Actions del dashboard: cargarDetalleEquipoEntrenador(equipoId) (issue #529) — detalle de un equipo propio para MisEquiposEntrenador (lib/entrenador/obtenerMisEquiposEntrenador.ts::obtenerDetalleEquipoEntrenador); cargarAsistenciaEventoEntrenador(eventoId) (issue #530) — jugadoras y respuesta de asistencia de un evento para AsistenciaEquipoEntrenador (lib/entrenador/obtenerAsistenciaEventoEntrenador.ts).
│   │   ├── BotonDeshacerCancelacion.tsx # Cliente: deshace la cancelación de una sesión ya materializada (RPC deshacer_cancelacion_entrenamiento, con motivo obligatorio), usado desde page.tsx; PantallaSesion.tsx tiene su propio flujo equivalente inline. Ambos disparan notificarHuecoOcupado() tras deshacer.
│   │   ├── sesion/[id]/          # Pantalla de sesión (Design System V2 desde la issue #224): contadores de balones, reasignar, cancelar (con motivo obligatorio, permiso ampliado a principal/secundario del equipo), deshacer cancelación, comentario opcional persistido en `observaciones` al finalizar
│   │   ├── puntual/              # Crear entrenamiento puntual
│   │   ├── incidencia/nueva/     # Reportar incidencia (de sesión, de partido, o general)
│   │   └── cuadrante/            # Cuadrante semanal del entrenador con cancelación y deshacer de entrenamientos autorizados.
│   │       ├── BotonCancelarCuadrante.tsx # Cliente: selector de motivo + llamada a cancelar_entrenamiento o cancelar_ocurrencia_horario según si la ocurrencia ya tiene sesión generada; tras cancelar, dispara los emails de "conflicto resuelto" (si aplica) y "hueco liberado" — se reutiliza también desde app/entrenador/page.tsx (import fuera de su carpeta) para el botón de la lista de hoy
│   │       └── BotonDeshacerCuadrante.tsx # Cliente: selector de motivo (2 valores) + llamada a deshacer_cancelacion_entrenamiento o deshacer_cancelacion_ocurrencia; tras deshacer, dispara el email de "hueco ocupado"
│   ├── deportista/                 # Sección de deportista (protegida: rol 'deportista', sin ser admin ni entrenador — issue #250, Fase 1 de la #239)
│   │   ├── layout.tsx           # Comprueba rol (redirige a /admin o /entrenador si corresponde); AppLayout con AppHeader, sin tabs ni sidebar (una única pantalla)
│   │   └── page.tsx             # Ficha mínima: datos propios + equipo(s) con alta activa (lib/deportista/obtenerFichaDeportista.ts, sobre equipo_deportistas de la #249). Sin calendario/entrenamientos todavía (Fase 3)
│   ├── api/                     # Route Handlers (lógica que necesita more permisos que el RLS del cliente)
│   │   ├── entrenadores/route.ts        # POST — invita un entrenador o (con `rol: 'admin'`) otro administrador (admin only, usa service role)
│   │   ├── deportistas/route.ts         # POST — alta de deportista con cuenta propia (admin only, issue #250)
│   │   ├── deportistas/asistencia/route.ts # POST — envuelve registrarRespuestaAsistenciaDeportista (issue #432) para los modales de detalle de "Próximo entrenamiento" (issue #435) y "Próximo partido" (issue #436, siempre con estado 'rechazado'), que son cliente y no pueden llamar a lib/ directo. Feature #580: `deportistaId` opcional (personas.id, validado como uuid) para que el tutor responda por un hijo
│   │   ├── exportar-horarios/route.ts   # GET — exporta la plantilla semanal a CSV (admin only)
│   │   ├── importar-horarios/route.ts   # POST — importa horarios planificados desde CSV (admin only)
│   │   ├── importar-deportistas/route.ts # POST — alta masiva de deportistas desde CSV (gestionarPersonas + gestionarDeportivo, feature #637)
│   │   ├── club/importar-configuracion/route.ts # POST — importar configuración portable del club (gestionarClub, issue #725): previsualizar o aplicar
│   │   ├── cerrar-sesiones-vencidas/route.ts # POST — cierra sesiones vencidas (issue #32); sin sesión de usuario, protegida por Authorization: Bearer CRON_SECRET, pensada para ser invocada por cualquier disparador programado externo (hoy .github/workflows/cerrar-sesiones-vencidas.yml)
│   │   └── purgar-datos-vencidos/route.ts # POST — purga de los plazos de compliance/09 (feature #585, lib/compliance/purgarDatosVencidos.ts); mismo patrón que cerrar-sesiones-vencidas (CRON_SECRET, .github/workflows/purgar-datos-vencidos.yml)
│   ├── globals.css              # Paleta de marca (variables CSS) + restos del scaffold de create-next-app
├── public/
│   ├── escudo.png                # Escudo real del club piloto: valor inicial de `clubes.escudo_url` (feature #672); uno subido desde Ajustes va al bucket `club`
│   └── login-hero.png            # Foto del login del club piloto: valor inicial de `clubes.login_imagen_url` (feature #672)
├── tests/
│   ├── rpc/, api/, lib/, seed.test.ts # Proyecto "integracion" (Supabase local real) — ver sección "Tests"
│   ├── components/                # Tests funcionales de componentes React en entorno jsdom.
│   └── setup/                     # globalSetup/mockNextHeaders (solo "integracion") y seedUsuarios/clienteComo
├── docs/
│   ├── schema.sql                 # Volcado del esquema de Supabase — fuente de verdad de la base de datos
│   ├── ARCHITECTURE.md            # Este documento
│   ├── DATABASE.md                # Esquema de base de datos, RLS, triggers y funciones
│   ├── CURRENT_STATE.md           # Estado actual del desarrollo
│   ├── TODO.md                    # Backlog pendiente
│   ├── PROJECT_HISTORY.md         # Contexto funcional e histórico (no técnico)
│   ├── historico/                 # Copias locales de documentación anterior (ignorado por Git).
│   └── HANDOFF_PROMPT.md          # Prompt de esta auditoría (excluido de la documentación del proyecto, ver CLAUDE.md)
├── .github/
│   └── workflows/
│       ├── publicar-web-publica.yml # Feature #728: publica la web pública de partidos en Rotamos/rotamos.github.io — datos siempre (programado + a mano), estructura solo si el código de la web cambió desde la última publicación (`.estructura-commit`) o a mano; sin trigger de push. Ver "Web pública de partidos".
│       └── tests.yml               # Integración continua: levanta Supabase local y ejecuta la suite completa de tests (en main, solo si el PR no probó ya ese mismo árbol — techdebt #734).
└── supabase/.temp/                # Metadatos locales de la CLI de Supabase (no versionar cambios de negocio aquí)
```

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
los textos legales y la zona horaria (fija, issue #720).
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
* `lib/ligas/resultadosLigaDb.ts` — resultados (#831): `obtenerPartidosLiga`, `cambiarEstadoPartido`, `guardarMarcadorParcial`, `finalizarPartido`, `marcarNoPresentado` (desde la #833 sin huella en el cuadrante: el club los recibe con `LigaAdapter`); desde la #876, `finalizarSet` (cierra el set y abre el siguiente), el acta (`obtenerActaPartido`: árbitros, horas por partido y set, correcciones de `liga_partidos_correcciones`) y las horas que pone el servidor al empezar, finalizar y corregir, y la evolución de los puntos (`liga_partidos_puntos`: un punto, una corrección o puntos escritos, según el origen que declara el cliente y valida el servidor). El permiso lo comprueba el llamante.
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
| `@supabase/ssr` | ^0.12.5 | Cliente Supabase con cookies (servidor y navegador) |
| `@supabase/supabase-js` | ^2.112.4 | Cliente Supabase base (usado también con service role) |
| `nodemailer` | ^10.0.16 | Envío de email vía SMTP propio (recuperación, invitación de entrenadores, incidencias) |
| `pg` | ^8.23.0 | Driver Postgres directo (techdebt #149) — `lib/db/pool.ts`/`conTransaccion.ts`, con llamadores reales desde la techdebt #151 (auth y gestión de entrenadores), la #152 (equipos y horarios), la #153 (pabellones y canchas), la #154 (horarios planificados vista plana + CSV), la #155 (cuadrante), la #156 (incidencias, estadísticas y reasignaciones), la #171 (sesión, entrenamiento puntual y generación diaria) y la #173 (todas las lecturas de `page.tsx`/`layout.tsx`/`proxy.ts` que quedaban en Supabase SDK). `pool.ts` desactiva el parseo automático de `date`/`timestamp`/`timestamptz` a `Date` (`types.setTypeParser`) para que `pg` devuelva el mismo formato de texto ISO que PostgREST — el código de la app asume ese formato. Un `timestamptz` llega en UTC: su día de calendario se saca con `fechaHoyEnZonaClub(new Date(...))` (`lib/zonaHoraria.ts`), nunca con `slice(0, 10)` (issues #454 y #700) |
| `node-pg-migrate` | ^9.0.0 (dev) | Migraciones sobre `migrations/` — flujo vigente para cambios de esquema desde la techdebt #157 (sustituye a `supabase/migrations/`, que queda solo como historial) |
| `tailwindcss` + `@tailwindcss/postcss` | ^4 | Estilos (Tailwind v4 confirmado — sin `tailwind.config`) |
| `react-markdown` + `remark-gfm` | ^10 / ^4 | Pintar el Markdown de `textos_legales` en `/privacidad` (feature #577) con los tokens del Design System (`app/privacidad/ContenidoTextoLegal.tsx`); `remark-gfm` por las tablas. No interpreta HTML incrustado |
| `lucide-react` | ^1.43.0 | Iconos del Design System V2 (única librería de iconos permitida, `docs/DESIGN.md` §16) — épica #72, issue #96 |
| `typescript`, `eslint`, `eslint-config-next` | — | Desarrollo |
| `vitest` | ^5.0.0 | Test runner (dos proyectos, ver sección "Tests") |
| `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` | ^16 / ^14 / ^7 / — | Tests funcionales de componentes (techdebt #68) |
| `tsx` | ^4 (dev) | Ejecutar scripts TypeScript con los alias `@/` fuera de Next: `npm run datos:web-publica` (feature #728) y los scripts por club de `scripts/club/` (feature #785) |

No hay `sharp` instalado — por eso el proyecto usa `<img>` nativo en vez de
`next/image` en todas las imágenes (escudo, fotos de incidencias).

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
  porque esas acciones leen la sesión con `crearClienteSupabaseServidor()`))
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
  propio `user.id` con `crearClienteSupabaseServidor()`, y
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
`docs/CI.md` §"Cuándo se ejecuta la suite en GitHub Actions"): descarga el código
(`actions/checkout@v7`), instala **Node 24** (`actions/setup-node@v7`
— imprescindible: con Node 20 o inferior, `createClient()` de
`@supabase/supabase-js` falla con "Node.js detected but native WebSocket not
found" al inicializar el `RealtimeClient`, que exige el `WebSocket` nativo
de Node 22+; ningún test llega a ejecutarse), instala dependencias
(`npm ci`), instala la CLI de Supabase (`supabase/setup-cli@v3`, versión
fijada a `2.117.0` — la misma que `devDependencies` en `package.json` —
en vez de dejar que la action la resuelva sola (por defecto usa "latest" o
la detecta del lockfile; se fijó originalmente porque la versión de la
action entonces vigente, `v1`, sí dependía para eso de la API de GitHub,
sujeta a un límite de peticiones sin autenticar — issue #66, crónica
completa en `docs/historico/TODO.md`, no versionado), levanta
Supabase local (`npx supabase start`) y corre la suite completa
(`npm run test`, alias de `vitest run`). Necesita los secrets de repositorio
`SUPABASE_LOCAL_ANON_KEY` y `SUPABASE_LOCAL_SERVICE_ROLE_KEY`, que
`tests/setup/config.ts` exige por variable de entorno (mismas variables que
se usan en local al ejecutar `npx vitest run` a mano). Es el primer y único
workflow de CI/CD del repositorio — el despliegue en Vercel no está
automatizado desde aquí (ver `docs/TODO.md`).

Versiones de las 3 acciones actualizadas en la deuda técnica #132: GitHub
dejó de soportar Node 20 en los runners y forzaba `actions/checkout@v4`/
`actions/setup-node@v4`/`supabase/setup-cli@v1` (que declaraban ese runtime
en su `action.yml`) a ejecutarse igualmente sobre Node 24, con un aviso de
que esas versiones estaban anticuadas — sin ningún test en rojo, era solo
cuestión de tiempo antes de que dejaran de forzarse. Las tres versiones
nuevas ya declaran `node24` (`supabase/setup-cli@v3` pasó además a
`using: composite`, sin runtime Node propio para la propia acción).

El check en rojo/verde se ve en la pestaña Actions y en la propia PR, pero
todavía no bloquea la fusión: eso requiere activar "Require status checks
to pass before merging" en la protección de la rama `main`, y GitHub exige
plan Pro/Team para configurar branch protection en un repositorio privado
(confirmado contra la API: `GET /repos/.../branches/main/protection` → 403).
Ver `docs/TODO.md`, sección "Deuda técnica", para el detalle y las opciones.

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

- **Server Components** (páginas `page.tsx` bajo `app/`): hacen la carga de
  datos inicial vía `crearClienteSupabaseServidor()` y pasan props a
  Client Components.
- **Client Components** (`'use client'`, ficheros con nombre en mayúscula
  tipo `FilaHorarioEquipo.tsx`, `FormularioX.tsx`): manejan formularios y estado
  local, llamando a la Server Action de su módulo (`./actions.ts`, ver
  sección "Server Actions") para leer/escribir, típicamente seguidos de
  `router.refresh()`. Desde la techdebt #118 (con la única excepción de
  `FormularioIncidencia.tsx`, cerrada en la sub-issue 120.5 — ver más abajo),
  ya no llaman al SDK de Supabase directamente.
- Patrón repetido: cada entidad administrable tiene un par
  `FormularioX.tsx` (alta) + `FilaX.tsx` (edición/borrado inline), listado
  por la página `page.tsx` correspondiente.
- `PantallaSesion.tsx` concentra toda la lógica de la pantalla del
  entrenador: contadores de balones, reasignación, nota de horario,
  cancelación y finalización.

## APIs (Route Handlers)

Todas viven en `app/api/*/route.ts`, corren en el servidor y usan
`crearClienteSupabaseServidor()` para identificar al usuario y, cuando hace
falta saltarse el RLS, `crearClienteSupabaseAdmin()` (service role key).

| Ruta | Método | Auth | Qué hace |
|---|---|---|---|
| `/api/entrenadores` | POST | admin o secretaria (`gestionarPersonas`; `gestionarAdministradores` para `rol` admin/secretaria/director_tecnico/responsable_material, features #581/#603/#604) | Invita a un entrenador o, con `rol: 'admin'`/`'secretaria'`/`'director_tecnico'`/`'responsable_material'` en el body, a otro administrador, a una secretaria, a un director técnico o a un responsable de material: comprueba (vía `lib/db/`, techdebt #151) que quien llama es admin y que el nombre/email no estén repetidos, crea la persona + el usuario + la fila de `persona_roles` con el rol pedido (sin `password_hash`, issue #247) y envía el email de invitación con `enviarInvitacion()` (identidad propia desde la 120.4, issue #180). |
| `/api/deportistas` | POST | admin o secretaria (`gestionarPersonas`, feature #581) | Invita a un deportista (issue #250): mismo patrón que `/api/entrenadores` (persona + usuario + `persona_roles(rol='deportista')` + `enviarInvitacion()`), en ruta propia porque `/api/entrenadores` da de alta explícitamente admin/entrenador. Alimenta la lista de "deportistas disponibles" de `app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts` (issue #249). Feature #579: `fechaNacimiento` obligatoria y cuenta opcional (`crearCuenta`), rechazada a un menor de 14; con `personaId` crea solo la cuenta de un deportista ya existente que ha cumplido 14. Bugfix #668: con el nombre y apellidos iguales o casi iguales (2 letras o menos) que una persona existente responde 409 con `posiblesDuplicados` (no crea nada) salvo `confirmarHomonimo`; `personaExistenteId` añade el rol `deportista` a esa persona (400 si ya lo tiene). |
| `/api/exportar-horarios` | GET | admin | Genera un CSV (formato español, `;`, BOM UTF-8) con la plantilla semanal planificada vigente (vía `lib/db/`, techdebt #154). |
| `/api/importar-horarios` | POST | admin | Parsea un CSV subido, resuelve nombres → IDs, valida conflictos de horario fila a fila, inserta `horarios_planificados` (vía `lib/db/`, techdebt #154 — una `conTransaccion` por fila insertada). Pabellón/cancha no disponible (issue #260): rechaza la fila, comprobado antes que ningún solapamiento. Colisión de cancha con un horario existente o del propio CSV: rechaza la fila (`estado: 'error'`), salvo que coincida exactamente con un único horario de otro equipo, que se importa como entrenamiento compartido (feature #827, `estado: 'aviso'`, `parejaCompartible` + `actualizarComparticionHorario`). El propio equipo ya entrenando a la vez en otra cancha (issue #164): no rechaza, importa la fila igual marcada `estado: 'aviso'`. |
| `/api/importar-deportistas` | POST | `gestionarPersonas` **y** `gestionarDeportivo` (en la práctica, admin — feature #637) | Alta masiva de deportistas desde CSV (`lib/csv.ts` + `lib/deportista/importarDeportistas.ts`): una `conTransaccion` por fila con `insertarDeportista()` y, si trae equipo, `darDeAltaEnEquipo()` — persona, cuenta y alta en equipo enteras o nada. Mismas reglas que `/api/deportistas` (lógica compartida en `lib/deportista/altaDeportista.ts`); equipo inexistente o de temporada cerrada, posición no válida/repetida, dorsal sin equipo, o nombre y apellidos iguales o casi iguales que una persona existente o que una fila anterior (bugfix #668) → `estado: 'error'`. La invitación por email va tras confirmar la fila; si falla, la fila queda en `estado: 'aviso'`. |
| `/api/cerrar-sesiones-vencidas` | POST | secreto compartido (`CRON_SECRET`) | Cierra sesiones vencidas hace más de 60 minutos (issue #32, `lib/cerrarSesionesVencidas.ts`). Sin sesión de usuario — es infraestructura de mantenimiento, pensada para un cron externo. |
| `/api/actualizar-partidos-jugados` | POST | secreto compartido (`CRON_SECRET`) | Actualización automática del resultado de los partidos jugados (feature #601, `lib/competiciones/actualizarPartidosJugados.ts`): intentos a los 120, 150 y 180 minutos de empezar y alerta en Operaciones si después sigue sin resultado. Pensado para un cron cada ~10 minutos (`.github/workflows/actualizar-partidos-jugados.yml`, `schedule` retirado hasta el despliegue). Devuelve competiciones sincronizadas, errores y alertas creadas. |
| `/api/purgar-datos-vencidos` | POST | secreto compartido (`CRON_SECRET`) | Purga de los plazos de conservación de `compliance/09` (feature #585, `lib/compliance/purgarDatosVencidos.ts`: `purgar_datos_vencidos()` + fotos de incidencias en Storage). Devuelve cuántas filas ha tocado cada regla. |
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
`Authorization: Bearer <CRON_SECRET>`", no algo específico de GitHub. El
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
misma `crearClienteSupabaseServidor()` (cookies de servidor, misma sesión
que ya usan los Server Components) y, cuando hace falta, el `user.id` de la
sesión — nunca confiado del cliente. Los avisos por email que antes viajaban
por `fetch()` a una ruta API intermedia se llaman ahora directamente desde
la Server Action (`lib/notificarIncidencia.ts`, sin bloquear —
`.catch(() => {})`), mismo patrón que ya usaba `lib/generarSesiones.ts`.

| Módulo | Fichero | Funciones | Sustituye a |
|---|---|---|---|
| Auth | `lib/actions/auth.ts` (primer fichero del repo con este patrón) | `cerrarSesion`, `iniciarSesion`, `solicitarRecuperacion`, `restablecerContrasena` | `login`, `recuperar-contrasena`, `restablecer-contrasena`, `MenuUsuario` (feature #723; antes `BotonCerrarSesion`/`BotonCerrarSesionAdmin`), `FilaCerrarSesionMas` |
| Cuenta propia (feature #723) | `lib/actions/cuentaPropia.ts` | `guardarDatosCuentaPropia`, `enviarEnlaceCambioContrasena` — cualquier rol, siempre la cuenta de la sesión | `useCuentaPropia` ("Mi cuenta" de las cuatro áreas y Ajustes › Administrador) |
| Pabellones | `app/admin/pabellones/actions.ts` | `crearPabellon`, `actualizarPabellon`, `borrarPabellon`, `crearCancha`, `actualizarCancha`, `borrarCancha`, `cerrarPabellon`, `reabrirPabellon`, `cerrarCancha`, `reabrirCancha` (issue #258 — cerrar calcula afectados con `equipos_sesiones_afectados_por_cierre()` e inserta la incidencia en la misma transacción), `obtenerPabellonesExternos` (issue #509 — catálogo de pabellones del club en un proveedor de competiciones activo, vía `obtenerPabellonesDelProveedor`) | `FormularioPabellon`, `FilaPabellon`, `FilaCancha`, `FormularioCancha`, `FormularioCierre`, `SelectorDireccionFederacion` |
| Partidos (admin) | `app/admin/temporadas/actions.ts` | `crearPartido`, `actualizarPartido`, `cambiarEstadoPartido`, `comprobarConflictoHorarioPartido` (issue #346/#348; feature #755: las usa `/admin/partidos`, que las pasa por props a `NuevoPartido`/`PartidosExplorer`) | sección Partidos de `/admin/temporadas/[id]` (retirada en la #755) |
| Equipos | `app/admin/temporadas/[id]/equipos/actions.ts` | `crearEquipo`, `actualizarEquipo`, `borrarEquipo` | `EquiposExplorer`, `FormularioEquipo` |
| Ficha de equipo | `app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts` | `actualizarEntrenadoresEquipo`, `borrarEntrenamientoPuntual`, `comprobarSolapamientoHorarios`, `crearHorarioEquipo`, `guardarHorarioEquipo`, `borrarHorarioEquipo` | `EditarEntrenadoresEquipo`, `FilaEntrenamientoPuntual`, `FilaHorarioEquipo`, `FormularioHorarioEquipo` |
| Horarios (compartido) | `lib/actions/horarios.ts` | `comprobarReasignacionSesionPlanificadaHoy`, `sincronizarEntrenadorSesionPlanificadaHoy` (vía `lib/db/`, techdebt #154) | `useDecisionCambioEntrenador()` (`lib/sincronizarEntrenadorHorario.ts`, issues #71/#79), usado desde `FilaHorarioEquipo` |
| Equipo desde la ficha del deportista (feature #638) | `app/admin/personas/deportistas/[id]/actions.ts` | `asignarEquipoDeportista`, `cambiarEquipoDeportista` (baja del alta anterior + alta nueva en una transacción) — `gestionarPersonas` y `gestionarDeportivo`, solo equipos de la temporada activa; ambas vía `darDeAltaEnEquipo()` (`lib/db/equipoDeportistas.ts`), que impone un solo equipo por temporada en todas las vías de alta. Quitar y editar dorsal/posiciones reutilizan `darDeBajaDeportista`/`guardarDorsalYPosicionesDeportista` de la ficha de equipo | `FichaDeportista`, `ModalEquipoDeportista` (con `CamposDorsalPosiciones`, extraído de `ModalDorsalPosiciones`) |
| Personas | `app/admin/personas/actions.ts` | `actualizarDatosPersona`, `alternarActivoPersona` (vía `lib/db/`, con chequeo explícito de `es_admin()`, techdebt #151) y `enviarEnlaceRestablecerContrasenaPersona(personaId)` (mecanismo propio desde la 120.3, issue #179; exige `gestionarPersonas` desde el bugfix #652 y, desde la feature #646, recibe la persona — no un email — y comprueba `comprobarPermisoSobrePersonas`) y `generarContrasenaTemporalPersona` (feature #646) — issue #276 (épica #24), sustituye a los antiguos `app/admin/{entrenadores,deportistas,familias}/actions.ts` (idénticos salvo el nombre: `usuarios.id` ya identifica a la persona sin necesidad de una función por rol) | `PersonasExplorer`, `BotonRestablecerContrasena` (llave de lista y fichas, feature #646) y `ModalContrasenaTemporal` (confirmar y mostrar una vez; reutilizado por `ModalOperacion`), con `ContrasenaTemporalGenerada` (la contraseña + "Copiar", extraída en la feature #647 y reutilizada por las altas sin email: formularios de alta, `FormularioAnadirTutor`, `ModalCrearCuentaDeportista`), `CamposNombreApellidos` (nombre, primer y segundo apellido — feature #144, formularios de alta y `ModalEditarDatosPersonales`) y `CampoEmailCuenta` (email opcional de la cuenta + `mensajeCuentaCreada()` con el usuario asignado — feature #144, sustituye a `SelectorMetodoAutenticacion`) (`FormularioEntrenador`/`FormularioDeportista`/`FormularioFamilia` siguen fuera de alcance: usan `fetch()` a `/api/entrenadores`/`/api/deportistas`/`/api/familias`, nunca el SDK) |
| Operaciones (admin) | `app/admin/operaciones/actions.ts` | `reasignarOperacion`, `obtenerHistorialOperacion`, `actualizarEstadoIncidencia` (trasladada desde la antigua `app/admin/incidencias/actions.ts`, techdebt #156 — retirada en la #333), `crearTarea`, `actualizarEstadoOperacion` (issue #334, primer tipo — tarea — que se crea y resuelve directamente sobre `operaciones`), `resolverOperacionesEnMasa`, `eliminarOperacionesEnMasa` (issue #567, acciones masivas en una transacción; la segunda borra además las fotos de incidencia del bucket `incidencias` con `lib/supabaseAdmin`), `obtenerUrlFotoIncidencia` (techdebt #590: URL firmada de corta duración de la foto, bucket privado, vía `lib/fotoIncidencia.ts`), `generarContrasenaTemporalDesdeSolicitud` (feature #646: solicitud de restablecimiento de una cuenta sin email → `generarContrasenaTemporalPersona` de Personas, con su `gestionarPersonas`) — todas vía `lib/db/`, admin-only con `es_admin()`, sin función SQL propia | `ModalOperacion`, `ModalNuevaTarea`, `OperacionesExplorer` (barra de acciones masivas) |
| Incidencias (entrenador) | `app/entrenador/incidencia/nueva/actions.ts` | `cargarContextoIncidencia`, `crearIncidencia` (vía `lib/db/`, con `puede_reportar_incidencia()` replicado a mano, techdebt #156; `crearIncidencia` también sube la foto a Storage desde la sub-issue 120.5, issue #181 — ver sección "Autenticación"; desde el bugfix #652 comprueba el permiso antes de subirla, valida tipo y tamaño (máx. 1 MB, `lib/formatoFotoIncidencia.ts`) en el servidor y la borra si la incidencia no llega a crearse) | `FormularioIncidencia` |
| Solicitud (entrenador/tutor) | `lib/operaciones/crearSolicitud.ts` | `crearSolicitud` (issue #335 — segundo tipo de `operaciones`, tras tarea, que se crea fuera de `/admin`; chequeo explícito de rol con `obtenerIdentidad()`/`tieneRol()`, vía `lib/db/`) — un único fichero compartido, no uno por rol. Issue #347: parámetro opcional `partidoId` — comprueba que quien pide es asignado/responsable/principal/segundo del partido (feature #587) y su `estado` y mueve `partidos.estado` a `solicitud_aplazamiento` en la misma transacción | `FormularioSolicitud` (`app/entrenador/solicitud/nueva/FormularioSolicitud.tsx`, reimportado sin cambios desde `app/familia/solicitud/nueva/page.tsx`, sin `partidoId`); `PantallaPartido` (`app/entrenador/partido/[id]`, con `partidoId`) y, desde la feature #599, el detalle de un visitante en Hoy — ambos vía `AccionesPartidoEntrenador` |
| Solicitud de restablecimiento (feature #646) | `lib/auth/recuperacion.ts` | `registrarSolicitudRestablecimiento` — `tipo = 'solicitud'` sin `creador_id`, con `persona_id`, Administración, descripción con el prefijo `MARCADOR_SOLICITUD_RESTABLECIMIENTO` (`lib/operaciones/solicitudRestablecimiento.ts`, que da también la condición SQL para identificarla); una abierta por persona como máximo | `solicitarRecuperacion()` |
| Página huérfana (issue #310) | `lib/operaciones/registrarPaginaHuerfana.ts` | `registrarPaginaHuerfana` — tercera fuente de `tipo = 'alerta'` en `operaciones`, junto a `detectarAlertasEntrenamientoInsuficiente()`; a diferencia de esa, se dispara al vuelo (una fila por visita, sin deduplicar) en vez de por barrido bajo demanda. Desde la #570 no inserta nada si la alerta `pagina_no_encontrada` está desactivada | `PaginaNoEncontrada` (`app/PaginaNoEncontrada.tsx`) |
| Intentos de acceso repetidos (techdebt #654) | `lib/auth/limiteIntentos.ts` | `registrarFalloLogin` — quinta fuente de `tipo = 'alerta'`: al tercer bloqueo en 24 horas de una cuenta existente, una alerta con su `persona_id` (como mucho una al día: el tercer bloqueo dura 24 horas). No inserta nada si la alerta `intentos_acceso_repetidos` está desactivada | `iniciarSesion` (`lib/actions/auth.ts`) |
| Configuración de alertas (issue #570) | `lib/operaciones/configuracionAlertas.ts` | `CATALOGO_ALERTAS` (código/nombre/descripción de cada alerta automática), `obtenerConfiguracionAlertas`, `alertaActiva` (sin fila → activa) sobre `configuracion_alertas` | `detectarAlertasEntrenamientoInsuficiente`, `registrarPaginaHuerfana`, `detectarAlertasInvitacionNoAceptada`, `registrarFalloLogin`, `app/admin/operaciones/page.tsx`, `ModalConfigurarAlertas` |
| Visibilidad de operaciones (features #603/#604) | `lib/operaciones/visibilidad.ts` | `filtroOperacionesVisibles(client)` (condición SQL sobre `operaciones o`: `true` con `gestionarClub`; con `accederOperaciones`, la unión de los ámbitos (`AMBITOS`) de los roles del usuario — director técnico: área "Dirección Técnica"; responsable de material: área "Material" o incidencia de subtipo `material` —, más responsable o creador con ese rol; `null` sin acceso) y `comprobarOperacionesVisibles(client, ids)` | `app/admin/operaciones/page.tsx` y `actions.ts`, `lib/resumen/obtenerOperacionesPendientes.ts` |
| Invitación no aceptada (feature #585) | `lib/operaciones/detectarAlertasInvitacionNoAceptada.ts` | `detectarAlertasInvitacionNoAceptada` — cuarta fuente de `tipo = 'alerta'`: un único `INSERT ... SELECT` por cada cuenta activa de hace 30 días o más sin ningún login, de una persona de alta; idempotente por `persona_id` | `app/admin/operaciones/page.tsx` |
| Baja, supresión y exportación (feature #585) | `app/admin/personas/actions.ts`, `lib/compliance/exportarDatosPersona.ts` | `darDeBajaPersona`/`reactivarPersona`/`exportarDatosPersona` (`gestionarPersonas` sobre esa persona) y `suprimirPersona` (`suprimirPersonas`, llama a `suprimir_persona()`); `obtenerDatosExportablesPersona` arma el JSON | `BloqueProteccionDatos` (`app/admin/personas/`), en las fichas de deportista, entrenador y familia (uno por tutor) |
| Purga (feature #585) | `lib/compliance/purgarDatosVencidos.ts` | `purgarDatosVencidos` — `purgar_datos_vencidos()` como sistema y, después, las fotos de incidencias resueltas hace más de un año (primero Storage, luego `foto_ruta = null`) | `app/api/purgar-datos-vencidos/route.ts` |
| Cuadrante | `app/entrenador/cuadrante/actions.ts` | `cancelarCuadrante`, `deshacerCancelacionCuadrante` (vía `lib/db/`, techdebt #155) | `BotonCancelarCuadrante`, `BotonDeshacerCuadrante`, `BotonDeshacerCancelacion` (reutiliza `deshacerCancelacionCuadrante`, `modo: 'sesion'`); `BotonBorrarPuntual` reutiliza `borrarEntrenamientoPuntual` del módulo equipos, sin duplicarla |
| Sesión | `app/entrenador/sesion/[id]/actions.ts` | `actualizarBalonesRecibidos`, `actualizarBalonesPerdidos`, `reasignarSesion`, `guardarNotaHorario`, `cancelarEntrenamientoSesion`, `deshacerCancelacionSesion`, `finalizarSesion` | `PantallaSesion` |
| Partido (entrenador) | `app/entrenador/partido/[id]/actions.ts` | `actualizarBalonesEntregados`, `actualizarDevolucionBalones` (issue #347, vía `lib/db/`, mismo criterio de comprobación explícita en código que `sesion/[id]/actions.ts`, techdebt #171 — replican la policy "Entrenador actualiza su partido o admin todos"; solo si `es_local = true`) | `PantallaPartido` (`app/entrenador/partido/[id]`) |
| Puntual | `app/entrenador/puntual/actions.ts` | `cargarDatosEntrenamientoPuntual`, `comprobarConflictoHorarioPuntual`, `crearEntrenamientoPuntual` | `app/entrenador/puntual/page.tsx` |
| Utilidad | `lib/origenPeticion.ts` | `origenActual()` | construye el enlace de recuperación (`lib/auth/recuperacion.ts`) a partir de `headers()`, usado por `solicitarRecuperacion()` y `enviarEnlaceRestablecerContrasenaPersona()` |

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
las pide un usuario sin sesión; ver bug "no se ve el escudo en login" en
`docs/TODO.md`). Desde la sub-issue 120.2 (issue #178) resuelve la sesión con
el mecanismo de identidad propia (`buscarSesionPorToken()`,
`lib/auth/sesion.ts`) sobre la cookie `sesion_token` en vez de refrescar la
sesión de Supabase — hashea el token de la cookie con `hashToken()`
(`lib/auth/tokenHash.ts`, la misma función que usa `crearSesion()`) y aplica
dos reglas:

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
issue #8 en producción (ver `docs/TODO.md`), cuando la comprobación de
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
pero sin ningún hook propio colgando de ella; solo lo sigue usando algún
test que necesita ese mecanismo concreto de Supabase Auth por otro motivo
(p. ej. `tests/rpc/politicasLecturaAutenticados.test.ts`, que comprueba que
un JWT real de Supabase ya no da ninguna identidad especial vía PostgREST).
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
recuperación, sin enviar el email). Cada intento bloqueado en login o
recuperación queda auditado en `historial_intentos_acceso_bloqueado` — ver
`docs/DATABASE.md`.

**Infraestructura de identidad propia (issue #177, sub-issue 120.1 de la
épica 120 "sustituir Supabase Auth"):** `lib/auth/contrasena.ts`
(`hashContrasena`/`verificarContrasena`, `node:crypto` `scryptSync` +
`timingSafeEqual`, formato `salt:hash` en hex) y `lib/auth/sesion.ts`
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
(`crearPabellon`, `actualizarPabellon`, `borrarPabellon`, `crearCancha`,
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
la policy de INSERT de `incidencias` (`puede_reportar_incidencia()` +
`reportado_por = app_current_user_id()`), así que se replica llamando a
`puede_reportar_incidencia()` explícitamente antes del INSERT/lectura — único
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
páginas de `/admin`, `exigirPermiso(permiso)` (sin él, redirige a la ruta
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
- `DATABASE_URL_APP` (feature #583 — conexión de `lib/db/pool.ts` con el rol `app_voleibol`, no propietario y sujeto a RLS; obligatoria, sin fallback a `DATABASE_URL`. En Producción, por el pooler con usuario `app_voleibol.<ref>`; ver docs/CI.md)
- `FMVB_API_BASE_URL` (issue #360 — URL base de la API de intranet.fmvoley.com que consume `FMVBAdapter`, `lib/competiciones/proveedores/FMVBAdapter.ts`; API sin autenticación). Issue #460: también la usa `obtenerEscudoFMVB()` del mismo fichero (`GET /api/escudos/[proveedor]/[clubIdExterno]`).
- `RFEVB_API_BASE_URL` (issue #505 — URL base de la API de rfevb.fontventa.com que consume `RFEVBAdapter`, `lib/competiciones/proveedores/RFEVBAdapter.ts`; API sin autenticación, mismo criterio que `FMVB_API_BASE_URL`). También la usa `obtenerEscudoRFEVB()` del mismo fichero.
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

`.env.club.example` (feature #785) es la plantilla versionada de un club, con el origen de cada variable; excepción explícita al `.env*` de `.gitignore`.

Los tests fijan valores ficticios de `SMTP_*` en `tests/setup/config.ts` (nodemailer está mockeado, nunca se conecta).

`vercel.json` (techdebt #586) solo fija la región de las funciones, `dub1` (Dublín, UE, junto a Supabase `eu-west-1`).
