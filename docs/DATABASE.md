# Base de datos (Supabase / PostgreSQL)

> Referencia técnica del esquema vigente.
>
> Este documento describe exclusivamente la estructura y el comportamiento actual de la base de datos.
> No documenta la historia de bugs, migraciones ni decisiones descartadas.
> Para el contexto histórico consultar `docs/PROJECT_HISTORY.md`.

**Fuente de verdad:** `docs/schema.sql`

Ningún cambio en este documento puede introducir tablas, columnas, funciones o políticas que no existan previamente en `docs/schema.sql`.

---

# Arquitectura

## Motor

- PostgreSQL
- Supabase
- Row Level Security (RLS)
- Funciones `SECURITY DEFINER`

## Estado actual

| Área | Estado |
|---|---|
| RLS | Activo en todas las tablas y real desde la feature #583: la app conecta con el rol `app_voleibol` (no propietario). Toda tabla tiene políticas reales por club, rol y función (techdebt #892) — ver sección "Row Level Security" |
| Auth | Identidad propia (sesiones, tokens de recuperación, invitación y cambio de email, límite de intentos) sobre tablas que solo toca el camino de sistema; `auth.users` existe por la plataforma pero nada cuelga de ella — ver `docs/ARCHITECTURE.md` §«Autenticación» |
| Driver servidor | PostgreSQL (`pg`) |
| Cliente web | Ninguno: ni el navegador ni el servidor consultan por PostgREST. El SDK de Supabase solo se usa para Storage (ver «Supabase SDK (solo Storage)») |
| Migraciones | `node-pg-migrate` (`migrations/`) |

---

# Modelo de datos

## Tablas principales

| Tabla | Responsabilidad |
|---|---|
| clubes | Entidad raíz del club (issue #240); un único club por base de datos, sembrado en la migración, sin multi-tenant real. Desde la techdebt #784 la migración siembra un club **genérico** (`nombre = 'Club nuevo'`, sin datos del responsable ni imágenes): cada club es una base propia y sus datos los pone la instalación; las bases migradas antes (Producción del piloto, local) conservan los del club piloto, y la base de los tests los recibe de `tests/setup/clubPiloto.ts`. Desde la feature #575 (épica #572, Compliance RGPD), datos del club como responsable del tratamiento: `razon_social`, `cif`, `domicilio`, `email_proteccion_datos` y `dpd_contacto` (todas `text`, nullables — un club nuevo puede no tenerlos aún; `dpd_contacto` es opcional, el club no está obligado a tener DPD). Rellenas para el club piloto por la propia migración hasta la techdebt #784, que quitó ese `UPDATE` (en una base nueva quedan vacías); sin pantalla de edición hasta la futura épica de "Ajustes". La página de privacidad (#577) no las lee al pintarse: la migración que publica cada versión de `textos_legales` copia estos datos dentro del texto (cambiarlos exige una versión nueva). `obtenerResponsableTratamiento()` (`lib/club.ts`) las devuelve, hoy sin llamadores en la app. Desde la feature #672 (Ajustes › Identidad), editables desde la app con `guardarIdentidadClub()`: `nombre_corto` (`NOT NULL`; línea grande de cabecera y login, inicializado con la heurística anterior de `partirNombreClub`), `subtitulo`, `ciudad`, `email_contacto`, `telefono`, `web`, `descripcion`, `numero_registro`, `fecha_constitucion` (`date`), `red_instagram`/`red_x`/`red_facebook`/`red_youtube` (solo el usuario, sin URL) y `login_imagen_url`; reutiliza `escudo_url` y `cif`. Las dos URLs de imagen apuntan al bucket público `club` o a un fichero suelto de `public/` (`/<fichero>`; lo admite `leerContenidoImagenClub`, pero desde la techdebt #916 `public/` ya no tiene imágenes de club: el club piloto tiene las suyas en el bucket); `NULL` = sin imagen. Validación solo en código (`lib/identidadClub.ts`), sin `CHECK`. Desde la feature #673 (Ajustes › Apariencia), `paleta` (`jsonb`, nullable, `CHECK` de que sea un objeto): `{ rol: "#RRGGBB" }` con los roles de `lib/paletaClub.ts` (primario, secundario, acento, fondo, tarjetas, textoSecundario, bordes); `NULL` = paleta por defecto de `@theme` (también la que se guarda al restaurar). La escribe `guardarPaletaClub()` y la lee `obtenerPaletaClub()` para `app/layout.tsx`; formato y contraste se validan en código. Desde la feature #674 (Ajustes › General), `duracion_entrenamiento_minutos` (`integer NOT NULL DEFAULT 90`, `CHECK` 15–180, los límites de `lib/duracionEntrenamiento.ts`): hora de fin que precargan el alta de horario planificado y la de entrenamiento puntual; nunca se aplica a eventos existentes (los `coalesce(duracion_minutos, 90)` de las funciones SQL no la leen). La escribe `guardarAjustesGenerales()` y la lee `obtenerDuracionEntrenamientoClub()`. Desde la feature #819 (migración `1792086381489_819-orden-aleatorio-patrocinadores`), `patrocinadores_orden_aleatorio` (`boolean NOT NULL DEFAULT false`): «Orden aleatorio» de Ajustes › Patrocinadores — `true`, el login, la cabecera y el pie barajan los patrocinadores activos en cada carga; `false`, en su `orden`. La escribe `cambiarOrdenAleatorioPatrocinadores()` y la leen `obtenerAjustesPatrocinadores()`/`obtenerPatrocinadoresAMostrar()` (`lib/obtenerPatrocinadores.ts`). Desde la feature #720 (migración `1793100000000_720-zona-horaria-club`), `zona_horaria` (`text NOT NULL DEFAULT 'Europe/Madrid'`, `CHECK clubes_zona_horaria_valida`: tiene que existir en `pg_timezone_names`): zona IANA del club, la de todas las fechas y horas; la escribe `guardarAjustesGenerales()` (y la importación de configuración), la leen `obtenerClubActual()`/`obtenerZonaClub()` y, en SQL, `zona_horaria_club()`. La vista `web_publica_club` la expone para `datos.json`. Desde la feature #1020 (migración `1795200000000_1020-nombre-app-club`), `nombre_app` (`text`, nullable, sin `CHECK`; máx. 30 caracteres validados en `lib/identidadClub.ts`): nombre con el que se instala la aplicación en el móvil (`short_name` del manifiesto y título de iOS); `NULL` = `nombre_corto`. La escribe `guardarIdentidadClub()` (y la importación de configuración) y la leen `obtenerNombreAppClub()` y `obtenerIdentidadClub()`. Desde la feature #1108 (migración `1796000000000_1108-marcador-directo-club`), `marcador_directo` (`boolean NOT NULL DEFAULT false`): «Marcador en directo» de Ajustes › General. La escribe `guardarAjustesGenerales()` y la lee `obtenerMarcadorDirectoClub()`; para saber si la función está disponible se usa `marcadorDisponible()` (`lib/marcador/disponible.ts`). No entra en «Exportar configuración»: depende de la credencial de cada instalación. |
| temporadas | Curso deportivo (p. ej. "2026/2027") que agrupa a los equipos; un equipo con el mismo nombre en dos temporadas distintas es un equipo distinto (issue #248) |
| personas | Datos propios de alguien relacionado con el club (nombre, fecha de nacimiento, teléfono); no toda persona tiene por qué tener usuario (issue #247) — en particular un deportista menor de 14 (feature #579). Desde la feature #144, el nombre va en tres columnas: `nombre_pila` y `primer_apellido` (`NOT NULL`) y `segundo_apellido` (nullable); `nombre` es la columna **generada** (`STORED`) con el nombre completo — todas las lecturas siguen usando `nombre`, pero nunca se escribe. Ya **no es único** (se retiró `personas_nombre_unico`: puede haber homónimos). La migración partió los nombres existentes (con una función auxiliar que retiró la techdebt #898): segundo apellido = última palabra, primer apellido = penúltima, "de"/"del"/"de la"/"de las"/"de los" con el apellido que les sigue, el resto = nombre. `fecha_nacimiento_solo_anio` (feature #579): si solo se conoce el año, `fecha_nacimiento` guarda el 31/12 y se muestra "2012" en vez de la fecha completa. `mayor_de_14_sin_fecha` (feature #622): sin fecha de nacimiento, el admin ha declarado que ya ha cumplido 14 (permite la cuenta propia y quita el acuse del tutor en su nombre); `CHECK personas_mayor_de_14_sin_fecha_chk`: solo sin fecha — si hay fecha, manda la fecha. `fecha_baja` (`date`, feature #585): baja lógica — la persona deja de estar activa (cuenta desactivada, altas de equipo cerradas) y la fecha arranca los plazos de conservación de `compliance/09`. `suprimida_en` (feature #585): la persona se ha suprimido con `suprimir_persona()` — la fila sigue, anonimizada ("Persona suprimida · " + los 8 primeros caracteres del id — `nombre_pila` "Persona suprimida", `primer_apellido` "·" y `segundo_apellido` el fragmento del id desde la feature #144; el sufijo venía de cuando `nombre` era único; sin contacto ni fecha de nacimiento, ni `mayor_de_14_sin_fecha`), para no romper el histórico; sin roles, no aparece en Admin › Personas. `CHECK personas_suprimida_con_baja_chk`: suprimida implica `fecha_baja` |
| datos_federativos_persona | Datos federativos de una persona, 1:1 con `personas` (feature #582, épica #572): `persona_id` (PK, FK `personas`, `ON DELETE CASCADE`), `dni` (`text`, `NULL`) y `created_at`. Separados de `personas` para poder aplicar permisos y RLS por categoría de dato; las licencias (número y estado) irán aquí cuando exista ese módulo. Sin fila = sin datos: `actualizarDatosPersona()` hace upsert al editar. La fecha de nacimiento se queda en `personas` (de ella salen la categoría y la edad). RLS con las mismas policies que `personas` (`puede_gestionar_personas()`, o la propia persona para leer) |
| usuarios | Cuenta de acceso (email y/o nombre de usuario) de una persona — no toda persona tiene una. Desde la issue #502, `email` es nullable. Desde la feature #144, `username` es `NOT NULL`, único case-insensitive y siempre en minúsculas (`CHECK usuarios_username_minusculas_chk`), y **nominal**: lo asigna la base de datos (trigger `asignar_username_nominal`, `BEFORE INSERT`, si llega NULL — la app nunca lo envía) como nombre.AAABBB (`username_nominal_base()`: nombre de pila sin espacios + "." + tres primeras letras de cada apellido sin contar partículas, sin tildes, solo letras — María Pérez Gómez → `maria.pergom`, José Luis García Rodríguez → `joseluis.garrod`) seguido del primer número libre si ya existe (`maria.pergom1`…, `generar_username_nominal()`); al cambiar el nombre o los apellidos de la persona lo recalcula el trigger `recalcular_username_nominal` (se conserva si sigue correspondiendo a la nueva base). La migración regeneró el de todas las cuentas existentes, también las que solo tenían email, por orden de creación. `CHECK usuarios_email_o_username_chk` sigue, ya redundante. La contraseña y la cuenta de Google vinculada (que se asocia solo por coincidencia de email en el primer login con Google, nunca crea una cuenta nueva) no están aquí: viven en `credenciales_usuario` (techdebt #1041). `email` no lo lee `app_voleibol` de la tabla: se lee por la vista `usuarios_completos` (ver «Datos personales de mínimo privilegio»). `debe_cambiar_contrasena` fuerza el cambio de contraseña en el primer login de una cuenta dada de alta solo con usuario (creada con una contraseña temporal aleatoria desde la feature #647 — antes, la fija `PASSWORD` — proxy.ts bloquea cualquier pantalla hasta que la cambie) |
| persona_roles | Relación de una persona con el club, catalogada; una misma persona puede acumular varios roles simultáneos. Roles: `admin`, `secretaria`, `director_tecnico`, `tesorero`, `responsable_material`, `arbitro` (feature #831), `entrenador`, `tutor`, `deportista` |
| equipos | Equipos del club. `categoria` (`equipos_categoria_check`, ampliado en la feature #630 con `benjamin`, `primera_nacional` y `superliga1`): `benjamin`, `alevin`, `infantil`, `cadete`, `juvenil`, `junior`, `senior`, `primera_nacional`, `superliga2`, `superliga1` — en ese orden de jerarquía, que es el de `CATEGORIAS` en `lib/clasificacionEquipos.ts` |
| equipo_deportistas | Pertenencia de un deportista a un equipo, con histórico de alta/baja (issue #249); incluye `dorsal_camiseta` (issue #281) y `capitania` (feature #640) |
| equipo_deportista_posiciones | Posiciones de juego de una asignación a equipo — varias filas por asignación, un deportista puede ser polivalente (issue #281) |
| familias | Unidad familiar (issue #302), separada del rol de sus tutores |
| credenciales_usuario | Credenciales de una cuenta (techdebt #1041): `usuario_id` (PK, FK `usuarios` `ON DELETE CASCADE`), `password_hash` (NULL: invitación sin aceptar o cuenta solo de Google) y `google_id` (NULL, único: cuenta de Google vinculada). Solo la toca el camino de sistema (política `"Solo el camino de sistema"`): ninguna cuenta con sesión, ni la de un admin, las lee ni las escribe. Quien gestiona personas solo puede *fijar* una contraseña con `fijar_contrasena_usuario()` y quitar la verificación en dos pasos con `quitar_segundo_factor_usuario()`; nadie salvo el sistema las lee. `estado_credenciales_usuario()` dice si la cuenta tiene contraseña, Google o verificación en dos pasos (`tiene_segundo_factor`), sin devolver la credencial. Verificación en dos pasos (techdebt #1056, `docs/ARCHITECTURE.md` §Autenticación): `totp_secreto_cifrado` (el secreto TOTP cifrado con AES-256-GCM y la clave `TOTP_CLAVE_CIFRADO` del servidor; con `totp_activado_en` NULL, un alta sin confirmar — `CHECK credenciales_usuario_totp_activado_chk`: activada, siempre con secreto), `totp_activado_en`, `totp_ultimo_paso` (paso de 30 s del último código aceptado, `CHECK` ≥ 0: ese y los anteriores ya no valen) y `totp_codigos_recuperacion` (`text[]`, `NOT NULL DEFAULT '{}'`: sha256 de los códigos de recuperación que quedan, `CHECK` como mucho 10) |
| familia_tutores | Vínculo entre una familia y sus tutores (personas con rol `tutor`), con contacto principal (issue #302) |
| familiares_deportista | Vínculo entre una familia y sus hijos deportistas (issue #251, reapuntado a `familias` en la #302) |
| pabellones | Instalaciones. Feature #843 (migración `1792220000000_843-pabellones-tipo-imagen-descripcion`, aditiva): `tipo` (`text` NOT NULL, `'pabellon'` por defecto, `CHECK` `pabellones_tipo_valido`: `pabellon` o `exterior`), `descripcion` (`text`, opcional, `CHECK` `pabellones_descripcion_longitud` ≤ 500 caracteres) e `imagen_url` (`text`, opcional: URL pública del bucket `club`, tipo de imagen `pabellon`; la sustituye/borra `cambiarImagenPabellon`/`borrarPabellon` de `app/admin/pabellones/actions.ts`). Los existentes quedan como `pabellon`, sin descripción ni imagen. Sin RLS nueva (las policies y los `GRANT` son de la tabla) |
| canchas | Pistas del pabellón (nombre, disponibilidad y cierre) |
| canchas_balones | Feature #845 (migración `1792240000000_845-canchas-balones-por-tipo`): cantidad **esperada** de balones de una cancha, una fila por `(cancha_id, tipo_balon)` (`ON DELETE CASCADE`; `tipo_balon` en minúsculas y `cantidad >= 0`). Sin fila = «sin configurar», distinto de una fila con 0. Sustituye a las columnas `canchas.balones_v4000`/`balones_v5000` (eliminadas; la migración copia solo las cantidades > 0). No es inventario: `balones_disponibles_cancha()` resta de ella lo perdido en `sesiones` y `partidos` y, desde la feature #267, lo que faltaba al iniciar un entrenamiento (incidencia `inicio` abierta) y suma lo repuesto (incidencias `fin`/`partido` resueltas). Tipos admitidos por la aplicación: catálogo `lib/pabellones/tiposBalon.ts` |
| pabellon_checklist_items | Feature #450 (migración `1792400000000_450-checklist-cierre-pabellon`): elementos de la checklist de cierre de un pabellón (depende del pabellón, no de la cancha): `texto` (1-120), `requiere_foto`, `orden`. `ON DELETE CASCADE` desde `pabellones`. Sin elementos, el pabellón no pide checklist |
| cierres_pabellon | Feature #450: una fila por pabellón y día (`UNIQUE (pabellon_id, fecha)`, fecha en la zona del club). `pendiente` = la tiene asignada `asignado_a` (por reasignación o por cierre automático #32); `completado` con `completado_en`/`completado_por`. `asignado_a` y `completado_por` son FK a `usuarios` con `ON DELETE SET NULL` (bugfix #886): al suprimir a la persona el cierre se conserva y «Ver cierres» muestra «persona suprimida»; uno pendiente queda pendiente de nadie y solo un admin puede completarlo |
| cierres_pabellon_items | Feature #450: lo marcado en cada cierre. `texto`/`requiere_foto`/`orden` son una copia del elemento al cerrar (no cambia si el admin lo edita o borra después; `item_id` pasa a NULL). `foto_ruta` (bucket privado `incidencias`, prefijo `cierres/`) y `foto_en` (hora del servidor al subirla) |
| horarios_planificados | Plantillas semanales |
| eventos | Cabecera común a cualquier actividad del calendario (issue #325, Fase 3 del análisis #239 — completada); `sesiones` y, desde la #345, `partidos` cuelgan de ella vía `evento_id` (`UNIQUE`, 1:1 cada una). Es la única fuente de verdad para `tipo`/`equipo_id`/`pabellon_id`/`cancha_id`/`fecha_hora`/`duracion_minutos`/`horario_planificado_id`/`motivo_cancelacion`/`conflicto_aviso`/`estado` (del calendario) — `crear_entrenamiento_puntual()` y `generarSesiones.ts` crean el evento explícitamente antes de la sesión; ya no hay ningún trigger que lo haga por ellos. `cancha_id` es nullable desde la #345: un partido de visitante no tiene pista propia del club. Feature #841: un partido local ocupa cancha según cómo esté guardado su evento — `cancha_id` (una), filas de `evento_canchas` (varias) o `pabellon_id` sin cancha ni filas (el pabellón completo, lo normal); `evento_ocupa_cancha()` unifica las tres. El pabellón donde ocurre el evento es `pabellon_efectivo(cancha_id, pabellon_id)` (ver «Pabellón efectivo»). `tipo` admite `entrenamiento`, `partido` y `torneo` (`eventos_tipo_check`); `torneo` está reservado para el análisis #238 y ningún código lo usa todavía |
| evento_canchas | Feature #841 (migración `1792233458947_841-partidos-ocupan-cancha`): canchas concretas que ocupa un partido cuando no son el pabellón entero ni una sola. `evento_id` (`ON DELETE CASCADE`), `cancha_id` (`ON DELETE CASCADE`), clave `(evento_id, cancha_id)`. Sin filas, manda `eventos.cancha_id` o `eventos.pabellon_id` |
| sesiones | Lo específico de la ejecución de un entrenamiento: `entrenador_asignado_id`/`entrenador_real_id`, balones, `tipo_balon`, `observaciones`, `nota_horario_real`, y su propio `estado` (pendiente/en_curso/finalizada/cancelada, distinto del estado del calendario en `eventos`) |
| partidos | Partido de un equipo del club (#345): lo gestionan Administración (`/admin/partidos`), el entrenador (`/entrenador/partido`) y el cuadrante. Cuelga de `eventos` vía `evento_id` (mismo patrón que `sesiones`) — `equipo_id`/`cancha_id`/`fecha_hora` se leen de `eventos`, no de `partidos`. Propio de `partidos`: `rival`, `entrenador_id`, `es_local` (si se juega en instalaciones del club o de visitante), `lugar` (texto libre: pabellón rival si `es_local = false`; desde la feature #634 también en un partido local sincronizado — FMVB/RFEVB/CSV guardan el pabellón del proveedor, porque ese partido no tiene `eventos.cancha_id` — y se muestra como "Local · <lugar>" con `lib/partidos/lugarPartido.ts`; un partido local manual lo deja `NULL` y usa su cancha), `jornada`/`competicion` (texto libre — issue #345/análisis #291, rellenado a mano en un partido manual; desde la issue #357/#360 una sincronización real también lo rellena, `FMVBAdapter.getFixtures` vía `FixtureDTO.jornada`), balones (`balones_entregados`/`todos_devueltos`/`balones_no_devueltos`/`tipo_balon`, sin sentido salvo `es_local = true` — documentado aquí, no forzado con `CHECK`), `estado` con catálogo propio de organización de club (`pendiente_programacion`/`confirmado`/`finalizado`/`solicitud_aplazamiento`/`aplazado`/`cancelado`), distinto del `estado` de calendario en `eventos`, y desde la issue #357 `competicion_id` (FK `competiciones`, `NULL`), `external_id` (`NULL`; en una liga, el id del `liga_partido`) y `origen` (`manual`/`sincronizado`, `DEFAULT 'manual'`; el valor `liga` de la #830 se retira en la #833) — el enlace real con una competición sincronizada, en paralelo a `jornada`/`competicion`; desde la issue #467, `sets_favor`/`sets_contra` (`integer`, `NULL`): marcador en sets desde la perspectiva del equipo propio (mismo criterio que `rival`), solo relleno por una sincronización real (`FMVBAdapter`) en un partido `finalizado` — adelanta una porción mínima de "resultado, marcador" del análisis #291 (decisión explícita del usuario; el dorsal de juego por partido está pendiente en #932); desde la issue #488, `set1_favor`/`set1_contra` … `set5_favor`/`set5_contra` (`integer`, `NULL`): puntos por set, mismo criterio "favor/contra" que `sets_favor`/`sets_contra` y misma fuente (`FMVBAdapter`, desde `puntos_local_juego_1..5`/`puntos_visitante_juego_1..5` de `getPartidosByJornada`) — no es un acta de partido, solo el desglose que FMVB ya da para un partido sincronizado; desde la issue #460, `club_id_externo`/`rival_club_id_externo` (`text`, `NULL`): id de club (propio/rival) en el proveedor externo, normalizados a la perspectiva del equipo propio (mismo criterio que `rival`/`sets_favor`), solo rellenos en `origen = 'sincronizado'` — usados por `GET /api/escudos/[proveedor]/[clubIdExterno]` (issue #505, antes `[clubIdExterno]` solo FMVB; proxy de `FMVBAdapter.obtenerEscudoFMVB`/`RFEVBAdapter.obtenerEscudoRFEVB` según el proveedor) para mostrar el escudo real de ambos equipos en "Próximo partido"; desde la feature #587, `entrenador_real_id` (`uuid`, FK `usuarios`, `NULL`): quién lleva el partido tras una reasignación — `entrenador_id` sigue siendo el asignado (el principal del equipo por defecto) y el responsable efectivo es `coalesce(entrenador_real_id, entrenador_id)`, ver "Partidos" más abajo; desde la feature #689, `fecha_por_confirmar` (`boolean NOT NULL DEFAULT false`): la federación ya publica el partido pero aún no lo ha programado (FMVB: hora `0:00`, sin pabellón) — `eventos.fecha_hora` es solo la fecha de referencia de la jornada a las 00:00. Solo la escribe una sincronización (`FixtureDTO.fechaPorConfirmar`); las listas muestran la fecha de la jornada con "Fecha y hora por confirmar" en lugar de la hora (feature #743), las vistas por día u hora lo excluyen y no cuenta para los solapes de entrenador. `partidos.estado = 'pendiente_programacion'` no sirve para esto: es el `DEFAULT` de la columna y lo tienen también partidos manuales con fecha y hora reales; desde la feature #799 (migración `1791999978431_799-info-adicional-partido`), `resultado_manual` (`boolean NOT NULL DEFAULT false`): el marcador (`sets_*`/`setN_*`) de un partido **sincronizado** lo puso a mano un administrador desde «Gestionar partido» (la federación tarda en subirlo o el acta tiene errores) — ninguna sincronización le toca estado ni marcador (ni ante un acta irregular, ni con un marcador válido de la federación) hasta que el organizador pide el resultado oficial de ese partido con «Actualizar resultado» (feature #1022): entonces se descarta el marcador manual, la marca vuelve a `false` y se aplica lo que publique la federación (`liberarResultadoManual`, `lib/competiciones/escrituraPartidosSincronizados.ts`). Mientras está a `true`, la clasificación de su competición lleva asterisco en nuestra fila y la del rival (`marcarResultadosManuales`, `lib/competiciones/filaRivalClasificacion.ts`). Un partido manual con marcador puesto a mano no se marca (no hay resultado oficial que esperar). Y `posicion_propia`/`posicion_rival` (`integer`, `NULL`, `CHECK > 0`): posición de nuestro equipo y del rival en la clasificación con la que llegan al partido — `CompetitionService` las reescribe en cada sincronización solo en los partidos que aún no han empezado (`eventos.fecha_hora > now()`), así quedan fijas al empezar (la clasificación se reescribe entera y no guarda histórico); `NULL` sin jornadas disputadas (ningún equipo con PJ > 0), con el rival no encontrado (por nombre normalizado o por id de club si ese club tiene un único equipo) o en partidos manuales y jugados antes de la #799 Feature #877: `acta_liga` (jsonb, migración `1792800000000_877-acta-liga-visible`) — acta del partido de una liga del club (`ActaLigaClub`: horas, sets, puntos uno a uno, nombres de los equipos y, como dato de la app, el árbitro y quién corrigió), que rellena la sincronización (`LigaAdapter`) solo con el partido `finalizado`. La vista `web_publica_partidos` la expone sin `arbitroInicia`, `arbitroFinaliza` ni `correcciones`. |
| proveedores_competicion | Registro interno backend-only de proveedores de integración con competiciones externas (issue #357, Fase A del análisis #356): `code`/`nombre`/`tipo` (`federacion`/`manual`/`csv`)/`adaptador` (`manual`/`csv`/`fmvb`/`rfevb`, el adaptador TS concreto)/`activo`/`club_id`, y desde la feature #750 `descripcion` (opcional, la que pinta el bloque «Organizadores» de Temporadas). Desde la #750 `nombre` son las siglas (`FMVB`, `RFEVB`) y `descripcion` el nombre largo de la federación (migración `1791727064175_750-siglas-proveedores`; antes `nombre` era el nombre largo). Sembrada con las filas `manual` (proveedor por defecto, sin sincronización real), desde la issue #360 `fmvb` (Federación Madrileña de Voleibol) y desde la issue #505 `rfevb` (Real Federación Española de Voleibol). Consumida desde la issue #358 por `CompetitionService` (`lib/competiciones/CompetitionService.ts`), que recibe ya construido el `CompetitionProvider` correspondiente (`ManualAdapter`/`CSVAdapter`/`FMVBAdapter`/`RFEVBAdapter` — `lib/competiciones/proveedores/`) — el `id` de esta tabla solo se usa para saber qué fila tocar al escribir, no para resolver qué adaptador usar. Desde la feature #828 (Torneos y Ligas) `tipo` y `adaptador` admiten también `liga` (una liga organizada por el propio club es un organizador más, sin datos de configuración del club) y existe `logo_url` (opcional, URL pública del PNG en el bucket `club`, `liga-<uuid>.png`): el logo de una liga es suyo y editable, a diferencia del de FMVB/RFEVB, que es estático por adaptador (#762). Desde la feature #1026 lleva también `color_primario` y `color_secundario` (opcionales, `#RRGGBB` en mayúsculas con `CHECK`; migración `1795100000000_1026-colores-liga`): la identidad de la página pública del acta de sus partidos, que usa la paleta de serie donde faltan Su adaptador es `LigaAdapter` (#833), que lee de las tablas de la liga en vez de una API externa. Desde la feature #1062 (migración `1795700000000_1062-organizador-clupik`), `adaptador` admite `clupik` y `tipo` admite `ads`: la fila `clupik-ads-sierra` (ADS Sierra, Agrupación Deportiva de la Sierra; `ofrece_acta = false`; `logo_url` = `/organizadores/ads-sierra.png`, el logo del organizador, no el de Clupik). Un proveedor con `adaptador = 'clupik'` lleva un `code` que empieza por `clupik-` (`proveedores_competicion_code_clupik_check`); desde la feature #1063 Clupik no tiene escudos y su adaptador lee las páginas subidas al bucket `clupik` |
| liga_ediciones | Edición de una liga del club en una temporada y sus reglas de juego (feature #828, migración `1792150000000_828-ligas-organizador`): `proveedor_id` (la liga, un `proveedores_competicion` con `tipo = 'liga'`, `ON DELETE CASCADE`) y `temporada_id` (`ON DELETE CASCADE`) con `UNIQUE (proveedor_id, temporada_id)` (una edición por liga y temporada); `sets_partido` (1, 3 o 5; 3 por defecto), `puntos_set` (1-99; 25), `puntos_set_decisivo` (1-99; 15), `diferencia_minima` (1-10; 2) y `duracion_partido_min` (10-300; 60) y `tiempos_muertos_set` (0-5; 2, feature #1019, migración `1795000000000_1019-tiempos-muertos-liga`), todo con `CHECK`; `club_id`, `created_at`/`updated_at`. El formato es solo ida y vive en código (`FORMATO_LIGA`, `lib/ligas/reglasLiga.ts`): ida y vuelta es la fase II (#238). Participantes, pabellones, jornadas y clasificación de la edición llegan en #829-#832. La escriben las actions de `app/admin/ligas/actions.ts` (`gestionarDeportivo`; una temporada cerrada no admite altas ni cambios). Misma RLS que `temporada_organizadores` |
| liga_clubes | Clubes de una liga (feature #833, migración `1792200000000_833-liga-clubes`): desde la feature #851 (migración `1792210000000_851-liga-clubes-datos`) lleva `escudo_url`, `contacto_persona`, `contacto_email` y `contacto_notas` (todos `NULL`: el escudo es del club y lo comparten sus equipos); `id` (entero, identidad) es el «Id del club en la liga» que cada club configura para que `LigaAdapter` le devuelva sus partidos; `proveedor_id` (la liga, `proveedores_competicion`, `ON DELETE CASCADE`), `nombre` (único por liga sin distinguir mayúsculas, `liga_clubes_proveedor_nombre_unico`). Se crea al añadir un participante (`clubDeLiga`, `lib/ligas/edicionLiga.ts`). `club_id` por defecto `club_unico_id()`. RLS como `liga_ediciones`. |
| liga_participantes | Participantes de una edición de liga (feature #829, migración `1792160000000_829-liga-participantes-pabellones`; desde la #833 `liga_club_id` NOT NULL, FK `liga_clubes` `ON DELETE RESTRICT`): `edicion_id` (`liga_ediciones`, `ON DELETE CASCADE`), y o bien `equipo_id` (equipo propio, `equipos` `ON DELETE RESTRICT`; nombre y club se leen en vivo, así que `nombre` y `club_nombre` van a NULL) o bien `nombre` y `club_nombre` (externo, los dos obligatorios y no vacíos); `CHECK` `liga_participantes_propio_o_externo_check`. Únicos por edición: `equipo_id` (parcial, propios) y `lower(nombre)` (parcial, externos). Que el equipo propio sea de la temporada de la edición y que un externo no se llame como un propio lo valida `lib/ligas/edicionLiga.ts` (no cabe en un `CHECK`). `club_id` por defecto `club_unico_id()`. RLS como `liga_ediciones` (solo `app_voleibol`; nada por PostgREST). |
| liga_pabellones | Pabellones de una edición de liga (feature #829, misma migración): `edicion_id` (`ON DELETE CASCADE`), y o bien `pabellon_id` + `cancha_1_id` (+ `cancha_2_id` opcional, distinta) de `pabellones`/`canchas` (`ON DELETE RESTRICT`: del club, se leen en vivo) o bien `nombre`, `direccion`, `cancha_1_nombre` y `cancha_2_nombre` (externo, todos obligatorios y no vacíos, existe solo en la liga y no es una fila de `pabellones`); `CHECK` `liga_pabellones_del_club_o_externo_check` y `liga_pabellones_canchas_distintas_check`. Únicos por edición: `pabellon_id` (parcial) y `lower(nombre)` (parcial, externos). Que las canchas sean del pabellón elegido lo valida `lib/ligas/edicionLiga.ts`. RLS como `liga_ediciones`. |
| liga_jornadas | Jornadas de una edición de liga (feature #830, migración `1792170000000_830-liga-jornadas`): `edicion_id` (`ON DELETE CASCADE`), `numero` (consecutivo por edición, único), `fecha`, `liga_pabellon_id` (FK sin `ON DELETE`: un pabellón con jornadas no se quita de la liga), `partidos_por_equipo` (1-6), `hora_inicio` (la del primer partido) y `duracion_min` (10-300). `UNIQUE (id, edicion_id)` para la FK compuesta de `liga_partidos`. RLS como `liga_ediciones` |
| liga_jornada_equipos | Equipos que juegan una jornada (feature #830): PK `(jornada_id, participante_id)`, ambas `ON DELETE CASCADE` |
| liga_arbitros_asignaciones | Asignaciones de árbitros (feature #875, migración `1792500000000_875-arbitros-asignaciones`): `persona_id` (FK a `personas`, cascada; debe tener el rol `arbitro`, lo valida la app), `edicion_id` (cascada) y, según el nivel, `jornada_id` (jornada completa) o `partido_id` (partido concreto), ambos a `NULL` para la edición completa y `CHECK` de que no vienen los dos. FK compuestas `(jornada_id, edicion_id)` y `(partido_id, edicion_id)` (esta con `UNIQUE (id, edicion_id)` nuevo en `liga_partidos`): jornada y partido son de esa edición y caen en cascada con ella. Índices únicos parciales: una asignación por persona y objetivo (edición, jornada o partido). RLS como `liga_ediciones` (solo la app; la escribe `gestionarDeportivo`) |
| liga_partidos | Partido de una jornada (feature #830): `edicion_id` + `jornada_id` (FK compuesta a `liga_jornadas (id, edicion_id)`, cascada), `local_id`/`visitante_id` (participantes distintos, FK sin `ON DELETE`: no se quita un participante con partidos, pero sí se borra la edición entera), `cancha` (1 o 2), `franja` (≥ 0, orden en el día), `fecha_hora` y `estado` (`pendiente`/`en_curso`/`finalizado`/`no_jugado` — antes `cancelado`, feature #831) y el marcador (#831, migración `1792180000000_831-arbitro`): `sets_local`/`sets_visitante` (ambos o ninguno) y `set1..5_local`/`set1..5_visitante`, siempre desde el local, y `ausente_id` (FK sin `ON DELETE` a `liga_participantes`: quien no se presentó). Índices únicos parciales (no `no_jugado`): un cruce (A-B o B-A) una vez por edición, y una cancha y franja un solo partido por jornada. RLS como `liga_ediciones` Acta (feature #876, migración `1792600000000_876-acta-partido-liga`): `inicio_en`/`fin_en` (hora del servidor), `arbitro_inicia_id` (quien pulsa «Iniciar partido») y `arbitro_finaliza_id` (quien lo finaliza, solo si es otra persona), ambos FK a `personas` `ON DELETE SET NULL`, y `set1..5_inicio_en`/`set1..5_fin_en` (hora de cada set). |
| liga_partidos_correcciones | Correcciones de un partido finalizado (feature #876): `partido_id` (FK a `liga_partidos`, cascada), `persona_id` (quien corrige, FK a `personas` `ON DELETE SET NULL`: la anotación se conserva) y `creada_en`. Una fila por «Corregir resultado» (solo el admin, tras confirmarlo; feature #1019); forma parte del acta. RLS como `liga_partidos` |
| liga_partidos_puntos | Evolución de los puntos de un set en el acta (feature #876, migración `1792700000000_876-puntos-partido-liga`): `partido_id` (FK a `liga_partidos`, cascada), `set_numero` (1-5), `tipo` (`punto`, `correccion` o `manual`), `puntos_local`/`puntos_visitante` (marcador tras la anotación) y `creado_en` (hora del servidor); `id` identidad para el orden. Sin datos personales. RLS como `liga_partidos` |
| liga_partidos_tiempos_muertos | Tiempos muertos de un partido de liga (feature #1019, migración `1795000000000_1019-tiempos-muertos-liga`): `partido_id` (FK a `liga_partidos`, cascada), `set_numero` (1-5), `equipo` (`local` o `visitante`, el que lo pide) y `creado_en` (hora del servidor); `id` identidad para el orden. Como mucho `liga_ediciones.tiempos_muertos_set` por equipo y set (lo comprueba `marcarTiempoMuerto`, `lib/ligas/resultadosLigaDb.ts`); uno marcado por error se borra. Sin datos personales (ni quién lo pide ni quién lo marca): el acta pública lo muestra igual. Sin `club_id`. Forma parte del acta. RLS como `liga_partidos_puntos` |
| liga_sorteos | Sorteos manuales de la clasificación de una edición de liga (feature #832, migración `1792190000000_832-liga-sorteos`): `edicion_id` (`liga_ediciones`, `ON DELETE CASCADE`) y `orden` (`uuid[]`, ≥ 2 ids de `liga_participantes` de primero a último, `CHECK` `liga_sorteos_orden_check`; sin FK por elemento: el servidor valida que son los empatados actuales). Se aplica solo mientras persista exactamente ese empate (`lib/ligas/clasificacion.ts`); si cambia, queda sin efecto sin borrarse. `club_id` por defecto `club_unico_id()`. RLS como `liga_ediciones` (solo `app_voleibol`; nada por PostgREST). |
| temporada_organizadores | Organizadores (proveedores de competición) habilitados en cada temporada y los datos del club para cada uno (feature #750, épica #500): PK `(temporada_id, proveedor_id)`, `temporada_id` con `ON DELETE CASCADE`, `proveedor_id` con `ON DELETE RESTRICT`, `club_id`. `configuracion` (`jsonb`, objeto, `'{}'` por defecto) guarda las claves que declara el adaptador del proveedor (`camposConfiguracion` de `CompetitionProvider`): `{"clubId": "21"}` en FMVB, `{"clubId": "9371", "gruposIds": ["226", "87"]}` en RFEVB, `{}` en Manual. Sustituye a las variables de entorno `FMVB_CLUB_ID`/`RFEVB_CLUB_ID`/`RFEVB_GRUPOS_IDS`: desde la feature #751 los adaptadores leen esta tabla (`lib/competiciones/contextoOrganizador.ts` — la temporada de la competición, la del equipo para el escudo propio, la activa para los pabellones del club). La migración habilitó en cada temporada los proveedores que ya usaban sus competiciones, con `configuracion` vacía. Se escribe solo desde `crearTemporada`/`actualizarTemporada` (`lib/temporadas/organizadoresDeTemporada.ts`), que validan los campos y no dejan quitar un organizador con competiciones en la temporada. Misma RLS que `proveedores_competicion` |
| competiciones | Enlace de un `equipo` con una competición externa de un proveedor concreto (issue #357): `equipo_id`/`proveedor_id`/`external_id` (único por los tres), `temporada_externa`/`categoria`/`genero`/`division`/`grupo`/`nombre` (texto libre del proveedor, sin catálogo — a diferencia de `equipos.categoria`/`genero`, esto no lo elige la app), y estado de sincronización (`estado_sync`: `pendiente`/`sincronizado`/`error`, `ultima_sincronizacion_en`, `ultimo_error`) — escrito por `CompetitionService.sincronizarCompeticion()` desde la issue #358; desde la issue #501, `tipo_competicion` (`text`, `NULL`): tipo de competición del proveedor (p. ej. "Federadas"/"Copa CAM" en FMVB, mismo texto libre que trae `catalogo_competiciones_proveedor.tipo_competicion`) — `NULL` en proveedores sin ese concepto (manual/CSV); los enlaces FMVB creados antes de la #501 se backfillearon a `'Federadas'` (único tipo posible cuando se crearon). Distinto de `equipos.tipo_liga` (federado/nacional/ADS/...), concepto propio de la organización del club sin relación con FMVB. Desde la feature #764: `fecha_fin` (`date`, `NULL` = sin fecha de fin; inclusiva — desde el día siguiente, hora de Madrid, no se sincroniza por ninguna vía: `CompetitionService` lo rechaza y `sincronizarCompeticionesActivas`/`sincronizarCompeticionesDeTemporada` la excluyen), `modalidad` (`pista`/`playa`, `NOT NULL DEFAULT 'pista'`, `CHECK`) y `sets_por_partido` (`smallint`, 5/3 o `NULL` = sin número fijo, amistosos; `DEFAULT 5`; `CHECK` de valores y `competiciones_sets_playa_check`: en playa nunca 5) — los sets que hay que ganar (3 a 5 sets, 2 a 3 sets) deciden el acta irregular (feature #769); sin número fijo no se valida. Desde la feature #1062 (migración `1795700000000_1062-organizador-clupik`), `equipo_externo` (`text`, `NULL`, `CHECK` solo dígitos): id del equipo propio en un organizador que no asocia equipos a un club (Clupik, `/team/<id>`), con el que `ClupikAdapter` encuentra nuestros partidos y nuestra fila; `NULL` en el resto. Lo escriben `crearCompeticion`/`actualizarCompeticion` con el equipo que el admin elige al enlazar (feature #1063, validado con `esIdExternoNumerico`), y cambiarlo vuelve a sincronizar. En Clupik `external_id` es la carpeta del grupo en el bucket `clupik` (`<categoría>/<fase>/<grupo>`), `temporada_externa` la de la temporada (su nombre en minúsculas y con guiones) y los partidos son a 3 sets (`sets_por_partido = 3`) |
| catalogo_competiciones_proveedor | Caché por proveedor de qué competiciones existen en su sistema externo (issue #357), previo a que el admin enlace una a un `equipo` en `competiciones`: `proveedor_id`/`external_id`/`temporada_externa` (`UNIQUE` los tres)/`categoria`/`genero`/`division`/`grupo`/`actualizado_en`; desde la issue #501, `tipo_competicion` (`text`, `NULL`) — usado por `FormularioCompeticion` para el selector en dos niveles (tipo → competición) cuando el proveedor lo distingue (FMVB) |
| clasificaciones | Clasificación de una `competicion_id`, una fila por equipo participante (issue #357): `equipo_nombre` (texto libre, el rival no está en `equipos`) con `equipo_id` opcional cuando sí es un equipo propio, `posicion`/`puntos`/`partidos_jugados`/`ganados`/`perdidos`/`actualizado_en`; desde la issue #477, `club_id_externo` (`text`, `NULL`): id de club de la fila en el proveedor externo (mismo patrón que `partidos.club_id_externo`), usado para el escudo (`GET /api/escudos/[proveedor]/[clubIdExterno]`, issue #505) y para que `CompetitionService` identifique el equipo propio comparando ids en vez de por `equipo_nombre` — `NULL` en proveedores sin id de club (ManualAdapter/CSVAdapter); desde la feature #742 (migración `1791886367011_742-clasificacion-completa`), el desglose de la clasificación completa (`integer`, `NULL`): `partidos_ganados_3` (ganados 3-0/3-1), `partidos_ganados_2` (3-2), `partidos_perdidos_1` (2-3), `partidos_perdidos_0` (0-3/1-3), `sets_favor`/`sets_contra` y `puntos_favor`/`puntos_contra` — solo los dan FMVB/RFEVB (`getClasificacionGrupo`; empatados, no presentados y sanciones no se guardan), `NULL` con Manual/CSV o hasta la siguiente sincronización de las filas anteriores |
| partidos_competicion | Feature #868 (migración `1792480000000_868-partidos-competicion`): todos los partidos de una `competicion_id`, no solo los de nuestro equipo (`partidos`), para el resto de la jornada y el historial del rival. `external_id` (único con `competicion_id`), `jornada` (`text`), `fecha_hora`, `fecha_por_confirmar`, local y visitante tal cual los da el organizador (`local_nombre`/`local_club_id_externo`, `visitante_nombre`/`visitante_club_id_externo`), `estado` (mismos valores que `partidos.estado`), `sets_local`/`sets_visitante` y `detalle_sets` (`jsonb`, `[{"local": 25, "visitante": 15}, …]`) solo en los finalizados, `actualizado_en`. Los escribe `CompetitionService` (`guardarPartidosCompeticion`) en cada sincronización con un `upsert` y borra los que el proveedor ya no devuelve; solo los adaptadores con `getCompetitionMatches` (FMVB, RFEVB, Clupik). Se borra en cascada con la competición. RLS: políticas reales para `app_voleibol` (ver "Row Level Security") y deny-all para PostgREST; `web_publica` la lee solo a través de `web_publica_partidos_competicion` |
| escudos_clubes | Escudos de los clubes de las federaciones guardados en la app (techdebt #738), uno por `proveedor_code` (`fmvb`/`rfevb`, `liga-<hex>`) + `club_id_externo` (PK, mismo id que `partidos.club_id_externo`/`rival_club_id_externo` y `clasificaciones.club_id_externo`): `url` (URL pública del PNG en el bucket `escudos`, `<proveedor>/<club_id_externo>.png`; `NULL` si la federación no tiene escudo), `descargado_en` (`NULL` sin escudo, `CHECK`) e `intentado_en`. Sin `club_id`: el escudo es de la federación y lo comparten todos los clubes de la base. La escriben `lib/competiciones/escudosGuardados.ts` (al sincronizar una competición y, perezosa, desde `/api/escudos`) con `on conflict` — una `url` guardada nunca se pisa. **Sin refresco**: un escudo guardado no se vuelve a pedir; un club sin escudo se reintenta pasados 7 días (`DIAS_REINTENTO_SIN_ESCUDO`). Para recoger un escudo cambiado en la federación, borrar su fila y su fichero del bucket a mano. RLS: políticas reales para `app_voleibol` (ver "Row Level Security") y deny-all para PostgREST, como `intentos_acceso`; `web_publica` la lee solo a través de `web_publica_escudos` |
| patrocinadores | Patrocinadores del club (feature #812, migración `1792070756520_812-patrocinadores`), mantenidos en Ajustes › Patrocinadores (solo `gestionarClub`): `nombre` (`NOT NULL`, `CHECK` no vacío), `logo_url` (`NOT NULL`, URL pública del PNG en el bucket `club`, `patrocinador-<uuid>.png`, mismo mecanismo que el escudo), `web` (`NOT NULL`, con protocolo), opcionales `descripcion`, `direccion`, `persona_contacto`, `email`, `telefono`; `destino_logo` (`web`/`ninguno`, `CHECK`, por defecto `web`: qué hace pulsar el logotipo), `accion_contacto` (`web`/`email`/`telefono`/`ninguna`, `CHECK`, por defecto `web`; `CHECK patrocinadores_accion_con_dato`: email o teléfono exigen ese dato), `activo` (`true` por defecto; desactivado se conserva pero no se muestra), `orden` (`integer NOT NULL`, `UNIQUE (club_id, orden) DEFERRABLE INITIALLY DEFERRED` para que «Subir»/«Bajar» intercambien dos posiciones en una transacción; un alta va al final, una baja deja hueco), `club_id` (DEFAULT `club_unico_id()`), `created_at`/`updated_at`. Formatos validados en código (`lib/patrocinadores.ts`). La escriben las actions de `app/admin/ajustes/patrocinadores/actions.ts` y la lee `obtenerPatrocinadores({ soloActivos })` (`lib/obtenerPatrocinadores.ts`, sin sesión); el login, la cabecera y el footer (#813-#815) leen `obtenerPatrocinadoresAMostrar()`, los activos en su `orden` o barajados con `clubes.patrocinadores_orden_aleatorio` (feature #819). La web pública los lee de `web_publica_patrocinadores` (bugfix #823). RLS: políticas reales para `app_voleibol` (ver "Row Level Security") y deny-all para PostgREST, como `temporada_organizadores`; quién escribe lo decide `gestionarClub` en las actions. Al borrar una fila (o sustituir el logotipo) la app borra su fichero del bucket; el `down` de la migración no los borra || historial_sincronizaciones_competicion | Auditoría de cada intento de sincronización de una `competicion_id` con su proveedor (issue #357): `resultado` (`exito`/`error`), `detalle`, `creado_en` |
| operaciones | Cabecera común a los cuatro tipos de la bandeja central (issue #331, Fase 4 del análisis #239). Filas `tipo='incidencia'`: `operaciones` es la única fuente de su estado, descripción, ubicación (`sesion_id`/`partido_id`/`pabellon_id`/`cancha_id`), fechas y personas (`creador_id` es quien la reporta); el detalle propio cuelga en `incidencias` con el mismo id (ver «Operaciones e incidencias», techdebt #996). Filas `tipo='tarea'` (issue #334) y `tipo='solicitud'` (issue #335) no cuelgan de ninguna otra tabla: `operaciones` ES la fuente de escritura real para ellas (`crearTarea()`/`lib/operaciones/crearSolicitud.ts`, ambas resueltas con `actualizarEstadoOperacion()`). `prioridad` tiene catálogo cerrado desde la #334 (`operaciones_prioridad_check`: `Alta`/`Media`/`Baja` o `NULL`); `crearSolicitud()` nunca le pone valor — sin selector para quien solicita, el admin la valora si hace falta reasignando después. Feature #646: una solicitud sin `creador_id`, con `persona_id` y descripción que empieza por "Solicitud de restablecimiento de contraseña" (`lib/operaciones/solicitudRestablecimiento.ts`) la crea el sistema (`registrarSolicitudRestablecimiento()`, `conTransaccionSistema`) cuando alguien pide recuperar una cuenta sin ningún email; como mucho una abierta por persona, y se resuelve al generar la contraseña temporal. Sin cambios de esquema: las solicitudes de entrenadores/tutores llevan siempre creador y nunca persona |
| operaciones_resumen_temporada | Resumen por temporada de las operaciones resueltas que borra la purga (techdebt #914): `temporada_id` (FK `temporadas`, `ON DELETE CASCADE`; NULL si es anterior a la primera temporada), `tipo` (`incidencia`/`tarea`/`solicitud`: las alertas no se resumen), `area_responsable`, `pabellon_id` y `cancha_id` (los de la operación o, si no los tiene, los de su sesión o partido; FK `ON DELETE SET NULL`), `resueltas` (`> 0`), `segundos_resolucion` (suma; el tiempo medio es `segundos_resolucion / resueltas`), `balones_faltantes` (suma de los de sus incidencias de material), `created_at` y `updated_at`. Única por `(temporada_id, tipo, area_responsable, pabellon_id, cancha_id)` con `NULLS NOT DISTINCT`: cada purga suma a la fila existente. Solo la escribe `purgar_datos_vencidos()`; la lee quien entra en Operaciones (RLS) |
| configuracion_alertas | Activa/inactiva de cada alerta automática de `operaciones` (feature #570): `codigo` (`entrenamiento_insuficiente`/`pagina_no_encontrada`/`invitacion_no_aceptada` — feature #585 —/`intentos_acceso_repetidos` — techdebt #654 —/`acta_irregular` — feature #769 —/`partido_sin_resultado` — feature #601, migración `1792005860609_601-partido-sin-resultado` —, `CHECK`), `activa` (`DEFAULT true`), `club_id` (`DEFAULT club_unico_id()`), `actualizado_en`/`actualizado_por` (FK `usuarios`, `ON DELETE SET NULL`); único `(club_id, codigo)`. Sembrada con una fila activa por alerta. Nombre y descripción de cada alerta viven en código (`lib/operaciones/configuracionAlertas.ts`), no aquí. Leída por `alertaActiva()` al principio de `detectarAlertasEntrenamientoInsuficiente()`/`registrarPaginaHuerfana()`/`detectarAlertasInvitacionNoAceptada()`/`registrarFalloLogin()`/`crearAlertasActaIrregular()`/`actualizarPartidosJugados()` (sin fila → activa) y escrita por `guardarConfiguracionAlertas()` (`app/admin/operaciones/actions.ts`, admin-only en código). Desactivar no toca las filas ya generadas en `operaciones`. RLS activo con deny-all para PostgREST |
| textos_legales | Textos legales versionados por club (feature #577, épica #572): `club_id` (`DEFAULT club_unico_id()`), `tipo` (`CHECK`: hoy solo `privacidad`), `version` (`> 0`, único `(club_id, tipo, version)`), `contenido` (Markdown **ya relleno** con los datos de `clubes`, sin marcadores — si se rellenase al pintarlo, editar el CIF cambiaría el texto "aceptado" sin versión nueva), `hash` (sha256 hex de `contenido`, lo fija el trigger `textos_legales_fijar_hash`, `BEFORE INSERT`, no quien inserta), `vigente_desde` (`DEFAULT now()`) y `creado_en`. **Inmutable:** el trigger `textos_legales_inmutable` (`BEFORE UPDATE OR DELETE`) rechaza cualquier cambio o borrado — un texto nuevo, o un cambio en los datos del club que lleva dentro, es siempre una versión nueva. Vigente = la de `vigente_desde` más reciente que ya haya llegado (`consultarTextoLegalVigente()`, `lib/textosLegales.ts`). La migración siembra la versión 1 de la política para cada club con los datos del responsable completos (el piloto; en una base nueva, ninguno desde la techdebt #784 — la base de los tests publica la del club piloto desde la plantilla con `lib/compliance/plantillaPoliticaPrivacidad.ts`), a partir de `compliance/03-plantilla-politica-privacidad.md`; la versión 2 la publica la migración `675-politica-privacidad-v2` (feature #675) la 3, la migración `733-politica-privacidad-v3` (feature #733: el §1 nombra la aplicación, Rotamos), y la 4, la migración `903-politica-privacidad-v4` (techdebt #903: las copias de seguridad en el §5, §6 y §9), del mismo modo, salvo que su número es el siguiente al último del club (cambiar el email de protección de datos, #879, también publica una versión). La referencia `aceptaciones_textos_legales` (#578). RLS activo con deny-all para PostgREST |
| aceptaciones_textos_legales | Evidencia del acuse de la información de privacidad (feature #578, épica #572; art. 5.2 RGPD): `usuario_id` (FK `usuarios`, `ON DELETE CASCADE`), `texto_legal_id` (FK `textos_legales`, `RESTRICT` — la versión exacta que se le mostró), `tipo` (`CHECK`: hoy solo `acuse_informacion`, `DEFAULT`; admite consentimientos opcionales futuros), `en_nombre_de_persona_id` (FK `personas`, `ON DELETE CASCADE`, nullable: NULL = el propio usuario; si no, el hijo menor de 14 en cuyo nombre acusa el tutor), `aceptado_en` (`DEFAULT now()`), `ip` y `user_agent` (`text`, nullables) y `club_id` (`DEFAULT club_unico_id()`). Único `(usuario_id, texto_legal_id, tipo, coalesce(en_nombre_de_persona_id, uuid cero))`. Es un **acuse**, no un consentimiento. El trigger `aceptaciones_textos_legales_inmutable` (`BEFORE UPDATE`) rechaza modificarla; el `DELETE` sí se permite: lo usan la purga por plazo (`purgar_datos_vencidos()`, 3 años tras la baja) y la supresión (`suprimir_persona()`, #585: borra la cuenta, así que los acuses propios caen en cascada y los hechos en nombre de la persona se borran aparte; antes, todos se copian a `datos_bloqueados_persona`), además de la limpieza de tests. Quién está pendiente (el usuario y cada hijo menor de 14 de su familia —o sin `fecha_nacimiento`— sin fila para la versión vigente) lo calcula `consultarAcusePendiente()` (`lib/acuseTextosLegales.ts`), que usa `proxy.ts` para bloquear la app. RLS activo con deny-all para PostgREST |
| incidencias | Detalle de una operación de `tipo = 'incidencia'` (techdebt #996): `id` y `operacion_id` (`UNIQUE`, `NOT NULL`, FK `ON DELETE CASCADE`) tienen el mismo valor; solo guarda lo propio de la incidencia — `tipo`, `foto_ruta`/`foto_error` y los campos de balones —, y todo lo demás (estado, descripción, ubicación, fechas, quién la reporta y la resuelve) vive en su operación (ver «Operaciones e incidencias»). `foto_ruta` (antes `foto_url`, techdebt #590) guarda la ruta del objeto en el bucket privado `incidencias`, no una URL: la URL firmada se genera bajo demanda (ver "Supabase SDK"). `incidencias.tipo` (red/poste/material/otra/conflicto_horario/cierre_recurso) NO se sincroniza ni se lee de `operaciones.tipo` — son conceptos distintos aunque compartan nombre de columna: `operaciones.tipo` es solo el discriminador grueso de la bandeja central (`incidencia`/`tarea`/`alerta`/`solicitud`, siempre `'incidencia'` para toda fila colgada de aquí). Se da de alta con `crear_incidencia()` y se borra borrando su operación | Feature #267 (migración `1793000000000_267-incidencia-balones-faltantes`): `tipo_balon`, `balones_faltantes` y `origen_balones` (`inicio`/`fin`/`partido`), los tres a la vez o ninguno (`CHECK incidencias_balones_coherentes`: solo `tipo = 'material'`) — incidencia de material por balones que faltan. Una por sesión y momento y una por partido, siempre con cancha: lo garantiza `sincronizar_incidencia_balones()`, la única que las escribe (bloquea la sesión o el partido). Mientras `inicio` esté abierta, esos balones no cuentan como disponibles; `fin` (perdidos al terminar) y `partido` (no devueltos al cerrar el material) ya se restan por `sesiones`/`partidos` y se devuelven al resolverse. La de `inicio` se sincroniza al cerrar el entrenamiento con el recuento final, no en cada cambio del contador (bugfix #887); el cierre automático (#32) solo abre esa, si el entrenador llegó a contar (`balones_recibidos_confirmado`) — no verifica los perdidos |
| auditoria_datos_personales | Auditoría de datos personales (feature #584, épica #572): `club_id`, `usuario_id` (`app_current_user_id()`, NULL sin usuario), `contexto` (`usuario`/`sistema`/`directo` — este último, conexión como dueño: migraciones, scripts, siembra de tests), `tabla`, `registro_id`, `persona_id` (la persona afectada; NULL en `familias`), `operacion` (`INSERT`/`UPDATE`/`DELETE`/`VER_DNI`/`EXPORTAR`/`SUPRIMIR` — las dos últimas, feature #585), `valores_anteriores`/`valores_nuevos` (`jsonb`) y `creado_en` (`clock_timestamp()`, ordena también dentro de una transacción). La escribe el trigger `auditar_datos_personales()` (`AFTER INSERT OR UPDATE OR DELETE`, por fila) en `personas`, `usuarios`, `persona_roles`, `datos_federativos_persona`, `familias`, `familia_tutores` y `familiares_deportista` — no en `aceptaciones_textos_legales`, ya inmutable. En un `UPDATE` solo las columnas que cambian; sin cambios reales, o solo `usuarios.ultimo_login_en` (ignorada siempre), no registra nada. El DNI se guarda enmascarado (`enmascarar_dni()`, igual que `lib/dni.ts`) y `password_hash` como `[oculto]` (`auditoria_ocultar_valores()`). `club_id` sale de la fila, de su persona o de su familia; en un borrado en cascada, de `app_club_id()`/`club_unico_id()`. `VER_DNI` lo escribe `registrar_lectura_dni(p_persona_id)` desde `obtenerDniPersona()` (`app/admin/personas/actions.ts`), solo si hay DNI y sin el valor visto. `EXPORTAR` lo escribe `registrar_exportacion_datos(p_persona_id)` desde `exportarDatosPersona()`; `SUPRIMIR`, `suprimir_persona()`. Durante una supresión (`app.supresion_persona_id`), los `valores_anteriores` de las filas de esa persona se guardan como `[suprimido]`, para no copiar a la auditoría lo que se suprime. Sin claves foráneas: sobrevive a la persona y al club. **Inmutable para la app**: `app_voleibol` solo tiene `SELECT` (política: admin de su club); solo escriben las funciones `SECURITY DEFINER`. Conservación: 3 años (`compliance/09`), los borra `purgar_datos_vencidos()` |
| datos_bloqueados_persona | Copia bloqueada de una persona suprimida (feature #585, art. 32 LOPDGDD): `persona_id` (PK, FK `personas` `ON DELETE CASCADE`), `club_id`, `datos` (`jsonb`: la fila de `personas`, DNI, cuentas (sin credenciales), roles, vínculos familiares, acuses y motivos de asistencia, tal como estaban), `bloqueado_en`, `purgar_acuses_desde` (baja + 3 años) y `purgar_desde` (baja + 5 años). La escribe `suprimir_persona()` y la purga `purgar_datos_vencidos()`. **Fuera del alcance de la app**: `app_voleibol` no tiene ningún privilegio (ni `SELECT`) y no hay políticas; solo a disposición de jueces, tribunales y la autoridad de control, consultada a mano como dueño |
| historial_balones | Auditoría de balones. `cambiado_por` (FK `usuarios`, `ON DELETE SET NULL`). La purga la borra a las 2 temporadas (`compliance/09`) |
| historial_operaciones_responsable | Auditoría de cambios de responsable/área de una operación (issue #331); escrita desde `reasignarOperacion()` (`app/admin/operaciones/actions.ts`, issue #333) — sin función SQL propia, `UPDATE`+`INSERT` en la misma transacción de `lib/db/`, admin-only vía `es_admin()` en código |
| historial_reasignaciones | Auditoría de cambios de entrenador — de sesiones (`sesion_id`) y, desde la feature #587, de partidos (`partido_id`, FK `partidos` `ON DELETE CASCADE`; `CHECK historial_reasignaciones_max_un_origen`: nunca los dos a la vez) |
| historial_cancelaciones | Auditoría de cancelaciones |
| historial_cierres_automaticos | Auditoría de cierres automáticos de sesión (issue #32) |
| horarios_ocurrencias_canceladas | Cancelaciones futuras |
| historial_intentos_acceso_bloqueado | Auditoría de accesos |
| sesiones_autenticacion | Sesiones de la infraestructura de identidad propia (issue #177) |
| tokens_credencial | Tokens de un solo uso para recuperación de contraseña e invitación (issue #177) y los dos pasos de un cambio de email (feature #1084): `tipo = 'aprobacion_cambio_email'` (24 h, el enlace al correo de quien lo pide) y `tipo = 'cambio_email'` (24 h, el enlace a la dirección nueva). El email nuevo vive en `email_nuevo` (`CHECK` `tokens_credencial_email_nuevo_chk`: presente si y solo si el tipo es uno de esos dos) y no se escribe en `usuarios.email` hasta consumir la confirmación (`lib/auth/cambioEmail.ts`); pedir otro cambio anula los pendientes de la cuenta. `tipo = 'segundo_factor'` (techdebt #1056, 10 minutos): el login con las credenciales comprobadas, pendiente del código de la verificación en dos pasos; viaja en una cookie (`lib/auth/verificacionPendiente.ts`) |
| visitas_web_publica | Contador de visitas de la web pública (feature #774): una fila por `pagina` (`partidos`/`clasificacion`, `CHECK`) y `dia` (fecha en la zona del club, PK `(pagina, dia)`) con el `total` de visitas (`CHECK total >= 1`). Solo recuenta: ni IP, ni user agent, ni identificador de quien visita, y sin `club_id` (cada club tiene su base). La suma `registrarVisita()` (`lib/webPublica/visitas.ts`, desde `POST /api/visitas-web-publica`) con `INSERT … ON CONFLICT DO UPDATE` y la lee `obtenerResumenVisitas()` (Ajustes › KPI), las dos por el camino de sistema. Se conserva 12 meses: la purga diaria borra los más antiguos (`compliance/09`). RLS: solo el camino de sistema y deny-all para PostgREST, como `intentos_acceso` |
| marcadores_partido | El partido de `marcador.rotamos.es` con el que se anota en directo uno del club (feature #1109, migración `1796100000000_1109-marcadores-partido`): `partido_id` (`UNIQUE`, FK `partidos` `ON DELETE CASCADE`), `marcador_id` (`UNIQUE`, id en el marcador, lo genera Rotamos), `clave_edicion` (permite cambiar el partido; `NULL` al cerrar la recogida, y solo entonces: `CHECK`), `codigo` y `enlace_seguir` (`NULL` los dos hasta que el marcador responde), `estado` (`sin_empezar`/`en_juego`/`terminado`), `ultimo_cambio_en` (según el marcador), `consultado_en` (última consulta, como mucho cada 30 s). La fila se guarda antes de llamar al marcador. Un derbi (dos filas de `partidos`) tiene un solo marcador, en la de menor id; la otra va en `partido_derbi_id` (`ON DELETE SET NULL`). Lo recogido (feature #1110, migración `1796200000000_1110-resultado-marcador`): `sets_local`/`sets_visitante` (0-20, solo con `terminado`), `puntos_sets` (jsonb: `{local, visitante}` por set, `null` si no se saben), `inicio` (jsonb: set y tanteo si se empezó a mitad), `cronologia` (jsonb: eventos de `lib/marcador/cronologia.ts`, sin personas) y `recogido_en` (cierre, a las 24 h del partido). `partidos` no cambia: el resultado es provisional y se lee con `resultados_marcador()` y `cronologia_marcador()`. Solo la toca el camino de sistema (`lib/marcador/registro.ts`) |
| intentos_acceso | Límite de intentos del login, de la recuperación y del cambio de email (techdebt #654 y #1039): `tipo` (`fallo_login`/`bloqueo_login`/`recuperacion`/`cambio_email`/`cambio_email_destino`, `CHECK`), `identificador_hash` (sha256 de `usuario:<id>` si la cuenta existe —email y usuario comparten contador—, del identificador escrito si no, del email de la recuperación, de `cambio_email:<usuario_id>` o de la dirección de destino de un cambio de email), `ip_hash` (sha256 de la IP, NULL sin IP), `creado_en` y `bloqueado_hasta` (solo y siempre en `bloqueo_login`, `CHECK`: la duración progresiva se fija al bloquear). Sin datos en claro. La escribe y lee solo `lib/auth/limiteIntentos.ts` (camino de sistema); cada inserción borra las filas de más de 24 horas, sin cron (compliance/09). Sin FK: también cuenta cuentas que no existen. RLS: políticas reales para `app_voleibol` (ver "Row Level Security") y deny-all para PostgREST, como `tokens_credencial` |
| asistencias_evento | Confirmación de asistencia de un deportista a un `evento` (entrenamiento o partido, issue #431): `estado` (`pendiente`/`confirmado`/`rechazado`), `motivo` opcional y `respondido_en`. Escrita por `lib/deportista/registrarRespuestaAsistenciaDeportista.ts` (issue #432) a través de `POST /api/deportistas/asistencia`, desde los modales de detalle de "Próximo entrenamiento" (issue #435) y "Próximo partido" (issue #436/#437) — requiere `evento_id`, que no existe todavía para una ocurrencia futura de un horario recurrente sin materializar; desde la issue #540, `registrarRespuestaAsistenciaDeportista()` acepta también `horario_planificado_id`+`fecha` y materializa esa ocurrencia (`lib/generarSesiones.ts#materializarOcurrencia`) en la misma transacción, justo antes del `insert` — los partidos siempre tienen `evento_id` ya (se crea al dar de alta el partido), así que solo "Próximo entrenamiento"/"Mi semana" usan este fallback. Leída también por `obtenerProximoEntrenamientoDeportista`/`obtenerProximoPartidoDeportista` (issue #437) para precargar la respuesta ya guardada del propio deportista en esos mismos modales. Desde la feature #579, `deportista_id` es `personas(id)` (un deportista sin cuenta también tiene asistencia) y `respondido_por` la cuenta que respondió. Desde la feature #580, un tutor responde por cualquier hijo de su familia (`familia_tutores` → `familiares_deportista`, comprobado en código): `deportista_id` es el hijo y `respondido_por` la cuenta del tutor; los lectores aceptan `personaDeportistaId` para precargar la respuesta del hijo en `/familia` |
| convocatorias_partido | Feature #546: deportistas convocadas a un `partido` (`partido_id`, `deportista_id` → `personas`, PK compuesta; ambas FK `ON DELETE CASCADE`; `club_id` con DEFAULT `club_unico_id()`). Solo cuenta si `partidos.convocatoria_generada_en` no es NULL (columna nueva, junto a `convocatoria_generada_por` → `usuarios`, `ON DELETE SET NULL`): sin ella no hay convocatoria y todo el equipo puede responder. La escribe `lib/entrenador/convocatoriaPartido.ts` (`guardarConvocatoriaPartido`, entrenador principal o segundo del equipo, solo partidos futuros no cancelados/finalizados), que sustituye la lista entera y borra en la misma transacción las filas de `asistencias_evento` de quien queda fuera. `registrarRespuestaAsistenciaDeportista()` rechaza responder a quien no está convocada; `lib/deportista/convocatoria.ts#sqlEstadoConvocatoria` calcula `en_convocatoria`/`fuera_convocatoria`/NULL para las vistas de Deportista/Familia. Feature #630 (convocatoria puntual entre equipos, sin cambio de esquema): `deportista_id` puede ser de otro equipo del club si cumple las reglas de `lib/entrenador/convocablesOtrosEquipos.ts` (mismo organizador, categoría estrictamente inferior, mismo género, alta activa en la misma temporada) — `guardarConvocatoriaPartido` lo comprueba en servidor. No es un alta en el equipo: la deportista ve ese partido (`sqlConvocadaEnPartido`) y puede responder a su asistencia, pero no cuenta en la plantilla ni en la asistencia del equipo que la convoca. RLS real (techdebt #982; ver "Row Level Security"), igual que `asistencias_evento` (deny-all PostgREST + políticas para `app_voleibol`) |
| mensajes_equipo | Contenido de una comunicación del cuerpo técnico (issue #431), con vigencia (`publicado_en`/`expira_en`). Desde la issue #507, el equipo (o equipos) destinatarios viven en `mensajes_equipo_destinatarios`, no en esta tabla. Leída por `lib/deportista/obtenerMensajeEntrenadorDeportista.ts` (issue #432) para la tarjeta "Mensaje del entrenador" (issue #440); escrita por `lib/entrenador/gestionarMensajeEquipo.ts` (issue #440, `/entrenador/mensaje`) — sin histórico: si ya hay un mensaje vigente para el equipo y no está compartido con otro, guardar lo actualiza en el sitio en vez de insertar uno nuevo |
| mensajes_equipo_destinatarios | Relación muchos-a-muchos entre `mensajes_equipo` y `equipos` (issue #507): `equipo_id` es la propia PRIMARY KEY, así que un equipo tiene como mucho un comunicado activo a la vez, garantizado por la base de datos — la existencia de la fila ES el estado "activo para ese equipo". Sin columna `activo` |
| mensajes_equipo_lecturas | Marca de lectura por deportista de un `mensajes_equipo` (issue #440): único `(mensaje_id, usuario_id)`, `leido_en` es la primera lectura (`INSERT ... ON CONFLICT DO NOTHING`). Escrita por `lib/deportista/marcarMensajeEntrenadorLeido.ts` a través de `POST /api/deportistas/mensaje-leido`, desde `MensajeEntrenadorCard` |

`personas`, `persona_roles`, `equipos`, `pabellones`, `temporadas`,
`familias`, `proveedores_competicion` (issue #357), `configuracion_alertas` (issue #570), `temporada_organizadores` (feature #750) y `patrocinadores` (feature #812) tienen `club_id` (FK a
`clubes`, `NOT NULL`); el resto de tablas heredan el club transitivamente a
través de estas, sin duplicar la FK — `competiciones`/
`catalogo_competiciones_proveedor`/`clasificaciones`/
`historial_sincronizaciones_competicion` lo heredan vía `equipos`/
`proveedores_competicion`. Mientras exista un único club, `club_unico_id()`
(ver "Funciones principales") actúa como `DEFAULT` de esa columna, así que
un `INSERT` no necesita indicarla.

`equipo_deportistas.dorsal_camiseta` (issue #281) es el dorsal fijo de la
camiseta por asignación a equipo — el que se muestra como principal en la
ficha del deportista. Es distinto del dorsal de juego que puede
figurar en el acta de un partido concreto (p. ej. una cinta adhesiva que
convierte visualmente el 7 en 17): ese dato es por partido, no por
asignación a equipo, y queda sin modelar hasta que `partidos` tenga
interfaz/acta propia (dorsal de juego: #932).

`equipo_deportistas.capitania` (feature #640): `'capitan'`, `'subcapitan'` o
`NULL` (sin cargo, lo habitual). Una sola columna, y no dos booleanos, para
que un mismo deportista no pueda tener los dos cargos. El índice único
parcial `equipo_deportistas_una_capitania_activa` (`equipo_id`, `capitania`)
`WHERE fecha_baja IS NULL AND capitania IS NOT NULL` limita a un capitán y un
subcapitán activos por equipo; un alta dada de baja conserva el dato
(histórico) sin ocupar el cargo. La transferencia del cargo (ficha del
equipo) y el error si está ocupado (importación CSV) se hacen en código:
`asignarCapitania()`/`errorCapitaniaOcupada()` en `lib/db/equipoDeportistas.ts`.
La etiqueta (Capitán/Capitana/Capitán/a) sale de `equipos.genero`
(`lib/capitaniaEquipo.ts`).

`equipo_deportista_posiciones.posicion` (issue #281) usa el mismo criterio que
`persona_roles.rol`: la base guarda un código neutro en minúscula
(`colocador`, `central`, `receptor_atacante`, `opuesto`, `libero`) y el
texto inclusivo que ve la persona usuaria es cosa de la UI
(`lib/posicionesDeportista.ts`). Como máximo una posición puede ser
`es_principal = true` por asignación a equipo (índice único parcial).

`temporadas` (issue #248) agrupa a los equipos de un curso deportivo
concreto: un mismo nombre de equipo repetido en dos temporadas (deportistas,
entrenador...) es un equipo distinto, no el mismo arrastrado. Solo puede
haber una temporada `activa = true` por club (índice único parcial
`temporadas_una_activa_por_club`); `fecha_inicio`/`fecha_fin` son
orientativas (curso escolar, 1 de septiembre a 30 de junio) y no gobiernan
nada por sí solas — la gestión real de equipos se solapa entre temporadas,
así que no hay ningún `CHECK` que impida ese solape.

`temporadas.cerrada`/`cerrada_en`/`cerrada_por` (issue #361, "histórico
inmutable") es un concepto independiente de `activa`: `activa` decide sobre
qué temporada caen los equipos que se creen a partir de ahora (`DEFAULT` vía
`temporada_activa_id()`), `cerrada` decide si esa temporada admite más
escritura. Mismo patrón de columnas de auditoría que `pabellones`/`canchas`
(issue #258), pero sin acción de "reabrir" en la UI — cerrar es irreversible
desde la interfaz. La comprobación es de código, no de RLS (igual que el
resto de este documento): `lib/db/comprobarTemporadaAbierta.ts` la centraliza
y se invoca desde cada punto de escritura que depende de `equipo_id`/
`temporada_id` (equipos, `equipo_deportistas`, `horarios_planificados`,
`eventos`/`partidos`, `competiciones`) — auditado con grep amplio sobre esas
tablas, mismo criterio que la techdebt #240.

`equipos.temporada_id` (FK a `temporadas`, `NOT NULL`, issue #249) vincula
cada equipo a su temporada. `temporada_activa_id()` (ver "Funciones
principales") actúa como `DEFAULT` de esa columna, mismo patrón que
`club_unico_id()` — un `INSERT` no necesita indicarla mientras exista una
única temporada activa por club.

`equipo_deportistas` (issue #249) modela la pertenencia de un deportista
(persona con rol `deportista`) a un equipo, con histórico: `fecha_alta` /
`fecha_baja` (`NULL` = pertenencia activa). Un deportista puede acumular varias
filas — distintos equipos y/o temporadas — sin perder el histórico, pero
**solo un alta activa por temporada** (feature #638: un deportista tiene una
única ficha de equipo por temporada). Esa regla se impone en código, no en
SQL: `errorYaTieneEquipoEnTemporada()`/`darDeAltaEnEquipo()`
(`lib/db/equipoDeportistas.ts`), por donde pasan todas las vías de alta
(ficha del deportista, ficha del equipo, fichar desde la familia, importación
CSV). En la base solo existe el índice único parcial
`equipo_deportistas_una_alta_activa` por (`persona_id`, `equipo_id`). Que otro
equipo convoque puntualmente a un deportista a un partido no es una segunda
alta: va por `convocatorias_partido` (feature #630). Los entrenadores no pasan por esta tabla:
siguen en `equipos.entrenador_principal_id`/`entrenador_secundario_id`. La
creación de personas con rol `deportista` (alta con cuenta propia por
invitación, `POST /api/deportistas`) es el alcance de la issue #250 — desde
entonces alimenta la lista de "deportistas disponibles" para fichar por equipo
de `app/admin/temporadas/[id]/equipos/[equipoId]/actions.ts`.

`familias` (issue #302) modela la unidad familiar por separado del rol de
la persona que la compone: antes `familiares_deportista` vinculaba
directamente una persona con rol `familia` a sus hijos, así que dos
tutores de la misma familia con cuenta propia tenían que vincularse cada
uno por su lado al mismo hijo para ver lo mismo. `familia_tutores` vincula
una familia con una o varias personas con rol `tutor` (antes `familia`,
renombrado en la misma issue para no confundir el rol con la unidad);
índice único parcial `familia_tutores_un_contacto_principal` sobre
`familia_id` garantiza como máximo un `es_contacto_principal = true` por
familia, y el único `familia_tutores_familia_persona_unico` evita duplicar
el mismo vínculo. Una persona puede seguir acumulando varios roles a la vez
(`persona_roles` ya lo soporta) — un tutor puede ser también deportista de un
equipo.

`familiares_deportista` (issue #251) vincula una familia con uno o varios
hijos (persona con rol `deportista`) colgando de `familia_id`, no de un tutor
concreto: índice único `familiares_deportista_una_vez` sobre (`familia_id`,
`persona_deportista_id`) evita duplicar el mismo vínculo, pero no hay unicidad
sobre `persona_deportista_id` sola — un deportista podría en teoría tener más de
una familia vinculada. Se indexan ambas columnas: `familia_id` es el camino
caliente de hoy (listar los hijos de una familia al iniciar sesión,
resolviendo antes la familia del tutor vía `familia_tutores`,
`lib/familia/obtenerHijosFamilia.ts`); `persona_deportista_id` deja resuelto,
sin rediseño, "qué familiares hay que notificar dado un deportista" para la
notificación automática de ausencias prevista en una fase posterior (no
implementada todavía). La creación de personas con rol `tutor` (alta con
cuenta propia por invitación, que crea la familia, el tutor como su
contacto principal y el vínculo a uno o varios deportistas ya existentes,
`POST /api/familias`) es el alcance de la issue #251, reapuntada a la
unidad familiar en la #302. Sin datos reales en producción a fecha de la
#302, la migración no hizo backfill: cualquier vínculo previo se vació.

`personas.telefono` (`text`, `NULL`, issue #276) se añadió porque el
mockup contractual del Módulo Personas (`F051`/`F052`/`F053`) muestra una
columna "Teléfono" que no tenía ninguna fuente de datos hasta entonces — ni
`personas` ni `usuarios` la tenían. Se edita desde `/admin/personas`
(`actualizarDatosPersona()`, junto con el nombre); no se pide en el
formulario de alta, solo en la edición posterior.

`personas.dni`/`email`/`direccion` (todas `text`, `NULL`, issue #280)
siguen el mismo criterio que `telefono`: los añaden los mockups
contractuales F055 (`PersonHeader`/`DataCard`) y se editan solo desde
`/admin/personas` (`actualizarDatosPersona()`), no en el alta. `email` es
un contacto opcional propio de la persona, independiente del email de login
de `usuarios` — no toda persona tiene `usuarios` (techdebt #247), y ninguna
de las tres columnas lleva validación de formato ni `UNIQUE`. La #280
añadía también `foto_url` (foto de perfil en un bucket de Storage
`personas`); la techdebt #574 (épica #572, Compliance RGPD) la eliminó por
minimización de datos — migración `1790950709525_574-eliminar-foto-personas`.
No confundir con la foto de incidencia (`incidencias.foto_ruta`, antes `foto_url`), que se mantiene.

Desde la feature #582, el DNI ya no está en `personas`: se movió a
`datos_federativos_persona` (migración `1791060516328_582-datos-federativos-persona`,
que copió los existentes y borró la columna). Se sigue editando desde el mismo
modal de `/admin/personas`.

`actualizarDatosPersona()` edita además `usuarios.email` (el de login,
issue #297): antes de la #280 era el único email editable desde
`/admin/personas`; la #280 añadió el contacto opcional de arriba pero dejó
sin forma de cambiar el de login, que es el que de verdad hace falta poder
corregir (p. ej. si alguien se equivocó al invitar). A diferencia del
contacto, `usuarios.email` es `NOT NULL` con índice único case-insensitive
(`usuarios_email_unico`, `lower(email)`) — la función valida que no llegue
vacío y traduce la violación de unicidad (`23505` sobre ese índice) a un
mensaje legible, mismo criterio que `POST /api/entrenadores` al invitar.

`usuarios.persona_id` (FK a `personas`, `NOT NULL`, `ON DELETE CASCADE`) une
las credenciales de acceso con la persona a la que pertenecen. `sesiones`,
`equipos`, `incidencias` y el resto de tablas que hoy identifican a "el
entrenador" o "quien hizo X" (`entrenador_real_id`, `entrenador_asignado_id`,
`entrenador_principal_id`, `reportado_por`...) referencian `usuarios.id`, no
`personas.id` — esas columnas siempre identifican a alguien con credenciales
de acceso.

`usuarios.ultimo_login_en` (`timestamptz`, `NULL` hasta el primer login,
issue #275) se actualiza dentro de `iniciarSesion()` (`lib/actions/auth.ts`)
en el mismo momento en que se llama a `crearSesion()`. Es la única fuente
fiable de "última actividad" por persona: `sesiones_autenticacion` no sirve
porque `destruirSesion()` borra físicamente la fila al hacer logout.

`pabellones` y `canchas` (issue #258) tienen disponibilidad a dos niveles
independientes: `disponible` (`boolean`, `DEFAULT true`), `cierre_fecha_fin`
(`date`, `NULL` = cierre indefinido/repentino) y `cerrado_en`/`cerrado_por`
(auditoría de quién cerró y cuándo). Cerrar un pabellón NO propaga
`disponible = false` a sus canchas — la disponibilidad real de una cancha se
calcula como `pabellon.disponible AND cancha.disponible`, sin tocar cada fila
de `canchas` — así que reabrir el pabellón no exige revertir cada cancha una
a una. Reabrir es una acción explícita del admin que limpia los cuatro
campos (`CHECK pabellones_disponible_sin_cierre` / `canchas_disponible_sin_cierre`
exige que, si `disponible = true`, los otros tres campos sean `NULL`). Cerrar
un recurso inserta automáticamente una incidencia general (`incidencias.tipo
= 'cierre_recurso'`, con `pabellon_id` siempre relleno — también en un cierre de
cancha, con `cancha_id` además) cuya
`descripcion` es un snapshot de texto (motivo + equipos/sesiones afectados
en ese momento, sin recalcularse después) construido con
`equipos_sesiones_afectados_por_cierre()`. Su resolución es manual, igual
que el resto de incidencias — reabrir el recurso no la toca.

**Issue #260:** crear o editar un horario planificado, un entrenamiento
puntual, o importar un CSV de horarios, sobre una cancha no disponible
(`pabellon.disponible = false` o `cancha.disponible = false`) está
bloqueado — es la primera comprobación "dura" de horario de la app; el
resto de solapamientos (issue #164, colisión de cancha en el cuadrante)
solo avisan. La comprobación se hace en código de aplicación
(`lib/db/comprobarDisponibilidadCancha.ts`), no en una función SQL, porque
lee directamente las mismas dos columnas sin más lógica. No depende de
`cierre_fecha_fin`: al no auto-expirar el cierre (reabrir es manual), el
estado `disponible` en el momento de guardar es la única fuente de verdad.

**Issue #431:** `asistencias_evento.evento_id` referencia `eventos` directamente,
sin columna `tipo_evento` propia — `eventos.tipo` ya distingue
entrenamiento/partido/... desde la Fase 3/5 del análisis #239, y duplicarlo
aquí abriría la puerta a que se desincronizara. Único `(evento_id,
deportista_id)`: una sola respuesta de asistencia por deportista y evento.
`deportista_id` referenciaba `usuarios(id)` hasta la feature #579, que la
pasó a `personas(id)` (ver más abajo). `mensajes_equipo.entrenador_id` es nullable
con `ON DELETE SET NULL` (autoría, igual que `reportado_por`/`creador_id`).

**Issue #507 (épica #506):** evoluciona `mensajes_equipo` de "un mensaje
pertenece a un único equipo" a una relación muchos-a-muchos con `equipos` a
través de `mensajes_equipo_destinatarios` (`equipo_id`/`mensaje_id`), para
poder difundir un mismo comunicado a varios equipos. `equipo_id` es la
propia PRIMARY KEY de esa tabla (no hay columna `activo`): la existencia de
la fila ES el estado "activo para ese equipo", así que un equipo no puede
tener más de un comunicado activo a la vez, garantizado por la base de
datos — antes de esta issue, `mensajes_equipo.equipo_id`/`activo` solo lo
garantizaban por convención de `guardarMensajeEquipo()` (actualizar en el
sitio en vez de insertar). Sin histórico (igual que #440): publicar un
comunicado nuevo para un equipo libera su fila de destinatario anterior, y
si el mensaje que perdía ese destinatario se queda sin ninguno, se borra
por huérfano. Un equipo que comparta comunicado con otro y no forme parte
de una republicación nueva conserva el suyo sin cambios — por eso
`guardarMensajeEquipo()` solo actualiza el contenido en el sitio cuando el
mensaje vigente no está compartido con ningún otro equipo; si lo está,
inserta uno nuevo en vez de mutar el compartido.

**Issue #527:** primera interfaz multiequipo sobre este modelo.
`guardarMensajeEquipos()` generaliza la misma regla a varios destinatarios:
si los equipos elegidos son exactamente los destinatarios del mismo
comunicado vigente, lo actualiza en el sitio; si no, cada equipo elegido
libera su fila de destinatario anterior (los mensajes que quedan sin
ninguno se borran por huérfanos) y se inserta uno nuevo para todos ellos.
`guardarMensajeEquipo()` pasa a ser su caso de un único equipo. Sin cambios
de esquema.

**Issue #432:** primer consumo real de ambas tablas, desde `lib/deportista/`
(capa de datos del dashboard del deportista, épica #430) — todavía sin
interfaz ni Server Actions, solo funciones de lectura/escritura directa
sobre `pg`. Antes de escribir en `asistencias_evento`,
`registrarRespuestaAsistenciaDeportista()` comprueba que el evento pertenece
a un equipo donde el llamante tiene alta activa en `equipo_deportistas`; el
RLS (techdebt #982, ver "Row Level Security") es la segunda barrera.

**Feature #579 (épica #572 · Compliance RGPD, art. 7 LOPDGDD):** un menor
de 14 no puede tener cuenta propia, así que `POST /api/deportistas` puede
dar de alta solo la persona (fecha de nacimiento opcional desde la #622,
`personas.fecha_nacimiento_solo_anio` si solo se conoce el año) y crear la cuenta más
tarde, al cumplir 14, con `personaId`. Para que un deportista sin cuenta
tenga asistencia, `asistencias_evento.deportista_id` pasa a referenciar
`personas(id)` (`ON DELETE CASCADE`; la migración convirtió las filas
existentes con `usuarios.persona_id`), y la nueva `respondido_por` (FK
`usuarios`, `ON DELETE SET NULL`) guarda la cuenta que respondió — hoy el
propio deportista o, desde la feature #580, el tutor que responde por un
hijo de su familia. Sin fecha de
nacimiento cuenta como menor (`lib/fechaNacimiento.ts`,
`puedeTenerCuentaPropia`), mismo criterio que el acuse de la #578, salvo
que conste `personas.mayor_de_14_sin_fecha` (feature #622). La regla
de los 14 se comprueba solo en código (al crear la cuenta), no con un CHECK:
depende de la fecha de hoy.

**Issue #540 (sub-issue del análisis #458):** `lib/generarSesiones.ts` expone
`materializarOcurrencia(client, horarioPlanificadoId, fecha)`, extraída del
bucle de `asegurarSesionesDeHoy` (que ahora la reutiliza para "hoy") para
poder materializar (evento + sesión) una ocurrencia de cualquier fecha
dentro de la ventana de 6 semanas de "Próximo entrenamiento"/"Mi semana",
no solo la de hoy. `registrarRespuestaAsistenciaDeportista()` la llama con
el mismo `client` de su propia transacción cuando recibe
`horarioPlanificadoId`+`fecha` en vez de `eventoId`, así que materialización
y respuesta de asistencia se confirman o se deshacen juntas. Si la
ocurrencia ya tenía una cancelación pendiente en
`horarios_ocurrencias_canceladas`, se materializa igualmente (en estado
`cancelada`, mismo criterio que `asegurarSesionesDeHoy`) pero la respuesta
de asistencia se rechaza con error — no tiene sentido confirmar/rechazar
asistencia a un entrenamiento ya cancelado. Si la materialización crea una
incidencia de `conflicto_horario` (mismo trigger
`comprobar_conflicto_al_generar_sesion` que ya dispara `asegurarSesionesDeHoy`),
se notifica al gestor de material por email igual que en ese otro flujo.

---

# Seguridad

## Roles

Catálogo de `persona_roles.rol` (issue #247): `admin`, `secretaria` (feature
#581), `director_tecnico`,
`tesorero`, `responsable_material`, `entrenador`, `tutor`, `deportista` (`tutor`
antes `familia`, renombrado en la issue #302 para no confundir el rol con la
unidad familiar). Una persona puede tener varias filas (varios roles a la
vez) sin duplicarse — desde la issue #304, `/admin/personas` permite añadir
un rol adicional a una persona ya existente (p. ej. fichar como deportista a un
tutor, o vincular como tutor a un deportista) en vez de crear siempre una
persona/usuario nueva. Hoy `admin`, `secretaria` (feature #581),
`director_tecnico` (feature #603), `responsable_material` (feature #604),
`entrenador`, `deportista` (issue #250) y `tutor` (issue #251) tienen
usuario/login y pantallas propias; `tesorero` sigue catalogado como rol
asignable pero sin ninguna pantalla ni permiso todavía.

### Matriz de permisos (feature #581)

Fuente única: `PERMISOS_POR_ROL` en `lib/auth/permisos.ts`. El código pregunta
por un permiso, nunca por un rol (`puede()`, `comprobarPermiso()`,
`exigirPermiso()`).

| Permiso | Qué cubre | admin | secretaria | director_tecnico | responsable_material | entrenador | deportista | tutor |
|---|---|---|---|---|---|---|---|---|
| `accederAdmin` | Entrar en `/admin` (menú filtrado por permiso) | ✓ | ✓ | ✓ | ✓ | | | |
| `gestionarDeportivo` | Lo deportivo de `/admin` (feature #603): resumen, temporadas (equipos, plantillas, horarios, partidos, competiciones), cuadrante e importar/exportar horarios, reasignaciones | ✓ | | ✓ | | | | |
| `verPabellones` | Admin › Pabellones y canchas en solo lectura (feature #603) | ✓ | | ✓ | ✓ | | | |
| `gestionarBalones` | Editar el inventario de balones V4000/V5000 de cada cancha en Pabellones (feature #604) | ✓ | | | ✓ | | | |
| `verEstadisticas` | Admin › Estadísticas, en solo lectura (feature #604; antes iba con `gestionarDeportivo`) | ✓ | | ✓ | ✓ | | | |
| `accederOperaciones` | Admin › Operaciones: resolver, reabrir, reasignar y crear tareas (feature #603). Sin `gestionarClub`, solo las del ámbito de sus roles (`lib/operaciones/visibilidad.ts`): director técnico, área "Dirección Técnica"; responsable de material (feature #604), área "Material" e incidencias de subtipo `material`; en ambos, también las asignadas a alguien de ese rol o abiertas por alguien de ese rol | ✓ | | ✓ | ✓ | | | |
| `gestionarClub` | Lo que queda solo para el admin fuera de Personas: editar pabellones, canchas y cierres; ver todas las operaciones, eliminarlas y configurar las alertas | ✓ | | | | | | |
| `gestionarPersonas` | Admin › Personas: contacto, DNI, altas, edición, invitaciones, familias | ✓ | ✓ | | | | | |
| `gestionarAdministradores` | Dar de alta, editar o desactivar a un admin, una secretaria, un director técnico o un responsable de material | ✓ | | | | | | |
| `suprimirPersonas` | Suprimir (anonimizar y bloquear) los datos de una persona, irreversible (feature #585). Dar de baja y exportar van con `gestionarPersonas` | ✓ | | | | | | |
| `accederEntrenador` / `accederDeportista` / `accederFamilia` | Área propia del rol | | | | | ✓ | ✓ | ✓ |
| `verContactoDeportistas` | Edad y teléfono de los tutores de los deportistas de sus equipos, en el detalle de "Mis equipos" (feature #605) | | | | | ✓ | | |

`tesorero` no tiene ningún permiso todavía. El
director técnico nunca entra en Personas: en las plantillas de equipo ve el
nombre de los deportistas (dato deportivo, como un entrenador), no su
contacto ni su DNI. El DNI se muestra enmascarado a todos (`lib/dni.ts`); el
completo solo viaja al abrir el modal de edición. El entrenador (feature
#605) solo ve, de los deportistas con alta activa en sus equipos, la edad
(calculada en servidor; la fecha de nacimiento no sale de
`lib/entrenador/obtenerMisEquiposEntrenador.ts`) y el teléfono de los
tutores activos de familias activas. Lo da la base, no un filtro de código:
`contacto_deportistas_equipo()` solo responde al entrenador del equipo (ver
«Datos personales de mínimo privilegio»).

En SQL, las mismas reglas para RLS: `es_admin()` (`gestionarClub`) y
`puede_gestionar_personas()` (admin o secretaria) en las policies de
`personas`, `datos_federativos_persona` (#582), `usuarios`, `persona_roles`,
`familias`, `familia_tutores` y `familiares_deportista`; en `persona_roles`, la secretaria no puede escribir
filas `admin`/`secretaria`/`director_tecnico`/`responsable_material`
(features #603 y #604).
`puede_gestionar_deportivo()` (admin o director técnico, feature #603,
`gestionarDeportivo`) es la comprobación de las funciones `SECURITY DEFINER`
de las pantallas deportivas (ver "Funciones"); `puede_ver_estadisticas()`
(admin, director técnico o responsable de material, feature #604,
`verEstadisticas`), la de `estadisticas_entrenadores()`. Desde la feature #583 se aplican de verdad, y
además por club (ver "Row Level Security"); el código sigue comprobando
los permisos por su cuenta. `es_personal_del_club()` es quien entra en
Administración o es entrenador, y `puede_acceder_operaciones()`,
`accederOperaciones`. `tests/rpc/matrizPermisosSql.test.ts` (techdebt #895)
crea un usuario por rol y comprueba que cada una de estas funciones responde
lo mismo que `tienePermiso()`, y que los roles de `persona_roles_rol_check`
son los de `PERMISOS_POR_ROL`: un permiso cambiado en un solo lado hace
fallar la suite. Una función de permisos nueva se añade a su tabla.

Bugfix #652 (auditoría #650): toda Server Action comprueba el permiso por
sí misma — `proxy.ts` solo exige sesión y una acción se puede invocar por su
id desde cualquier ruta, así que el layout de su pantalla no la protege. En
SQL, `crear_entrenamiento_puntual()` lanza una excepción (`42501`) si quien
la llama no es admin ni tiene el rol `entrenador` (cualquier equipo), y
`puede_reportar_incidencia(null, null)` —incidencia general— solo devuelve
`true` al personal del club (`admin`, `secretaria`, `director_tecnico`,
`responsable_material`, `entrenador`); deportistas y familias no pueden
crearlas. Las ramas de sesión y de partido no cambian.

### Secretaria

Puede (feature #581): gestionar Admin › Personas — consultar y editar
datos personales (contacto, DNI), dar de alta e invitar deportistas,
familias y entrenadores, gestionar familias. No puede gestionar el resto
de Administración ni dar de alta, editar o desactivar a un admin o a otra
secretaria.

### Director técnico

Puede (feature #603): gestionar lo deportivo de Administración igual que el
admin — temporadas, equipos, plantillas, horarios, partidos, competiciones,
cuadrante, reasignaciones y estadísticas —; consultar pabellones y canchas
sin editarlos; y, en Operaciones, resolver, reabrir, reasignar y crear
tareas, solo sobre las que le afectan (área "Dirección Técnica", asignadas
a un director técnico o abiertas por uno). No entra en Personas, no elimina
operaciones ni configura alertas. Lo da de alta un admin
(`FormularioEntrenador`, rol "Director técnico").

### Responsable de material

Puede (feature #604): consultar pabellones y canchas y editar solo el
inventario de balones V4000/V5000 de cada cancha; consultar Estadísticas;
y, en Operaciones, resolver, reabrir, reasignar y crear tareas, solo sobre
las de su ámbito (área "Material", incidencias de subtipo `material` —que
el trigger crea en "Administración"—, asignadas a un responsable de
material o abiertas por uno). No entra en Personas, Temporadas, Cuadrante,
Reasignaciones ni Resumen; no elimina operaciones ni configura alertas.
Aterriza en `/admin/operaciones`. Lo da de alta un admin
(`FormularioEntrenador`, rol "Material").

### Admin

Puede gestionar:

- equipos
- entrenadores
- deportistas (alta con cuenta propia — issue #250)
- familias (alta con cuenta propia y vínculo con sus hijos — issue #251)
- pabellones
- horarios
- incidencias
- estadísticas

### Entrenador

Puede:

- consultar sus sesiones
- registrar balones
- cancelar entrenamientos autorizados
- reportar incidencias
- enviar solicitudes (issue #335)

### Deportista

Puede (issue #250):

- consultar su propia ficha (nombre, fecha de nacimiento) y el/los equipo(s)
  en los que tiene alta activa (`equipo_deportistas`, issue #249)

### Familia

Puede (issue #251):

- consultar los hijos vinculados (`familiares_deportista`) y el/los equipo(s)
  en los que cada uno tiene alta activa (`equipo_deportistas`, issue #249) —
  mismo dato que ve el propio deportista, sin acceso a nada de un deportista no
  vinculado a ella
- el calendario/entrenamientos no forma parte de esta vista todavía (llega
  en la Fase 3 del análisis #239)
- enviar solicitudes (issue #335)

---

## Row Level Security

**Estado (feature #583):** RLS real. El 100% del acceso a datos desde
`app/`/`lib/` pasa por `lib/db/` (techdebt #413; solo Storage sigue por el
SDK de Supabase), y `lib/db/pool.ts` conecta con el rol `app_voleibol`
(`DATABASE_URL_APP`): no es dueño de las tablas ni tiene `BYPASSRLS`, así
que todas las políticas se le aplican. Las migraciones siguen corriendo como
`postgres` (`DATABASE_URL`), igual que las funciones `SECURITY DEFINER`,
que por eso siguen saltándose el RLS — a propósito. No se usa `FORCE ROW
LEVEL SECURITY`: solo afecta al dueño, que es justo quien debe saltárselo.

Rol `app_voleibol` (migración `1791063011561_583-rls-real`): se crea sin
`LOGIN` ni contraseña (la contraseña nunca va en una migración) y se activa a
mano en cada entorno — ver docs/CI.md. Tiene `SELECT/INSERT/UPDATE/DELETE`
en todas las tablas de `public` salvo `pgmigrations`, y `EXECUTE` en todas
las funciones; los `ALTER DEFAULT PRIVILEGES` de esa migración se lo dan
también a las tablas y funciones que creen migraciones futuras.

Rol `copia_seguridad` (techdebt #903, migración
`1793400000000_903-rol-copia-seguridad`): el de la copia de seguridad diaria
(`pg_dump` de `public`, docs/CI.md §"Copias de seguridad"). `SELECT` en todas
las tablas y secuencias de `public`, también en las futuras (privilegios por
defecto de `postgres`), y `BYPASSRLS`: `pg_dump` aborta en las tablas con RLS
si el rol no la salta. Sin escritura ni DDL. Sin `LOGIN` en la migración, como
los otros dos.

Rol `web_publica` y vistas `web_publica_*` (feature #728, migración
`1791665925971_728-web-publica`): la web pública de partidos
(`rotamos.github.io/<slug>/`) la genera un workflow de GitHub Actions que
lee **solo** estas vistas con el rol `web_publica` (sin `LOGIN` en la
migración; contraseña a mano en cada entorno, como `app_voleibol` — ver
docs/CI.md). Las vistas son de `postgres` (sin `security_invoker`): leen
sin pasar por RLS y exponen solo columnas públicas, limitadas a la
temporada activa (`temporadas.activa`) de cada club (`club_id`):

| Vista | Contenido |
|-------|-----------|
| `web_publica_club` | `id`, `nombre`, `nombre_corto`, `escudo_url`, `paleta` y la temporada activa (`temporada_id`, `temporada_nombre`); desde el bugfix #823, al final, `patrocinadores_orden_aleatorio` |
| `web_publica_equipos` | Equipos de la temporada activa (`club_id`, `id`, `nombre`) |
| `web_publica_partidos` | Las columnas de `consultarPartidosCalendario` (partido, evento, equipo, competición, proveedor, cancha y pabellón) más las de la etiqueta de competición de `obtenerPartidosAdmin`; desde la feature #799, al final, `competicion_id`, `resultado_manual`, `posicion_propia` y `posicion_rival` (análisis del rival, etiqueta, asterisco y posición). Sin entrenador, asistencia ni convocatoria |
| `web_publica_clasificaciones` | Una fila por fila de `clasificaciones` de las competiciones de los equipos de la temporada activa, con los datos de su competición y proveedor (desde la feature #742, también el desglose de la clasificación completa, al final; desde el bugfix #1030, migración `1795300000000_1030-orden-clasificaciones-web-publica`, `competicion_fecha_fin` y `competicion_creada_en`, para ordenar las competiciones de cada equipo como la app con `SQL_ORDEN_COMPETICIONES_WEB_PUBLICA`) |
| `web_publica_partidos_competicion` | Feature #868 (migración `1792480000000_868-partidos-competicion`): una fila por fila de `partidos_competicion` de las competiciones de los equipos de la temporada activa (`club_id`, `competicion_id`, `proveedor_code` y las columnas de la tabla) más `partido_id` — el partido de nuestro equipo que corresponde a esa fila (`partidos` con el mismo `competicion_id` y `external_id`), `NULL` en los ajenos |
| `web_publica_escudos` | Techdebt #738 (migración `1791675254585_738-escudos-clubes`): `proveedor_code`, `club_id_externo` y `url` de los escudos ya guardados de `escudos_clubes` (sin los clubes sin escudo). Sin filtro por club: los escudos no son de ningún club |
| `web_publica_patrocinadores` | Bugfix #823 (migración `1792098010386_823-patrocinadores-web-publica`): patrocinadores **activos** con lo justo para la franja del pie — `id`, `club_id`, `nombre`, `logo_url`, `web`, `destino_logo` y `orden` —, sin descripción ni contacto (dirección, persona, email, teléfono, acción de contacto): la web pública solo pinta la franja. No depende de la temporada |

`web_publica` solo tiene `SELECT` sobre esas vistas (y `USAGE` del esquema):
ninguna tabla, ninguna escritura. `PUBLIC`, `anon` y `authenticated`, sin
acceso (`REVOKE` explícito). `app_voleibol` también puede leerlas, por los
privilegios por defecto de #583 (inocuo). Lo comprueba
`tests/lib/obtenerDatosWebPublica.test.ts`.

**Identidad de cada transacción** (`lib/db/conTransaccion.ts`):

- `conTransaccion(fn, usuarioId)` — usuario con sesión; `usuarioId` es
  obligatorio. Fija `app.current_user_id`, que las políticas leen con
  `app_current_user_id()`.
- `conTransaccionSistema(fn)` — proceso sin usuario: login, sesión y tokens
  (`lib/auth/`), crons (`cerrarSesionesVencidas`, sincronización de
  competiciones), avisos por email (`notificarIncidencia.ts`), alertas y
  datos públicos (`club.ts`, `textosLegales.ts`). Fija `app.contexto =
  'sistema'`, que las políticas aceptan con `app_es_sistema()`. Es el
  único camino sin usuario: no usarlo donde haya alguien identificado.

**Alcance:** todas las tablas con RLS tienen políticas reales para
`app_voleibol` (feature #583 en las de datos personales, techdebt #892 en el
resto); ninguna lo deja todo abierto, y lo comprueba
`tests/rpc/rlsReal.test.ts`. Por grupos: datos personales, por club y rol;
credenciales y seguridad, solo el camino de sistema; plantillas,
asistencias, convocatorias y mensajes, por equipo, rol y persona;
incidencias, operaciones e historiales, por función; lo deportivo y las
ligas, lectura para el club y escritura de la gestión deportiva, el
personal, el equipo o el árbitro asignado; catálogo y configuración,
lectura para el club y escritura de quien lo gestiona. La
auditoría (#584) tiene su propia tabla, `auditoria_datos_personales`
(ver "Tablas principales"): solo lectura para el admin de su club.

Reglas por tabla (todas aceptan además `app_es_sistema()`):

| Tabla | Ver | Escribir |
|-------|-----|----------|
| `personas` | Cualquier usuario, las de su club, **sin las columnas de contacto** (`telefono`, `email`, `direccion`, `fecha_nacimiento`, `fecha_nacimiento_solo_anio`, `mayor_de_14_sin_fecha`); el contacto, por `personas_completas` | Admin/secretaría de su club |
| `personas_completas` (vista) | Admin/secretaría de su club, la propia persona y quien está a su cargo (`persona_propia_o_a_cargo()`) | Nadie (solo lectura) |
| `usuarios` | Cualquier usuario, los de su club, **sin `email`**; el email, por `usuarios_completos` | Admin/secretaría de su club. Una cuenta no actualiza su propia fila |
| `usuarios_completos` (vista) | Admin/secretaría de su club y la propia cuenta | Nadie (solo lectura) |
| `credenciales_usuario` | Solo el camino de sistema | Solo el camino de sistema; las contraseñas, además, con `fijar_contrasena_usuario()`, y quitar la verificación en dos pasos, con `quitar_segundo_factor_usuario()` |
| `persona_roles` | Cualquier usuario, los de su club | Admin de su club; secretaría, salvo filas `admin`/`secretaria` |
| `datos_federativos_persona` | La propia persona; admin/secretaría de su club | Admin/secretaría de su club |
| `familias`, `familia_tutores`, `familiares_deportista` | Admin/secretaría de su club y, de las demás cuentas, solo su propia familia (`familia_propia()`: tutora o hija) | Admin/secretaría de su club |
| `aceptaciones_textos_legales` | Los propios; admin/secretaría, los de su club | Cada uno, los suyos (`INSERT`); sin `UPDATE`/`DELETE` |
| `auditoria_datos_personales` | Admin de su club | Nadie (sin privilegio `INSERT`/`UPDATE`/`DELETE`); solo los triggers, `registrar_lectura_dni()`, `registrar_exportacion_datos()` y `suprimir_persona()` |
| `datos_bloqueados_persona` | Nadie (sin ningún privilegio) | Nadie; solo `suprimir_persona()` y `purgar_datos_vencidos()` |
| `equipo_deportistas`, `equipo_deportista_posiciones` | Cualquier usuario, las de los equipos de su club | Admin, dirección técnica o secretaría de su club (`puede_editar_plantilla()`) |
| `asistencias_evento` | La propia deportista y su familia; el entrenador del equipo; admin/secretaría de su club | La propia deportista o su familia (`INSERT`/`UPDATE`); el entrenador del equipo retira las de las no convocadas (`DELETE`) |
| `convocatorias_partido` | Cualquier usuario de su club | El entrenador del equipo del partido (`INSERT`/`DELETE`) |
| `mensajes_equipo` | Su autor; los entrenadores de los equipos destinatarios; quien tiene alta activa en ellos y su familia; cualquier entrenador, los que se han quedado sin destinatarios | Publica un entrenador como autor; edita un entrenador de un equipo destinatario; borra su autor, o cualquier entrenador si se ha quedado sin destinatarios |
| `mensajes_equipo_destinatarios` | Cualquier usuario, los de los equipos de su club | El entrenador del equipo (`INSERT`/`DELETE`) |
| `mensajes_equipo_lecturas` | Cada usuario, las suyas | Cada usuario, las suyas (`INSERT`) |
| `incidencias` | El personal del club (`es_personal_del_club()`: admin, secretaría, dirección técnica, material y entrenadores) y quien ve su operación | El detalle lo crea quien ha abierto su operación; lo modifica quien entra en Operaciones (`puede_acceder_operaciones()`); lo borra el admin (lo normal es borrar la operación) |
| `operaciones` | Quien entra en Operaciones, todas; cada usuario, las que ha abierto o tiene asignadas; secretaría, las de personas de su club; el personal del club, todas las de tipo incidencia | Tareas, Operaciones; solicitudes, entrenadores y familias; incidencias, quien puede reportarlas; alertas sin creador, el sistema u Operaciones. Las resuelve Operaciones, y secretaría las de personas de su club; las borra el admin |
| `historial_balones`, `historial_cancelaciones` | Admin | Nadie (las escriben funciones `SECURITY DEFINER`) |
| `historial_reasignaciones` | Dirección deportiva y gestión de personas | Nadie (`reasignar_sesion()`/`reasignar_partido()`) |
| `historial_operaciones_responsable` | Quien entra en Operaciones | Quien entra en Operaciones |
| `historial_cierres_automaticos` | El personal del club | Solo el camino de sistema (cron) |
| `historial_sincronizaciones_competicion` | Dirección deportiva | Dirección deportiva o el camino de sistema |
| `operaciones_resumen_temporada` | Quien entra en Operaciones | Nadie (solo `purgar_datos_vencidos()`) |
| `eventos` | Cualquier usuario de su club (`app_club_id()`) | Gestión deportiva (`puede_gestionar_deportivo()`); una ocurrencia de horario la materializa también el personal o un miembro del equipo (`INSERT`) |
| `evento_canchas`, `partidos_competicion`, `horarios_planificados` | Cualquier usuario de su club | Gestión deportiva |
| `horarios_ocurrencias_canceladas` | Cualquier usuario de su club | Gestión deportiva; al materializar, también el personal o un miembro del equipo la retira (`DELETE`) |
| `sesiones` | Cualquier usuario de su club | La crea el personal (o un miembro del equipo, al materializar); la lleva el personal del club (`UPDATE`; qué entrenador, lo decide el código: `puedeEditarSesion`); la borra la gestión deportiva |
| `partidos` | Cualquier usuario de su club | Los crea y borra la gestión deportiva; los lleva el personal del club (`UPDATE`) |
| `liga_*` | Cualquier usuario de su club | El organizador (gestión deportiva); el resultado, los puntos y las correcciones de un partido, también su árbitro asignado (`arbitra_partido_liga()`) |
| `clubes`, `pabellones`, `canchas`, `pabellon_checklist_items`, `patrocinadores`, `textos_legales`, `configuracion_alertas` | Cualquier usuario de su club (las páginas públicas, por el camino de sistema) | El admin (`gestionarClub`) |
| `canchas_balones` | Cualquier usuario de su club | Admin o responsable de material (`gestionarBalones`) |
| `cierres_pabellon`, `cierres_pabellon_items` | Cualquier usuario de su club | El personal del club (los completa el entrenador) |
| `equipos`, `temporadas`, `temporada_organizadores`, `competiciones`, `proveedores_competicion`, `catalogo_competiciones_proveedor`, `clasificaciones` | Cualquier usuario de su club | Gestión deportiva |
| `escudos_clubes` | Cualquier usuario de su club | Cualquier usuario de su club (caché que rellena quien ve el escudo) |
| `sesiones_autenticacion`, `tokens_credencial`, `intentos_acceso`, `historial_intentos_acceso_bloqueado`, `visitas_web_publica`, `marcadores_partido` | Solo el camino de sistema (política `"Solo el camino de sistema"`); la fecha de la última invitación, admin/secretaría de su club con `fecha_ultima_invitacion()` | Solo el camino de sistema |

El club del usuario sale de su persona: `app_club_id()`; `app_persona_id()`,
`persona_es_de_mi_club()` y `familia_es_de_mi_club()` y `familia_propia()` completan las
funciones de apoyo, y para las tablas de los equipos (techdebt #982)
`equipo_es_de_mi_club()`, `entrena_equipo()`/`entrena_evento()`/`entrena_partido()`
(entrenador principal o secundario del equipo), `persona_propia_o_a_cargo()`
(la propia persona o un hijo de su familia), `pertenece_a_equipo()` (alta
activa propia o de un hijo) y `puede_editar_plantilla()`; para operación
(techdebt #983) `puede_acceder_operaciones()` (admin, dirección técnica o
material, como el permiso `accederOperaciones`) y `es_personal_del_club()`;
para las ligas (techdebt #984) `arbitra_partido_liga()` (mismo criterio que
`usuarioArbitraPartido`); y para el marcador en directo (feature #1109)
`relacion_marcador_partido()`: `anotar` (entrenadores del equipo, quien lleva el
partido y las familias de los deportistas del equipo o convocados), `seguir`
(esos deportistas) o `NULL`; y `ve_cronologia_marcador()` (feature #1110): esos
mismos, por cualquiera de los dos partidos de un derbi, y quien gestiona lo
deportivo o las personas. `resultados_marcador(uuid[])` y
`cronologia_marcador(uuid)` leen `marcadores_partido` para quien tiene sesión y
nunca devuelven la clave de edición. Son `SECURITY DEFINER` para que una política no vuelva a
pasar por las políticas de `usuarios`/`personas`. La lectura de
`personas` y `usuarios` es por club porque las pantallas de todos los roles
muestran nombres de compañeros, entrenadores y tutores; lo que el rol no debe
ver lo limitan las columnas de contacto (abajo), la tabla aparte del DNI (#582)
y la matriz de permisos del código (#581).

### Datos personales de mínimo privilegio (techdebt #1041)

La RLS es la segunda barrera: si una consulta nueva olvida un filtro (o hay
una inyección), una cuenta sin permiso de gestión no puede leer a nivel de
base el contacto de las personas ajenas, ni sus familias, ni las credenciales.

- **Contacto de `personas`** (`telefono`, `email`, `direccion`,
  `fecha_nacimiento`, `fecha_nacimiento_solo_anio`, `mayor_de_14_sin_fecha`) y
  `usuarios.email`: `app_voleibol` no tiene `SELECT` en esas columnas
  (privilegio por columna; sí `INSERT`/`UPDATE`). Se leen por
  `personas_completas` y `usuarios_completos`, vistas del dueño (sin
  `security_invoker`: es lo que les deja leer lo que la tabla niega) que
  filtran por rol dentro de la propia vista y son de solo lectura (sin
  `INSERT`/`UPDATE`/`DELETE` para `app_voleibol`: una vista simple se
  actualizaría como dueña, saltándose la RLS). Una consulta que necesita el
  contacto usa la vista en lugar de la tabla (`from personas_completas p`,
  `join usuarios_completos u`); la que solo necesita el nombre sigue leyendo
  `personas`. Una vista no tiene clave primaria: si la consulta agrupa, el
  contacto se lee con una subconsulta (`SELECT_PERSONA_CUENTA`).
- **Quién ve la fila de la vista:** el camino de sistema; quien gestiona
  personas (`puede_gestionar_personas()`), las de su club; la propia persona y
  quien está a su cargo (`persona_propia_o_a_cargo()`); y, en
  `usuarios_completos`, la propia cuenta. Las demás, nada.
- **Una columna nueva** de `personas` o `usuarios` nace sin `SELECT` para
  `app_voleibol`: si no es de contacto, la migración la concede
  (`GRANT SELECT ("columna")`); si lo es, entra en la vista.
  `tests/rpc/rlsRealDatosPersonales.test.ts` lista las columnas ocultas.
- **Credenciales** (`password_hash`, `google_id`): en `credenciales_usuario`,
  solo del camino de sistema. `lib/auth/credenciales.ts` las lee y las fija;
  una alta con contraseña temporal o un restablecimiento (los hace quien
  gestiona personas, dentro de su transacción) pasan por
  `fijar_contrasena_usuario(usuario, hash, debe_cambiar)`, que solo admite al
  sistema o a quien gestiona personas en su club, y no a una secretaría sobre
  una cuenta de dirección (`admin`, `secretaria`, `director_tecnico`,
  `responsable_material`). Con la misma regla,
  `quitar_segundo_factor_usuario(usuario)` borra la verificación en dos pasos
  de una cuenta que ha perdido el móvil (`false` si no la tenía) y deja una
  fila en `auditoria_datos_personales` (`tabla = 'credenciales_usuario'`,
  `operacion = 'UPDATE'`, `{"segundo_factor": true}` → `false`, sin el
  secreto). Las columnas `totp_*` (secreto cifrado, último paso y hashes de
  los códigos de recuperación) solo las lee y escribe
  `lib/auth/segundoFactor.ts` por el camino de sistema.
- **Una cuenta no actualiza su propia fila de `usuarios`:** `activo`,
  `debe_cambiar_contrasena` y `email` solo los cambia quien gestiona personas o
  el camino de sistema (último acceso, cambio de contraseña inicial y cambio de
  email confirmado con el enlace; la sesión o el token ya se han comprobado).
- **Familias:** `familias`, `familia_tutores` y `familiares_deportista` solo
  las ve quien gestiona personas y, de las demás cuentas, su propia familia.
- **Entrenador (feature #605):** edad de las deportistas de su equipo y
  teléfono de sus tutores, con `contacto_deportistas_equipo(equipo)`
  (`SECURITY DEFINER`: solo responde al entrenador principal o secundario del
  equipo con el rol `entrenador`, y solo de las altas activas).

**Data API (PostgREST):** la app no la usa. En Producción se desactiva en el
panel de Supabase; en local se mantiene activa solo porque los tests
siembran datos con el cliente `service_role` (`admin.from(...)`). `anon` y
`authenticated` no tienen ninguna política en las tablas sensibles.

**Sin permisos públicos (techdebt #656):** defensa en profundidad para no
depender de que la Data API siga desactivada. `anon` y `authenticated` no
tienen ningún privilegio sobre tablas, secuencias ni funciones de `public`
(solo `USAGE` del esquema), y los `ALTER DEFAULT PRIVILEGES FOR ROLE
postgres` ya no se los dan a lo que creen las migraciones futuras (migración
`1791480537348_656-retirar-permisos-publicos`). Toda política tiene
destinatario (`TO app_voleibol`; las `"Sin acceso vía PostgREST"`, `TO anon,
authenticated`): una política sin `TO` se aplica a `PUBLIC`. Vía PostgREST,
`anon`/`authenticated` reciben un error de permisos, nunca filas.
`service_role` y `app_voleibol` no cambian.

**Regresión:** `tests/rpc/rlsReal.test.ts` comprueba por rol y por club,
que toda tabla con RLS tenga alguna política para `app_voleibol` (una tabla
nueva con RLS y sin política sería invisible para la app) y, desde la
techdebt #656, que toda política tenga destinatario y que ningún objeto de
`public` (ni los privilegios por defecto) dé permisos a
`anon`/`authenticated`/`PUBLIC`. Los tests siembran
y limpian con la conexión de dueño (`tests/setup/conTransaccionPropietario.ts`),
nunca ejercitan el código de la app con ella.

`sesiones_autenticacion`, `tokens_credencial` e `intentos_acceso` (techdebt #654)
solo las toca el camino de sistema (`conTransaccionSistema`: login, sesión,
tokens, límite de intentos), igual que `historial_intentos_acceso_bloqueado`.
Una transacción de usuario, aunque sea de un admin, no ve ni escribe ninguna
fila: lo que un usuario hace sobre ellas va después de su propia transacción
(`revocarSesionesUsuario()` tras fijar una contraseña, `consumirTokenCambioEmail()`
tras aplicar el email nuevo), y la única lectura de una pantalla, la fecha de
la última invitación en las fichas de Admin › Personas, pasa por
`fecha_ultima_invitacion(p_usuario_id)` (`SECURITY DEFINER`: `null` si quien
pregunta no gestiona personas o la cuenta es de otro club).
`historial_cierres_automaticos` la usan solo los crons. Ni `anon` ni
`authenticated` (PostgREST) deben ver una fila de ninguna.

`pgmigrations` (tabla de bookkeeping de `node-pg-migrate`, fuera del dump de
`docs/schema.sql` por no ser parte del modelo de datos de la app) sigue el
mismo patrón: `node-pg-migrate` corre como dueño de la tabla, así que no le
afecta; PostgREST no debe ver ninguna fila.

Las 4 (y `intentos_acceso`) tienen una policy `"Sin acceso vía PostgREST"` (`FOR ALL TO anon,
authenticated USING (false)`, migración
`1789582083495_denegar-explicitamente-postgrest-tablas-sin-policy`) en vez
de depender de la ausencia de policies: RLS activo sin ninguna policy ya
bloqueaba a `anon`/`authenticated` por defecto, pero el linter de Supabase
lo marcaba como `INFO` (`rls_enabled_no_policy`, issue #309) al no poder
distinguir "acceso cero a propósito" de un olvido. La policy explícita deja
la intención por escrito sin cambiar ningún comportamiento observable.

Las 5 tablas del modelo de datos de Competiciones (issue #357:
`proveedores_competicion`, `competiciones`, `catalogo_competiciones_proveedor`,
`clasificaciones`, `historial_sincronizaciones_competicion`; migración
`1790013705627_357-modelo-datos-competiciones`) — y, con el mismo patrón,
`temporada_organizadores` (feature #750) — tienen la misma policy
`"Sin acceso vía PostgREST"` para `anon`/`authenticated`; sus políticas para
`app_voleibol` (quién ve y escribe qué) están en la tabla de reglas de arriba.

**Antes de la #583** el RLS era decorativo sobre `lib/db/` (decisión de la
issue #181, cierre de la épica #120): la app conectaba como dueña de las
tablas y la única barrera era el código. Esa decisión queda sustituida por la
de la #583, pero la comprobación explícita en código sigue siendo
obligatoria: es la primera barrera, y el RLS la segunda.

Principios:

- Nunca ampliar una policy para resolver un caso puntual.
- El acceso extraordinario se realiza mediante funciones `SECURITY DEFINER`.
- El código nunca debe asumir permisos implícitos.
- Toda Server Action/Route Handler que escriba (o lea algo sensible) vía
  `lib/db/conTransaccion()` debe comprobar por sí misma quién puede hacer
  qué — el RLS es una segunda barrera, a menudo más amplia que la regla
  fina de cada acción. Si una tabla tiene una policy pensada para "solo el
  admin" o "solo el propio usuario", esa misma condición debe replicarse
  explícitamente en el código antes de escribir.
- Tabla nueva: `ENABLE ROW LEVEL SECURITY` y, en la misma migración, sus
  políticas reales para `app_voleibol` (nunca `USING (true)`). Sin política,
  la app no la ve.
- Toda política nueva lleva `TO app_voleibol` (o el rol que corresponda):
  sin `TO` se aplica a `PUBLIC` (techdebt #656).
- Una función en una política se envuelve en `(select …)` —
  `USING ((select app_es_sistema()))` —: así Postgres la evalúa una vez por
  consulta y no una por fila (techdebt #892).
- Nombres de política de 63 caracteres como máximo: Postgres trunca los
  identificadores más largos sin error (dos políticas de la #583 quedaron
  cortadas y se renombraron en `1791064015111_583-renombrar-politicas-largas`).

**GRANT EXECUTE en funciones RPC (issue #308, avisos Supabase):** por
defecto Supabase concede `EXECUTE` a `anon` y `authenticated` en toda
función nueva de `public`. Todas las funciones `SECURITY DEFINER` de esta
app se invocan hoy por SQL directo dentro de `lib/db/` (dueño de tablas) —
ninguna ya vía PostgREST — así que ese grant por defecto es superficie de
ataque innecesaria y se revoca explícitamente (migración
`1789572393799_revocar-execute-rpc-funciones-internas`). Hasta la techdebt
#413, `balones_disponibles_cancha`, `comprobar_conflicto_horario`,
`cuadrante_entrenamientos_puntuales`, `entrenadores_activos`,
`nombres_usuarios` y `sesion_sigue_en_conflicto` mantenían `EXECUTE` en
`anon` porque se seguían llamando vía `.rpc()` desde el servidor con la anon
key, tras comprobar ya la sesión propia de la app; esa techdebt las migró a
`pool.query()` y revocó ese grant en la misma migración — quedan en la misma
situación que `club_unico_id` (issue #308): ningún camino de la app depende
ya de `EXECUTE` para `anon`/`authenticated` en ninguna función. `authenticated`
no se concede nunca: ese rol de Supabase Auth no existe en el modelo de
identidad propia de la app, así que conservarlo sería un grant muerto. Al
crear una función `SECURITY DEFINER` nueva, revisar si de verdad necesita ser
alcanzable vía `.rpc()` (hoy ninguna lo necesita) y, si no, revocarle
`EXECUTE` de `anon`/`authenticated` en la misma migración que la crea.
Desde la techdebt #656 los privilegios por defecto ya no conceden nada a
`anon`/`authenticated`, pero el `EXECUTE` a `PUBLIC` lo pone Postgres
igualmente (ver la trampa siguiente): sigue haciendo falta `REVOKE ALL ...
FROM PUBLIC` y `GRANT EXECUTE ... TO app_voleibol, service_role`.

**Trampa: revocar de `anon`/`authenticated` no basta — hay que revocar de
`PUBLIC` (issue #308).** Postgres concede `EXECUTE` a `PUBLIC` por defecto
al crear cualquier función, y todo rol — `anon` y `authenticated`
incluidos — es miembro implícito de `PUBLIC`. `docs/schema.sql` nunca tuvo
un `REVOKE ALL ... FROM PUBLIC` para ninguna función, así que un
`REVOKE EXECUTE ... FROM anon, authenticated` sin más deja el acceso
intacto por la vía de `PUBLIC` (comprobado con
`information_schema.routine_privileges` tras aplicar la primera versión de
esta migración: `anon`/`authenticated` seguían listados como `PUBLIC`).
Migración de corrección:
`1789578073310_revocar-execute-public-funciones-security-definer`. Al
restringir una función `SECURITY DEFINER`, revocar siempre `EXECUTE` de
`PUBLIC` explícitamente — revocar solo de roles concretos no es
suficiente.

**Segunda trampa: una función usada dentro de una policy de RLS necesita
`EXECUTE` aunque nadie la llame vía `.rpc()` (issue #308).** `es_admin()` y
`puede_reportar_incidencia()` no aparecían en ningún grep de `.rpc(` sobre
`app/`/`lib/`, pero sí se invocan dentro de expresiones `USING`/`WITH
CHECK` de policies (`docs/schema.sql`: policies con `es_admin()`, las de
personas/familias con `puede_gestionar_personas()` desde la feature #581, la de
`incidencias` con `puede_reportar_incidencia()`). Postgres evalúa esas
expresiones con el rol que ejecuta la consulta — para cualquier tabla con
RLS leída vía PostgREST eso es `anon` o `authenticated` — así que ese rol
necesita `EXECUTE` sobre la función para que la policy pueda evaluarse,
aunque el resultado sea siempre `false` (sin identidad propia). Revocarles
`EXECUTE` no las protege de nada (siguen sin devolver datos reales) pero sí
rompe el contrato de `tests/rpc/politicasLecturaAutenticados.test.ts`:
un cliente PostgREST debe ver 0 filas, nunca un error de permisos
(`42501 permission denied for function es_admin`). Migración de
corrección: `1789578346840_restaurar-execute-funciones-usadas-en-rls`
(restaura `EXECUTE` en `anon`/`authenticated`, no en `PUBLIC`). Antes de
revocar `EXECUTE` de una función `SECURITY DEFINER`, comprobar también que
no aparezca dentro de ninguna expresión `USING`/`WITH CHECK` de
`docs/schema.sql` — no basta con buscar llamadas `.rpc()` en el código de
la app.

Desde la techdebt #656 esta trampa ya no aplica: todas las políticas que
usan estas funciones son `TO app_voleibol`, y `anon`/`authenticated` no
tienen privilegio sobre ninguna tabla, así que nunca llegan a evaluarlas. Se
les retiró `EXECUTE` en las 6 que lo conservaban (`app_current_user_id`,
`es_admin`, `puede_gestionar_personas`, `puede_reportar_incidencia`,
`crear_operacion_para_incidencia`, `borrar_operacion_de_incidencia`), y el
contrato de `tests/rpc/politicasLecturaAutenticados.test.ts` pasó de "0
filas" a "error de permisos". La regla para el futuro es la de la trampa
anterior: la función solo necesita `EXECUTE` para el rol que evalúa la
política (`app_voleibol`).

**`incidencias` y `operaciones` (techdebt #983):** las reglas están en la
tabla de "Row Level Security". Una incidencia la crea quien puede reportarla
(`puede_reportar_incidencia()`, en la política de INSERT de `operaciones`)
con `crear_incidencia()`, que no es `SECURITY DEFINER` y pasa por el RLS de
quien la llama; las funciones que crean incidencias de conflicto o de
balones son `SECURITY DEFINER` y no pasan por el RLS. Las alertas (`tipo = 'alerta'`,
sin `creador_id`) las crea el camino de sistema (crons, avisos, páginas
huérfanas, intentos de acceso) o quien abre Operaciones, que las detecta al
cargar la bandeja; por eso quien entra en Operaciones ve todas las
operaciones y el código (`lib/operaciones/visibilidad.ts`) filtra el ámbito
de cada rol.

---

# Funciones principales

## Sesiones

| Función | Responsabilidad |
|---|---|
| crear_entrenamiento_puntual | Crear sesión puntual (solo admin o entrenador — bugfix #652). Toma antes un `pg_advisory_xact_lock` por cancha y otro por equipo, en ese orden: dos altas simultáneas en el mismo hueco se hacen una tras otra y la segunda ve a la primera, así que queda con su `conflicto_aviso` y su incidencia `conflicto_horario`. El solape sigue permitido; el bloqueo solo evita que pase sin aviso (techdebt #897) |
| cancelar_entrenamiento | Cancelar sesión (no si ya ha terminado — bugfix #146) |
| deshacer_cancelacion_entrenamiento | Revertir cancelación (no si ya ha terminado — bugfix #146) |
| reasignar_sesion | Cambiar entrenador (solo a un entrenador activo — ver «Entrenadores y responsables asignados») |
| balones_disponibles_cancha | Inventario disponible (esperados − perdidos − faltantes de inicio abiertos + repuestos; feature #267) |
| balones_debidos_sesion | Feature #267: balones que debía haber al empezar un entrenamiento (disponibles de su cancha y tipo sin el efecto de la propia sesión). `SECURITY DEFINER` |
| sincronizar_incidencia_balones | Feature #267: crea, actualiza o retira la incidencia de material de balones de una sesión o un partido (`inicio`/`fin`/`partido`); devuelve el id solo si la crea. `SECURITY DEFINER`, comprueba `puede_reportar_incidencia()` (quien lleva la sesión no puede actualizar `operaciones` ni `incidencias` por RLS); bloquea la sesión o el partido (`FOR NO KEY UPDATE`) para que dos llamadas a la vez no abran dos; en el camino de sistema (`app_es_sistema()`, cierre automático) no hay usuario y la incidencia queda a nombre de quien llevaba la sesión (bugfix #887, migración `1793600000000_887-incidencia-balones-cierre-automatico`) |
| incidencias_balones_pabellones | Feature #267: incidencias de balones abiertas y repuestas, para el inventario y el aviso de Pabellones. `SECURITY DEFINER` |

---

## Partidos (feature #587)

| Función | Responsabilidad |
|---|---|
| reasignar_partido | Cambiar quién lleva un partido (o deshacerlo; solo a un entrenador activo) |
| balones_disponibles_pabellon | Inventario disponible de todo un pabellón |
| recalcular_conflicto_partido / recalcular_conflictos_partidos_entrenador | Abrir/resolver la incidencia de solape de un partido / de todos los de un entrenador |
| partido_en_conflicto_entrenador | Partido que se solapa con otro del mismo responsable en otro lugar |
| lugar_partido_normalizado | Lugar de un partido para compararlo (feature #756): nombre del pabellón propio o `lugar`, normalizado |
| evento_ocupa_cancha | Si un evento (partido) ocupa una cancha (feature #841): su `cancha_id`, sus filas de `evento_canchas` o, sin ninguna, todas las canchas de `eventos.pabellon_id`; `comprobar_conflicto_horario()` la usa en sus ramas de partidos |
| canchas_ocupadas_evento | Ids de las canchas que ocupa un evento (feature #841), para el filtro por cancha de los cuadrantes |

Mismo modelo que `sesiones.entrenador_asignado_id`/`entrenador_real_id`:
`partidos.entrenador_id` es el asignado y `partidos.entrenador_real_id` quién
lo lleva tras una reasignación (`NULL` = el asignado). Triggers:

- `al_crear_partido_asignar_principal` (`BEFORE INSERT` en `partidos`): sin
  `entrenador_id`, el principal del equipo — cubre la sincronización de
  competiciones, que inserta sin entrenador.
- `al_cambiar_principal_equipo_actualizar_partidos` (`AFTER UPDATE OF
  entrenador_principal_id` en `equipos`): los partidos futuros no
  finalizados/cancelados, sin reasignar y con el principal anterior (o sin
  entrenador) pasan al nuevo; uno elegido a mano por el admin no se toca.
- `al_cambiar_partido_recalcular_conflictos` (`partidos`: alta, borrado y
  cambios de `entrenador_id`/`entrenador_real_id`/`estado`/
  `fecha_por_confirmar` — esta última desde la feature #689 — y `lugar`,
  desde la #756) y `al_mover_evento_partido_recalcular_conflictos`
  (`eventos.fecha_hora` de un partido y, desde la #756, `cancha_id`/
  `pabellon_id`): recalculan los solapes del responsable anterior y del nuevo.

Solape = dos partidos en `pendiente_programacion`/`confirmado`/
`solicitud_aplazamiento` del mismo responsable efectivo cuyas franjas de
120 minutos desde el inicio se cruzan (misma estimación que
`lib/duracionPartido.ts`). Solo partido contra partido — los entrenamientos
no intervienen. Desde la feature #689 un partido con
`fecha_por_confirmar = true` no entra en el solape (ni como uno ni como
otro): su `fecha_hora` es solo la fecha de referencia de la jornada a las
00:00, no una hora real. Desde la feature #756 tampoco hay solape entre
dos partidos del mismo lugar (el entrenador ya está allí):
`lugar_partido_normalizado()` toma el nombre del pabellón propio (el de su
cancha, o `eventos.pabellon_id`) o, sin él (visitante, local sincronizado),
`partidos.lugar`, sin tildes, mayúsculas, espacios ni signos (con dígitos)
— comparar por nombre hace que un local manual y uno sincronizado cuyo
`lugar` es ese pabellón cuenten como el mismo sitio. Dos canchas del mismo
pabellón son el mismo lugar. Si alguno de los dos no tiene lugar conocido
(`NULL`), sigue siendo solape. Cada partido en solape tiene una incidencia
`conflicto_horario` abierta con `partido_id` (solo se abren para partidos
futuros; desde la feature #617 la descripción nombra al responsable
(`personas.nombre`) y da fecha y hora de ambos partidos); al desaparecer el
solape se resuelve sola, marcada como cierre
automático (`app.origen_incidencia`, ver `registrar_resolucion_incidencia()`).
Los emails los envía la aplicación tras el COMMIT
(`lib/partidos/conflictosPartido.ts`, que identifica las incidencias de la
transacción por `now()`).

`reasignar_partido()` replica los permisos de `reasignar_sesion()` (admin,
asignado, quien lo lleva y principal/segundo del equipo), rechaza un partido
cancelado y audita en `historial_reasignaciones` solo si cambia el
responsable efectivo. `puede_reportar_incidencia()` y
`estadisticas_entrenadores()` (contador de reasignaciones) tienen en cuenta
`entrenador_real_id`.

---

## Permiso deportivo (feature #603)

| Función | Responsabilidad |
|---|---|
| puede_gestionar_deportivo | `true` si el usuario actual es admin o director técnico (`gestionarDeportivo`) |

Sustituye a `es_admin()` en la comprobación de permisos de
`actualizar_balones_automatico`, `borrar_entrenamiento_puntual`,
`borrar_horario_planificado`, `cancelar_entrenamiento`,
`cancelar_ocurrencia_horario`, `comprobar_reasignacion_sesion_planificada_hoy`,
`deshacer_cancelacion_entrenamiento`, `deshacer_cancelacion_ocurrencia`,
`estadisticas_entrenadores` (desde la feature #604,
`puede_ver_estadisticas()`), `reasignar_partido`, `reasignar_sesion` y
`sincronizar_entrenador_sesion_planificada_hoy` (migración
`1791101383764_603-director-tecnico`); el resto de cada cuerpo, y sus
mensajes de error, no cambian. Siguen con `es_admin()`:
`equipos_sesiones_afectados_por_cierre()` (cierre de pabellones, que el
director técnico solo consulta), `suprimir_persona()` y
`puede_reportar_incidencia()`. Sin `EXECUTE` para `anon`/`authenticated`.

## Permiso de estadísticas (feature #604)

| Función | Responsabilidad |
|---|---|
| puede_ver_estadisticas | `true` si el usuario actual es admin, director técnico o responsable de material (`verEstadisticas`) |

Sustituye a `puede_gestionar_deportivo()` en la comprobación de
`estadisticas_entrenadores()` (migración
`1791107072170_604-responsable-material`); el resto del cuerpo y su mensaje
de error no cambian. Sin `EXECUTE` para `anon`/`authenticated`.

## Entrenadores y responsables asignados (techdebt #893)

| Función | Responsabilidad |
|---|---|
| usuario_activo_con_rol | `true` si el usuario está activo y tiene alguno de los roles pedidos |

Una columna «entrenador» o «responsable» solo admite un usuario activo con
el rol adecuado, por cualquier vía de escritura. Lo imponen triggers
`BEFORE` (migración `1793700000000_893-validar-entrenadores-asignados`),
con error `23514`:

| Trigger | Columnas | Admite |
|---|---|---|
| `validar_entrenadores_equipo` (`equipos`) | `entrenador_principal_id`, `entrenador_secundario_id` | entrenador activo |
| `validar_entrenador_horario` (`horarios_planificados`) | `entrenador_habitual_id` | entrenador activo |
| `validar_entrenadores_sesion` (`sesiones`, solo `UPDATE`) | `entrenador_asignado_id`, `entrenador_real_id` | entrenador activo, el habitual de su horario o (en el real) el asignado |
| `validar_entrenadores_partido` (`partidos`) | `entrenador_id`, `entrenador_real_id` | entrenador activo o (en `entrenador_id`) el principal del equipo |
| `validar_responsable_operacion` (`operaciones`) | `responsable_id` | admin, director técnico o responsable de material activo |

Solo se valida al insertar o al cambiar la columna: una fila cuyo
entrenador se desactivó después sigue funcionando y se puede editar. Los
valores heredados (el habitual del horario en una sesión, el principal del
equipo en un partido) se aceptan aunque ya no estén activos, para que la
generación de sesiones y la sincronización de competiciones no fallen por
un dato antiguo. Al insertar una sesión no se valida: hereda el habitual de
su horario o es la de quien crea el entrenamiento puntual.
`reasignar_sesion()` y `reasignar_partido()` hacen la misma comprobación
con su propio mensaje («Solo se puede reasignar a un entrenador activo»);
volver al entrenador asignado se admite siempre.

---

## Horarios

| Función | Responsabilidad |
|---|---|
| cancelar_ocurrencia_horario | Cancelar entrenamiento futuro (no si ya ha terminado — bugfix #146) |
| deshacer_cancelacion_ocurrencia | Restaurar ocurrencia (no si ya ha terminado — bugfix #146) |

`horarios_planificados.fusionado_con_id` (issue #259) enlaza, en ambos
sentidos, dos horarios del mismo equipo que se solapan en otra cancha del
mismo pabellón (motivo `'equipo'` de `comprobar_conflicto_horario`, issue
#164) cuando el admin decide que son en realidad un único entrenamiento
repartido en dos pistas. No fusiona `canchas`/`pabellones` como recurso: cada
horario conserva su propio `cancha_id`, son dos pistas físicamente
independientes que solo se presentan juntas. Solo se ofrece la fusión cuando
hay exactamente un conflicto `'equipo'` — con más de uno se mantiene el aviso
de solo lectura.

**Feature #827 (analysis #826):** `horarios_planificados.compartido_con_id`
(`uuid`, `REFERENCES horarios_planificados ON DELETE SET NULL`, `CHECK` sin
autorreferencia) enlaza, en ambos sentidos, dos horarios de **equipos
distintos** en la misma cancha, día, hora de inicio y duración — un
entrenamiento compartido (p. ej. ADULTOS 1 y ADULTOS 2, que entrenan
juntos). A diferencia de `fusionado_con_id`, no se presentan como un único
entrenamiento: cada equipo conserva su sesión, entrenador, asistencia y
cancelación. `existe_solape()` excluye a la pareja compartida en las dos
ramas de cancha solo con `p_excluir_fusionados` (el trigger
`comprobar_conflicto_al_generar_sesion()`), así que al generar sus sesiones
no se marca `conflicto_aviso` ni se abre una incidencia `conflicto_horario`;
`comprobar_conflicto_horario()` y `crear_entrenamiento_puntual()` siguen
viendo la cancha ocupada. Lo escribe solo
`lib/db/comparticionHorarios.ts#actualizarComparticionHorario`, que vuelve a
comprobar la pareja (otro equipo, misma franja exacta, sin compartir ya con
un tercero) y libera la anterior si cambia. Borrar uno de los dos deja al
otro sin pareja (`ON DELETE SET NULL`).

**Issue #348:** `comprobar_conflicto_horario` gana 2 ramas más (mismo patrón
`UNION ALL` que las de `sesiones`/`horarios_planificados`) contra `partidos`:
un partido local ocupando `p_cancha_id` (motivo `'cancha'`) y el propio
`p_equipo_id` con un partido a la vez en otro sitio, incluido uno de
visitante sin `cancha_id` (motivo `'equipo'`). Se excluyen los partidos con
`estado = 'cancelado'`, igual que las sesiones con `estado = 'cancelada'` —
`aplazado`/`solicitud_aplazamiento` siguen contando como ocupando el hueco
hasta que se reprograman de verdad. Usada por `crearPartido`/
`actualizarPartido` (`app/admin/temporadas/partidosActions.ts`) igual que ya la usa
`crear_entrenamiento_puntual`: aviso no bloqueante, nunca impide guardar.

**Issue #438:** `partidos.direccion` (`text`, `NULL`) guarda la dirección
postal del pabellón rival en un partido de visitante, para el botón "Cómo
llegar" del Dashboard del Jugador (`lib/mapas/enlaceComoLlegar.ts`). Solo se
rellena cuando `es_local = false` — independiente de `lugar` (nombre en
texto libre del pabellón/ciudad, ya existente desde el #346). No reutiliza
`pabellones` (issue #258: esa tabla es solo instalaciones propias del club,
con su propia gestión de disponibilidad/cierre, que no aplica a un pabellón
rival).

**Issue #509:** `pabellones.sede_partidos` (`boolean`, `DEFAULT false`)
marca un pabellón propio como sede de partidos oficiales — en ese caso la
dirección pasa a ser obligatoria (`CHECK pabellones_sede_partidos_requiere_direccion`:
`sede_partidos = false OR direccion IS NOT NULL`, mismo patrón que
`pabellones_disponible_sin_cierre`), reforzado también en
`app/admin/pabellones/actions.ts` para dar un mensaje legible antes de
tocar la BD. Si no es sede de partidos, la dirección sigue siendo opcional
(solo para entrenamientos, igual que antes de esta issue).
`proveedor_direccion_id` (`uuid`, `REFERENCES proveedores_competicion ON
DELETE SET NULL`) y `pabellon_externo_id` (`text`) guardan, cuando la
dirección se ha importado desde un proveedor de competiciones (FMVB/RFEVB,
`getPabellonesClub`) en vez de escribirse a mano, de qué proveedor y qué
pabellón de su catálogo viene — vínculo persistente para poder volver a
importar más adelante sin repetir la búsqueda; ambos quedan `NULL` en una
dirección escrita a mano, y se limpian en el propio formulario en cuanto se
edita el texto de la dirección después de importarla (para que nunca quede
un vínculo apuntando a un texto que ya no coincide).

**Techdebt #416 (auditoría #402, Fase 4):** `existe_solape(p_cancha_id,
p_equipo_id, p_fecha_hora, p_duracion_minutos, p_horario_planificado_id,
p_excluir_sesion_id, p_excluir_fusionados)` es la función de bajo nivel
(interna — `REVOKE ALL ... FROM PUBLIC`, sin `EXECUTE` para ningún rol)
compartida por `comprobar_conflicto_horario()`, el trigger
`comprobar_conflicto_al_generar_sesion()` y `crear_entrenamiento_puntual()`:
antes cada una reimplementaba el mismo patrón `WHERE` de solape (misma
cancha / mismo equipo en otra cancha, contra sesiones ya materializadas y
contra `horarios_planificados` vigentes sin sesión generada todavía).
Devuelve siempre las 4 combinaciones (cancha/equipo × materializada/
planificada, columna `materializada`); cada llamante filtra según le haga
falta — el trigger solo usa `materializada = true` (ver más abajo, no es un
descuido: `asegurarSesionesDeHoy()` materializa de forma perezosa por
entrenador visitante, así que el segundo INSERT de un par en conflicto
siempre ve ya al primero). `comprobar_conflicto_horario()` sigue siendo la
única capa "rica" (con `equipo_nombre`/`hora_texto` para mostrar al
usuario) y la única con las 2 ramas de `partidos` (issue #348, tabla
distinta, fuera de `existe_solape()`).

**Issue #261:** mientras estén fusionados, los dos horarios se comportan
como un único entrenamiento en todos los sentidos salvo el físico:

- **Entrenador único:** comparten `entrenador_habitual_id`. Si al fusionar
  ya difería, `lib/decisionFusionHorarios.ts` (hook compartido por los 4
  formularios de horarios) encadena una segunda pregunta
  (`ModalEntrenadorFusion`) para resolver cuál de los dos — o un tercero — se
  queda; `lib/db/fusionHorarios.ts#sincronizarEntrenadorFusion` escribe ese
  valor en ambos y, en cada edición posterior mientras sigan fusionados,
  replica automáticamente cualquier cambio de entrenador sin volver a
  preguntar. `dividirFusionHorario` (acción "Dividir", única vía de vuelta a
  horarios independientes) limpia `fusionado_con_id` en los dos lados sin
  tocar el entrenador, que se queda como estaba.
- **Sin conflicto falso, solo en generación automática:** `comprobar_conflicto_al_generar_sesion()`
  (ver Triggers) pide `p_excluir_fusionados := true` a `existe_solape()` y
  excluye la incidencia `conflicto_horario` de issue #164 entre las dos
  sesiones de un par fusionado — son, por definición, el mismo
  entrenamiento, y es generación silenciosa (no tiene sentido avisar contra
  uno mismo cada día). `comprobar_conflicto_horario()` y
  `crear_entrenamiento_puntual()` (techdebt #416) NO piden esa exclusión
  — son avisos interactivos antes de una acción del entrenador, que puede no
  haberse dado cuenta de que ya tiene horario ahí, o puede querer fusionar
  canchas también para un puntual — así que el aviso se mantiene.
- **Una sola sesión de cara al entrenador:** `asegurarSesionesDeHoy()` sigue
  generando 2 filas de `sesiones` (una por cancha, con balones de inventario
  propio), pero `app/entrenador/page.tsx` y `app/entrenador/sesion/[id]/`
  las presentan como una única tarjeta/pantalla — balones combinados
  (suma de ambas, los deltas +1/-1 se aplican solo a la sesión por la que
  se entró) y cancelar/finalizar/reasignar replicados a las dos en la misma
  transacción. Igual en el cuadrante (admin y entrenador) y en la ficha de
  equipo/`/admin/horarios`: una sola tarjeta/fila con la cancha mostrada como
  "Cancha 1 + Cancha 2".
- **Las dos pistas nunca desaparecen:** se mantienen siempre 2 filas reales
  de `horarios_planificados`/`sesiones` — nunca se colapsan en una — para no
  perder la identidad de cada cancha (ver "Sugerir dividir canchas
  fusionadas..." (issue #930), que sigue pendiente y es un caso
  distinto de "Dividir").

**Issues #71/#79/#541 — sincronización de una sesión ya materializada al
cambiar `entrenador_habitual_id`:** una sesión materializada congela
`entrenador_asignado_id`/`entrenador_real_id` en el momento de su creación —
editar la plantilla después no la toca sola. Dos mecanismos independientes,
según cuándo caiga la sesión:

- **Sesión de HOY** (`comprobar_reasignacion_sesion_planificada_hoy` /
  `sincronizar_entrenador_sesion_planificada_hoy`, funciones SQL invocadas
  desde `lib/actions/horarios.ts` y `lib/sincronizarEntrenadorHorario.ts`):
  se llama explícitamente desde `FilaHorarioEquipo.tsx` tras guardar, y si la
  sesión ya había sido reasignada manualmente a un tercero, pregunta al admin
  con un modal de 3 opciones (`ModalConflictoEntrenadorHabitual`) antes de
  decidir si se sustituye o se conserva — y avisa por email al saliente si de
  verdad lo sustituye.
- **Sesiones de días futuros** (issue #541,
  `lib/db/fusionHorarios.ts#propagarEntrenadorASesionesFuturas`): directo en
  la misma transacción de `guardarHorarioEquipo`/`crearHorarioEquipo`, sin
  intervención del admin. Consecuencia de que la issue #540 permita
  materializar una ocurrencia semanas antes de su fecha (al confirmar/
  rechazar asistencia un deportista) — sin esto, esas sesiones adelantadas se
  quedarían con el entrenador antiguo indefinidamente. Solo toca
  `sesiones.estado = 'pendiente'` con `eventos.fecha_hora` en un día
  estrictamente posterior a hoy (el de hoy sigue el mecanismo anterior), y
  solo sincroniza `entrenador_asignado_id`/`entrenador_real_id` juntos cuando
  ninguno de los dos difería ya entre sí — si la sesión ya tenía una
  reasignación manual a un tercero (`reasignar_sesion`, alcanzable desde la
  ficha de sesión del entrenador sin esperar al día), la conserva sin
  preguntar. Si el horario está fusionado (issue #261), propaga igual a las
  sesiones futuras de la pareja.

---

## Cuadrante

| Función | Responsabilidad |
|---|---|
| cuadrante_entrenamientos_puntuales | Vista semanal entrenador |
| nombres_usuarios | Resolver nombres visibles |

---

## Nombre y usuario nominal (feature #144)

| Función | Responsabilidad |
|---|---|
| username_nominal_normalizar | Minúsculas, sin tildes (ñ → n) y solo letras `a-z` |
| username_nominal_base | nombre.AAABBB a partir de nombre y apellidos (sin partículas; apellido de menos de 3 letras, entero; sin apellidos, solo el nombre) |
| generar_username_nominal | `SECURITY DEFINER` (la unicidad es global y RLS solo deja ver los usuarios del propio club): la base o la base + primer número libre; con `p_usuario_id`, conserva el actual si ya corresponde a la base. Bloqueo `pg_advisory_xact_lock` por base contra altas simultáneas |
| asignar_username_nominal | Trigger `BEFORE INSERT` de `usuarios`: si `username` llega NULL, el nominal |
| recalcular_username_nominal | Trigger `AFTER UPDATE OF nombre_pila, primer_apellido, segundo_apellido` de `personas`: recalcula el usuario de su cuenta |
| actualizar_nombre_cuenta_propia | `SECURITY DEFINER` (feature #723, "Mi cuenta"): cualquier usuario corrige su propio nombre y apellidos. La RLS de `personas` solo deja actualizar a quien gestiona personas, y una política "su propia fila" abriría todas las columnas (DNI, nacimiento, `fecha_baja`…); la función escribe solo esas tres y solo de `app_persona_id()`. Exige nombre y primer apellido; saltan la auditoría y `recalcular_username_nominal`. Devuelve si la persona existe. `EXECUTE` solo para `app_voleibol` y `service_role` (revocado a `anon`/`authenticated`) |

---

## Club

| Función | Responsabilidad |
|---|---|
| club_unico_id | `DEFAULT` de `club_id` en personas/persona_roles/equipos/pabellones mientras exista un único club (issue #240) |
| textos_legales_fijar_hash | Trigger `BEFORE INSERT` de `textos_legales` (feature #577): fija `hash` = sha256 hex de `contenido` |
| textos_legales_inmutable | Trigger `BEFORE UPDATE OR DELETE` de `textos_legales` (feature #577): lanza excepción — las versiones no se modifican ni se borran |
| aceptaciones_textos_legales_inmutable | Trigger `BEFORE UPDATE` de `aceptaciones_textos_legales` (feature #578): lanza excepción — un acuse registrado no se modifica (sí se puede borrar) |

---

## Protección de datos (feature #585)

| Función | Responsabilidad |
|---|---|
| suprimir_persona(p_persona_id, p_con_copia default true) | `SECURITY DEFINER`. Admin de su club o proceso de sistema. Copia los datos a `datos_bloqueados_persona` (salvo `p_con_copia = false`, desde la purga, con el bloqueo ya vencido), quita `motivo` de sus asistencias, cierra sus altas de equipo, borra DNI, acuses en su nombre, vínculos familiares, roles y cuenta (sesiones, tokens, lecturas y acuses propios caen en cascada; el resto de FK a `usuarios`, de historial, quedan a NULL por su `ON DELETE SET NULL`) y anonimiza la fila de `personas`. Rechaza (`RAISE`, mensaje para el usuario) suprimir a un admin, a una persona ya suprimida o al único tutor de una familia con hijos de alta |
| ultima_migracion_aplicada() | `SECURITY DEFINER`, `STABLE`. Nombre de la última migración de `pgmigrations` (o `NULL` si la tabla no existe) sin uso desde que Ajustes › Identidad solo muestra el número de versión (feature #1075) — `app_voleibol` no tiene acceso a esa tabla. `EXECUTE` solo para `app_voleibol`/`service_role` |
| purgar_datos_vencidos() | `SECURITY DEFINER`, solo `app_es_sistema()`. Aplica los plazos de `compliance/09` y devuelve cuántas filas toca cada regla (`jsonb`): copias bloqueadas (5 años) y sus acuses (3), supresión sin copia de bajas de 5 años, acuses de bajas de 3 años, tokens 30 días tras usarse o caducar, sesiones caducadas, intentos bloqueados de más de un año, auditoría de más de 3, alertas resueltas hace más de 3 meses (salvo la de una invitación aún sin aceptar y, hasta el plazo de las temporadas, las de un partido: sus detectores no las repiten mientras existan) y, de lo anterior al inicio de la última temporada cerrada: `motivo` de asistencias, mensajes del entrenador, operaciones resueltas (se suman a `operaciones_resumen_temporada` y se borran con sus incidencias e historial; una incidencia con foto espera a la purga siguiente), `historial_balones`, `historial_cierres_automaticos` e `historial_sincronizaciones_competicion` (borrados), y las personas de los historiales, de lo resuelto que queda en operaciones, de los cierres de pabellón y, en las ediciones de liga de esas temporadas, de los árbitros, las correcciones, las asignaciones (borradas) y la copia del acta en `partidos.acta_liga`. Una persona que no se pueda suprimir se salta y se cuenta (`personas_no_suprimibles`). Las fotos de incidencias y de cierre (Storage) las borra `lib/compliance/purgarDatosVencidos.ts` |
| uso_almacenamiento() | `SECURITY DEFINER`, `STABLE`, solo `es_admin()`. Tamaño de la base (`pg_database_size`), sus 8 tablas más grandes (con sus filas estimadas) y los bytes y archivos de cada bucket de `storage.objects` (`jsonb`). Sin el esquema `storage` (CI) o sin permiso para leerlo, `buckets` es NULL. Lo lee Ajustes › Administración (`lib/compliance/usoAlmacenamiento.ts`) |
| registrar_exportacion_datos(p_persona_id) | `SECURITY DEFINER`. Fila `EXPORTAR` en la auditoría, desde `exportarDatosPersona()` |
| fecha_hoy_club() | Fecha de hoy en la zona del club (`zona_horaria_club()`), para las fechas de baja y los plazos |
| zona_horaria_club() | `SECURITY DEFINER`, `STABLE`. Zona horaria del club (`clubes.zona_horaria`, feature #720): la usan todas las funciones que pasan de instante a fecha u hora local, y `zonaClubDe()` desde una transacción abierta. `EXECUTE` solo para `app_voleibol`/`service_role` |
| es_zona_horaria_valida(p_zona) | `STABLE`. La zona existe en `pg_timezone_names`; la usa el `CHECK` `clubes_zona_horaria_valida` |

---

## Temporada

| Función | Responsabilidad |
|---|---|
| temporada_activa_id | `DEFAULT` de `equipos.temporada_id` mientras exista una única temporada activa por club (issue #249) |

---

## Disponibilidad

| Función | Responsabilidad |
|---|---|
| equipos_sesiones_afectados_por_cierre | Admin only. Dado un pabellón o una cancha, devuelve los equipos con horario planificado vigente y las sesiones puntuales futuras en las canchas afectadas (issue #258) |

---

# Triggers

| Trigger | Función |
|---|---|
| al_cambiar_balones | Auditoría automática |
| fijar_updated_at, fijar_actualizado_en | `fijar_updated_at()` (`BEFORE UPDATE`) pone a `now()` la columna `updated_at`/`actualizado_en` que recibe como argumento, salvo que el propio `UPDATE` la escriba (ver «Convenciones para tablas nuevas») |
| auditar_personas, auditar_usuarios, auditar_persona_roles, auditar_datos_federativos_persona, auditar_familias, auditar_familia_tutores, auditar_familiares_deportista | Auditoría de datos personales: `auditar_datos_personales()` escribe en `auditoria_datos_personales` (feature #584) |
| generación de sesiones | Materialización diaria |
| incidencias de conflicto | Apertura y cierre automático |
| al_cambiar_estado_incidencia | En `operaciones` (`BEFORE UPDATE`, solo `tipo = 'incidencia'` y cuando cambia `estado`): `registrar_resolucion_incidencia()` pone o limpia `resuelta_en`/`resuelta_por` (ver «Operaciones e incidencias») |

---

# Inventario de balones

## Tipos

- V4000
- V5000

El tipo se determina al crear la sesión y permanece congelado como snapshot histórico.

---

# Acceso a datos

## Driver PostgreSQL

`pg` es todo el acceso a datos del servidor: las funciones de `lib/<dominio>/`
que componen las páginas, `proxy.ts`, las Server Actions y las rutas API,
con el rol `app_voleibol` (sujeto a RLS) por `DATABASE_URL_APP`.

La conexión desactiva el parseo automático de `date`/`timestamp`/`timestamptz`
a `Date` de JavaScript, para que el driver devuelva el mismo formato de texto
ISO que el SDK de Supabase.

## Identidad del usuario actual

`app_current_user_id()` devuelve el `uuid` del usuario para el que las
policies RLS y las funciones `SECURITY DEFINER` evalúan permisos. Solo
resuelve un valor dentro de una transacción que lo haya fijado
explícitamente con `set_config('app.current_user_id', ...)`
(`lib/db/conTransaccion()`); en cualquier otra conexión —incluida cualquier
petición que llegue vía PostgREST— devuelve `NULL`.

## Supabase SDK (solo Storage)

El SDK de Supabase solo se usa para Storage, siempre en el servidor y con la
service role (`crearClienteSupabaseAdmin()`, `lib/supabaseAdmin.ts`), que no
pasa por las policies de `storage.objects`. Ningún componente del navegador
instancia un cliente de Supabase, y la autenticación es propia (ver
`docs/ARCHITECTURE.md` §«Autenticación»). Toda imagen que sube una persona
se recodifica antes de guardarse (`docs/ARCHITECTURE.md` §Patrones,
«Imágenes y fotos que sube una persona»).

| Bucket | Acceso | Qué guarda | Quién escribe |
|---|---|---|---|
| `incidencias` | **Privado** (#590) | Fotos de incidencias (`<usuario_id>/<uuid>.<ext>`, columna `incidencias.foto_ruta`) y, bajo `cierres/`, las de la checklist de cierre del pabellón (`lib/pabellones/fotosCierre.ts`) | `crearIncidencia()`, la checklist de cierre; las borran `eliminarOperacionesEnMasa()` y la purga diaria |
| `club` | Público | Escudo e imagen del login (se pintan sin sesión), logotipos de patrocinadores (`patrocinador-<uuid>.png`) y de ligas (`liga-<uuid>.png`) | `lib/imagenesClub.ts` |
| `escudos` | Público | Escudo de cada club de federación, un PNG de 128 px como máximo (`<proveedor>/<club_id_externo>.png`, registrado en `escudos_clubes`): no es un dato personal y lo pinta también la web pública | `lib/competiciones/escudosGuardados.ts` (`upsert`) |
| `clupik` | **Privado** (#1063, migración `1795800000000_1063-bucket-clupik`) | Páginas de Clupik guardadas desde el navegador: calendario y clasificación de cada grupo de ADS Sierra (`<temporada>/<categoría>[/<fase>[/<grupo>]]/<página>.html`), sin datos de personas. Las lee `ClienteClupik` al enlazar y al sincronizar | El admin, desde el panel de Supabase; la app solo crea las carpetas de las categorías (`lib/competiciones/proveedores/almacenClupik.ts`) |

**Bucket privado `incidencias`:** una foto puede mostrar a una persona.
Sin policy de `SELECT`, ni `anon` ni `authenticated` lo leen. Accesos:

- Ver: `obtenerUrlFotoIncidencia()` devuelve una URL firmada de 5 minutos;
  `ModalOperacion` la pide al abrirse.
- Email: `notificarIncidencia()` descarga la foto y la adjunta, incrustada
  por `cid:` (una URL firmada caducaría en el buzón).
- Borrado: `eliminarOperacionesEnMasa()` borra por la ruta guardada; la purga
  diaria (`lib/compliance/purgarDatosVencidos.ts`) borra las fotos de
  incidencias resueltas hace más de un año y las de cierre al mes.

Regresión en `tests/rpc/bucketIncidenciasPrivado.test.ts`.

**Buckets públicos sin policy de `SELECT`:** Supabase sirve
`/storage/v1/object/public/<bucket>/<ruta>` sin comprobar RLS, así que una
policy de lectura solo añadiría la posibilidad de **listar** el bucket.
Nadie hace `.list()` ni lee con un cliente `anon`/`authenticated`: no hay
ninguna.

**Creación de los buckets:** las migraciones crean el registro de
`storage.buckets` (`ON CONFLICT DO NOTHING`), en local y en cada club. En
Supabase local puede seguir existiendo un bucket `personas` vacío (fotos de
persona, retiradas): no lo usa ningún código.

**Tests:** la integración de CI no levanta Storage (solo
`supabase/postgres`); los tests que suben o borran ficheros simulan
`crearClienteSupabaseAdmin()`.

---

# Convenciones

## Snapshot histórico

Estos valores nunca se recalculan retroactivamente:

- tipo_balon
- duracion_minutos
- balones_recibidos

## SECURITY DEFINER

Se utiliza únicamente cuando una operación necesita más permisos que el usuario autenticado.

Nunca sustituye al RLS como mecanismo general de seguridad.

## Convenciones para tablas nuevas (techdebt #913)

El esquema existente no se renombra; estas reglas son para lo que se cree a
partir de ahora:

- **Marcas de tiempo**: `created_at` y, si la fila se modifica,
  `updated_at` (`timestamptz NOT NULL DEFAULT now()`), en inglés como en la
  mayoría de tablas (las pocas con `creado_en`/`actualizado_en` se quedan
  así). `updated_at` lo mantiene la base: la tabla lleva el trigger
  `fijar_updated_at` (`BEFORE UPDATE … EXECUTE FUNCTION
  fijar_updated_at('updated_at')`), y ningún `UPDATE` del código lo escribe.
  Un `UPDATE` que sí lo escribe a propósito (restaurar una copia) conserva
  ese valor. Una tabla que no necesita saber cuándo cambió no lleva la
  columna.
- **Índice en toda clave foránea**: ver «Índices de las claves foráneas».
- **`club_id`, solo si lo necesita una política**: cada club tiene su propio
  proyecto de Supabase (`docs/DECISIONES.md`), y el aislamiento lo da el
  proyecto, no esta columna. Las tablas que ya la tienen la conservan
  (`DEFAULT club_unico_id()`, la usan las políticas de RLS); una tabla nueva
  no la añade por inercia.
- **Estados y catálogos cerrados** con `text` + `CHECK`, no `ENUM` (más
  fáciles de cambiar en una migración). Un valor que nadie usa se retira del
  `CHECK`.
- **Vistas** con `WITH (security_invoker = true)`: sin esa opción, una vista
  corre con los permisos de su dueño y se salta el RLS. Las `web_publica_*`
  son la excepción a propósito (las lee el rol `web_publica`, sin sesión, y
  ya filtran lo publicable), igual que `personas_completas` y
  `usuarios_completos` (dan las columnas de contacto que `app_voleibol` no lee
  de la tabla y filtran por rol; solo `SELECT`, ver «Datos personales de
  mínimo privilegio»).
- **Regla de conservación** (techdebt #914): toda tabla nueva, y todo bucket
  de Storage, se nombra en `compliance/09-politica-conservacion.md` con su
  regla: borrar a un plazo, resumir y borrar, anonimizar a las personas,
  conservar a propósito o «no crece con el uso». Si se borra o anonimiza,
  la regla se aplica en la purga diaria (`purgar_datos_vencidos()` o, para
  Storage, `lib/compliance/purgarDatosVencidos.ts`) con su test en
  `tests/lib/purgarDatosVencidos.test.ts`. Lo comprueba
  `tests/lib/conservacionPorTabla.test.ts`.

Lo comprueban `tests/rpc/estructuraBase.test.ts` (trigger en toda tabla con
`updated_at`/`actualizado_en`, vistas con `security_invoker`) y
`tests/lib/estructuraBaseEnUnSitio.test.ts` (ningún `updated_at = now()` en
el código).

## Pabellón efectivo (techdebt #913)

El pabellón donde ocurre un evento es el de su cancha y, si no tiene cancha
(partido en «pabellón completo», o sin ubicar), el `pabellon_id` del propio
evento. La regla vive solo en la función `pabellon_efectivo(p_cancha_id,
p_pabellon_id)`, que usan las consultas de `lib/` y `app/`
(`left join pabellones pa on pa.id = pabellon_efectivo(e.cancha_id,
e.pabellon_id)`), `lugar_partido_normalizado()` y las vistas de detalle.
Es `sql STABLE`, sin `SECURITY DEFINER` ni `SET search_path`, para que
Postgres la expanda en línea en cada consulta; lee `canchas` con el RLS de
quien consulta, igual que un join. `tests/lib/estructuraBaseEnUnSitio.test.ts`
falla si alguien vuelve a escribir el `coalesce` a mano.

## Operaciones e incidencias (techdebt #996)

Una incidencia son dos filas con el mismo id:

- **`operaciones`** (`tipo = 'incidencia'`, `area_responsable =
  'Administración'`): estado, descripción, ubicación (`sesion_id`,
  `partido_id`, `pabellon_id`, `cancha_id`), `fecha_hora`, quién la reporta
  (`creador_id`) y cuándo y quién la resuelve (`resuelta_en`,
  `resuelta_por`). Es la única fuente de esos datos.
- **`incidencias`**: lo propio de la incidencia — su subtipo (`tipo`:
  red, poste, material, otra, conflicto_horario, cierre_recurso), la foto
  (`foto_ruta`, `foto_error`) y los balones que faltan (`tipo_balon`,
  `balones_faltantes`, `origen_balones`) — y `operacion_id`.

Reglas:

- **Alta:** siempre con `crear_incidencia(p_tipo, p_descripcion,
  p_reportado_por, p_sesion_id => …, p_partido_id => …, p_pabellon_id => …,
  p_cancha_id => …, p_foto_ruta => …, …)`, que inserta las dos filas. No es
  `SECURITY DEFINER`: desde el código (`lib/operaciones/altaIncidencia.ts`)
  pasa por el RLS de quien la reporta; desde una función `SECURITY DEFINER`
  (conflictos de horario, balones), con los permisos de esa función.
  `tests/lib/estructuraBaseEnUnSitio.test.ts` falla si el código hace un
  `INSERT` directo en `incidencias`.
- **Estado:** se cambia en `operaciones`. El trigger
  `al_cambiar_estado_incidencia` (`BEFORE UPDATE` de `operaciones`, solo
  `tipo = 'incidencia'`) ejecuta `registrar_resolucion_incidencia()`, que
  pone `resuelta_en`/`resuelta_por` al resolver (sin `resuelta_por` si
  `app.origen_incidencia = 'automatico'`) y los limpia al reabrir.
- **Borrado:** se borra la operación; el detalle cae en cascada
  (`incidencias_operacion_id_fkey` `ON DELETE CASCADE`), y con él, al
  borrar una sesión o un partido, sus incidencias (`operaciones.sesion_id` /
  `partido_id` `ON DELETE CASCADE`).
- **Lectura:** `incidencias i join operaciones o on o.id = i.operacion_id`.
- Las restricciones de ubicación son las de `operaciones`
  (`operacion_incidencia_max_un_origen`, `operacion_incidencia_tiene_ubicacion`).
  La de una sola incidencia de balones por sesión y origen (o por partido),
  y que lleve cancha, la garantiza `sincronizar_incidencia_balones()`.

`tests/rpc/estructuraBase.test.ts` falla si `incidencias` vuelve a tener una
columna de `operaciones` (salvo `id` y `tipo`, que en cada tabla significa
algo distinto) o un trigger que escriba en ella.

## Vistas de detalle

`sesiones_detalle` y `partidos_detalle` (con `security_invoker`) dan una
sesión o un partido con su contexto: evento (equipo, fecha, duración,
cancha), pabellón efectivo, nombre del equipo, de la cancha y del pabellón
y nombre del entrenador que la lleva (`entrenador_real_id` o, si no hay, el
asignado). Son para las lecturas nuevas que necesiten esa combinación, en
lugar de repetir los joins con `eventos`, `equipos`, `canchas` y
`pabellones`. Las consultas existentes (las que usan
`pabellon_efectivo()` en `lib/` y `app/`) no se han migrado a ellas: se
pasan a la vista cuando se modifican por otro motivo, no en bloque.

## Índices de las claves foráneas (techdebt #896)

Toda clave foránea lleva un índice que empiece por sus columnas. Un índice
parcial solo vale si su condición es `"<columna de la FK>" IS NOT NULL`
(Postgres la deduce de `columna = $1`, la búsqueda que hace al borrar el
padre), como `idx_liga_participantes_equipo_id`. Postgres no crea estos
índices por sí solo, y sin ellos cada borrado del padre recorre la tabla hija entera una vez por fila borrada:
pasa al sincronizar partidos (`delete from eventos using partidos`, que cae
en cascada a `sesiones`/`partidos` y de ahí a sus historiales, `operaciones`
e `incidencias`) y en la supresión RGPD (`DELETE FROM usuarios`, que pone a
`NULL` las FK de una veintena de tablas). Los índices se llaman
`idx_<tabla>_<columnas>`; si la columna se filtra junto con otra, el índice
la incluye detrás (`eventos (equipo_id, fecha_hora)`,
`tokens_credencial (usuario_id, tipo)`).

Quedan sin índice, a propósito:

- Las `club_id` → `clubes`: un club por base, y esa fila no se borra.
- Las de las tablas de catálogo, de unas decenas de filas que no crecen con
  la actividad: `canchas`, `pabellones`, `configuracion_alertas`,
  `temporadas`, `horarios_planificados`, `horarios_ocurrencias_canceladas`,
  `liga_pabellones`.
- Las que apuntan a una tabla que nunca se borra y no se usan como filtro:
  `aceptaciones_textos_legales.texto_legal_id` (los textos legales no se
  borran).

Además de las FK, `eventos (fecha_hora)` sirve los rangos de fechas sin
filtro de equipo (cuadrante de admin, «Hoy en el club»).

El *Performance Advisor* de Supabase sigue avisando de esas excepciones
(`unindexed_foreign_keys`, nivel INFO): son esperadas. Su aviso
`unused_index` tampoco sirve para quitar el índice de una FK, que solo se
usa al borrar el padre; para decidir sobre uno se mira tras una temporada de
uso real.

Una FK nueva lleva su índice en la misma migración, o entra en la lista de
excepciones con su motivo. Lo comprueba `tests/lib/clavesForaneasConIndice.test.ts`
sobre `docs/schema.sql`, que además falla si una excepción ya no hace falta.

## Restricciones de integridad (techdebt #897)

Toda columna numérica (contadores de balones, duraciones, dorsales,
marcadores, números de jornada…) tiene un `CHECK` con su rango, para que la
regla se cumpla también en las escrituras que no pasan por una Server Action
(funciones SQL, triggers, importaciones, SQL a mano). El código valida lo
mismo antes de escribir, con un único validador en `lib/` que comparten el
formulario, la acción y la importación, y que fija el mismo rango que el
`CHECK`. Así el `23514` casi nunca llega a la persona usuaria
(`traducirErrorBD` lo convierte en «Alguno de los datos no es válido»).

| Restricción | Regla | Validador en `lib/` |
|---|---|---|
| `sesiones_balones_no_negativos_check` | `balones_recibidos`, `balones_perdidos` ≥ 0 | `esContadorBalonesValido` |
| `partidos_balones_no_negativos_check` | `balones_entregados`, `balones_no_devueltos` ≥ 0 | `esContadorBalonesValido` |
| `partidos_sets_no_negativos_check` | `sets_*` y `set1..5_*` ≥ 0 | `validarResultadoManual` |
| `eventos_duracion_minutos_check` | `NULL` (partidos) o de 1 a 180 | `errorDuracionEntrenamiento` |
| `horarios_planificados_duracion_minutos_check` | de 1 a 180 | `errorDuracionEntrenamiento` |
| `horarios_planificados_vigencia_check` | `vigente_hasta` ≥ `vigente_desde` | `errorVigenciaHorario` |
| `equipo_deportistas_dorsal_camiseta_check` | de 0 a 99 | `errorDorsal` |
| `historial_balones_valores_no_negativos_check` | `valor_anterior`, `valor_nuevo` ≥ 0 | (copia de `sesiones`) |
| `liga_jornadas_numero_check` | `numero` ≥ 1 | (lo calcula `jornadasLigaDb`) |
| `liga_partidos_parciales_no_negativos_check` | `set1..5_local/visitante` ≥ 0 | (los calcula la liga) |
| `liga_partidos_puntos_no_negativos_check` | `puntos_local/visitante` ≥ 0 | (los calcula la liga) |
| `liga_ediciones_tiempos_muertos_set_check` | de 0 a 5 | `validarReglasLiga` |
| `liga_partidos_tiempos_muertos_set_numero_check` | de 1 a 5 | (lo comprueba `marcarTiempoMuerto` con los sets abiertos) |

En `partidos` el marcador solo exige que no haya negativos: también lo
escribe la sincronización con la federación, que puede traer un solo lado
del marcador o un acta irregular (se guarda a propósito y la detecta
`lib/competiciones/actaIrregular.ts`). Un `CHECK` de coherencia haría fallar
la sincronización entera de la competición. Por lo mismo, `clasificaciones`
y `partidos_competicion`, copia directa de la federación, no llevan `CHECK`
de rango.

Una restricción nueva sobre una tabla con datos se añade `NOT VALID` y se
valida en la misma migración (`VALIDATE CONSTRAINT`), después de comprobar
con una consulta de diagnóstico que ninguna fila la incumple: si alguna la
incumple, el `VALIDATE` falla y la migración entera se deshace.

Una columna numérica nueva lleva su `CHECK` en la misma migración, o entra
en las exenciones con su motivo (identificadores, `orden`, tablas de la
federación). Lo comprueba `tests/lib/columnasNumericasConCheck.test.ts` sobre
`docs/schema.sql`; `tests/rpc/restriccionesIntegridad.test.ts` comprueba
contra la base que cada `CHECK` rechaza lo que debe y acepta los límites.

---

# Desarrollo

Las reglas de sincronización, despliegue y pruebas no pertenecen a este documento.

Consultar:

- `docs/CI.md`
- `docs/TESTING.md`

---

# Criterio editorial

Cada apartado debe responder únicamente a:

1. ¿Qué objeto existe?
2. ¿Cuál es su responsabilidad?
3. ¿Cómo se relaciona con el resto del esquema?

No añadir aquí:

- bugs corregidos
- techdebt
- cronología de migraciones
- procedimientos de despliegue
- decisiones históricas