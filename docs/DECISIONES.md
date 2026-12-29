# Registro de decisiones

Decisiones de arquitectura y de producto **vigentes**. Cada entrada dice qué
se decidió, por qué y dónde se tomó. Una decisión de esta lista no se
reabre salvo que la usuaria lo pida; si cambia, se edita su entrada (fecha
nueva y motivo) en vez de añadir otra contradictoria.

Formato: **Decisión** — motivo. *(origen, fecha si se conoce)*

---

## Plataforma e infraestructura

- **Recursos gratuitos, con una excepción: Vercel Pro.** Supabase (plan Free), GitHub Actions, Brevo (SMTP) y GitHub Pages son gratuitos. Vercel va en plan **Pro** (unos 20 $/mes por usuario) porque su DPA solo cubre Pro y Enterprise, y Hobby se limita a uso no comercial: sin DPA no hay contrato de encargo (RGPD art. 28) y los clubes tienen datos reales. Son dos proyectos (`rotamos-cv-villalba`, `rotamos-dragons`) sobre el mismo repositorio, sin previews. *(CLAUDE.md; #571)*
- **Un proyecto de Supabase por club**, cada uno en su plan gratuito. No hay multi-tenant en una sola base: el aislamiento entre clubes lo da el proyecto. El plan gratuito permite 2 proyectos activos **por organización**, así que cada club va en su propia organización (o en una cuenta del club). La columna `club_id` de las tablas se mantiene (la usan las políticas de RLS), pero no hace falta añadirla a las tablas nuevas salvo que una política la necesite. *(feature #785; confirmado en la auditoría #885, 2026-10-20)*
- **Funciones de Vercel en `dub1` (Dublín)** para todos los clubes (`vercel.json`, común). Supabase de Collado está en `eu-west-1` (Irlanda) y el de Dragons en `eu-central-1` (Fráncfort): los datos no salen de la UE. *(techdebt #586, #571)*
- **Email por SMTP de Brevo** (UE), con `nodemailer`. *(techdebt #586)*
- **Tareas programadas por HTTP** a rutas `/api/*` protegidas con `CRON_SECRET` (uno por club), llamando a los dos clubes: las frecuentes (cierre de sesiones cada 15 min, partidos jugados cada 10 min en fin de semana) con cron-job.org, porque la falta de puntualidad de `schedule` las hace inviables en Actions; las diarias (competiciones, 79 s en Collado, y purga) pasan por un workflow de GitHub Actions con matriz de clubes, porque no caben en los 30 s de cron-job.org, pero sin `schedule` (GitHub no lo garantiza): lo lanza cron-job.org por la API de GitHub, como la web pública. Se descartaron `pg_cron` (dependencia específica de Supabase) y Vercel Cron (un cron por proyecto de Vercel, sin vista conjunta de los fallos). El disparador es desechable: cambiar de cron no toca la app. *(issues #32 y #1017)*
- **La API pública de liga enlaza el acta, no la incrusta** (feature #966, revisa lo dicho en la #877): `acta` es la URL de una página pública HTML permanente (`/liga/acta/<id del partido>`), sin personas, para webs de terceros. Los cambios del contrato de la API son siempre aditivos (campos nuevos opcionales). Escudos: la URL del PNG en Storage, que cambia con el escudo, en vez de un campo de versión. El calendario se expone como cruces (totales y programados), no como número de jornadas, porque las jornadas se crean una a una. *(feature #966, 2026-10-25)*
- **El acta pública de liga lleva el marco de la liga, no el del club organizador**: logotipo, nombre y dos colores (primario y secundario, opcionales, por liga); sin ellos, la paleta de serie, nunca la del club. El club es un mero organizador y las actas son de la liga. El acta dentro de la app y la web pública del club siguen siendo del club. *(feature #1026, 2026-10-26)*
- **Web pública de partidos estática** en GitHub Pages (`rotamos.github.io/<slug>/`), generada desde las páginas `*.publica.tsx`, sin Server Actions ni API propias: lo único que hace hacia la app es un `fetch` sin cookies al contador de visitas (`POST /api/visitas-web-publica`, pública, que solo suma un recuento agregado por página y día, sin IP ni identificadores y con 12 meses de conservación). Se descartaron las herramientas de terceros (GoatCounter, Cloudflare Web Analytics). El recuento es orientativo: no cuenta visitantes únicos ni frena el inflado a propósito. *(features #728 y #774)*
- **Nombre del producto: Rotamos.** El Club Voleibol Collado Villalba es el primer club, no el producto. *(feature #733, 2026-10-10)*
- **Copias de seguridad propias en Backblaze B2 (UE), cifradas con `age`.** El plan gratuito de Supabase no tiene copias descargables. Workflow de GitHub Actions: base diaria y Storage semanal (30 copias diarias de Storage no caben en los 10 GB gratuitos), retención de 30 días por la regla de ciclo de vida del bucket, rol de solo lectura `copia_seguridad` y clave de B2 de solo escritura. La clave privada solo la tiene la encargada. Se descartaron los artefactos de GitHub (EE. UU., 500 MB y borrados por `limpiar-actions.yml`) y Cloudflare R2 (pide tarjeta). La conexión diaria es también la actividad que evita la pausa del proyecto. *(techdebt #903, 2026-10-21)*
- **Versión de Node fijada en los workflows** (`node-version: '24.22.3'`), que se sube a mano con cada parche de seguridad (`docs/CI.md` §"Versión de Node"). Se descartó `check-latest: true` porque ya ha dado problemas en el proyecto, y `'24'` a secas porque usa el Node de la imagen del runner, que va por detrás de los parches. *(techdebt #961, 2026-10-21)*
- **Los fallos de los workflows programados abren una issue** (`avisar-fallos.yml`), no solo el email de GitHub, que depende de quién tocó el cron y de su configuración de notificaciones. *(techdebt #903, 2026-10-21)*

## Datos y base de datos

- **Postgres directo con `pg`, sin PostgREST ni el SDK de Supabase** en la app. Supabase solo aporta la base y el Storage. *(épica #33 «Independencia de Supabase», techdebt #149)*
- **La app conecta con el rol `app_voleibol`** (no propietario, sujeto a RLS) por `DATABASE_URL_APP`, sin *fallback* al propietario. Cada transacción declara si es de un usuario (`conTransaccion`) o del sistema (`conTransaccionSistema`). La Data API de Supabase se desactiva en Producción. *(feature #583)*
- **Claude Code nunca ejecuta SQL ni migraciones**, en ningún entorno: las aplica la usuaria. *(CLAUDE.md; incidente del 2026-09-08)*
- **Migraciones con `node-pg-migrate`**; `docs/schema.sql` se regenera tras cada una. *(docs/CI.md)*
- **Estados como `text` + `CHECK`**, no `ENUM`: se migran mejor. *(auditoría #885, #913)*
- **Los rangos de fecha contra `timestamptz` se construyen con `construirFechaHora`**, nunca con literales sin desfase. *(bugfix #394)*
- **Eventos materializados bajo demanda**: un horario recurrente crea su `evento` + `sesión` el día que hace falta (o antes, al responder a la asistencia), no por adelantado. *(análisis #458, issues #540 y #541)*
- **Un deportista tiene un solo equipo por temporada**, comprobado en código en todas las vías de alta. La convocatoria puntual a otro equipo no es un alta. *(features #638 y #630)*
- **Sin vistas materializadas, sin particionado**: con los volúmenes de un club no compensan. *(auditoría #885, #913, 2026-10-20)*

## Identidad, roles y permisos

- **Identidad propia**, sin Supabase Auth: sesiones y tokens en tablas propias, hasheados; login con email o usuario, y Google opcional (solo vincula cuentas existentes por email verificado). *(épica #120, issue #502)*
- **Los permisos se deciden en un único sitio**, `lib/auth/permisos.ts` (matriz rol → permiso), con su réplica en funciones SQL (`es_admin()`, `puede_gestionar_personas()`, `puede_gestionar_deportivo()`, `puede_ver_estadisticas()`). Las pantallas y acciones preguntan por un permiso, nunca por un rol. *(feature #581)*
- **Alcance de los roles de gestión** (decisiones de la usuaria al refinar):
  - Director técnico: todo lo deportivo de Administración; Pabellones en solo lectura; Operaciones solo de su área; nunca Personas. *(feature #603)*
  - Responsable de material: inventario de balones, Estadísticas en solo lectura y las operaciones de material. *(feature #604)*
  - Secretaría: solo Personas; no puede editar ni desactivar a nadie con un rol de Administración (admin, secretaría, director técnico, responsable de material). *(feature #581)*
  - Entrenador: ve la edad y el teléfono del tutor de los deportistas de sus equipos, nunca el DNI, la fecha completa, la dirección ni el email. *(feature #605)*
  - Árbitro: área propia (`/arbitro`), sin datos personales de deportistas. *(feature #831)*
- **Datos personales de mínimo privilegio en la propia base**: el contacto de las personas y el email de una cuenta solo salen por vistas filtradas por rol (`personas_completas`, `usuarios_completos`), la contraseña y la cuenta de Google viven en una tabla solo del sistema (`credenciales_usuario`) y una cuenta no actualiza su propia fila de `usuarios`. Se descartó una política de lectura más estrecha sobre `personas`: la RLS filtra filas, no columnas, y las pantallas de todos los roles necesitan el nombre de compañeros y entrenadores. Las vistas son del dueño (excepción a `security_invoker`) y solo de lectura. *(techdebt #1041)*
- **Varios roles, varias áreas** (decisiones de la usuaria): quien tiene más de un rol de entrenador, deportista y tutor entra en todas sus áreas y cambia con un selector de área (`SegmentTabs` en bloque) encima del contenido, en todas las pantallas en desktop y solo en la de inicio en móvil; deportista + tutor usa el mismo selector (sin pestaña extra). Admin y director técnico siguen yendo a `/admin` desde esas áreas, de momento. Se aterriza en entrenador > deportista > familia. *(feature #613, 2026-11-10)*
- **Un partido de liga finalizado no cambia**: ni el árbitro ni el director técnico lo reabren; solo el administrador (permiso propio `corregirPartidoFinalizadoLiga`) y tras confirmarlo, y la corrección queda en el acta. Abrir un partido nunca lo modifica. *(feature #1019, 2026-10-25)*
- **Sesión y contraseñas endurecidas** (decisiones de la usuaria): la sesión caduca a los 14 días sin usarla y a los 90 como mucho desde que se abrió; la cookie lleva el prefijo `__Host-` en Producción (al desplegarlo se cerraron una vez todas las sesiones); las contraseñas elegidas por la persona se comprueban contra Have I Been Pwned por *k-anonymity* sin bloquear si el servicio no responde; el estado de la cuenta (desactivada, contraseña temporal) se exige en el servidor de cada acción y ruta, y el acuse de privacidad sigue solo en el proxy. *(techdebt #1042, 2026-11-03)*
- **«Cerrar las demás sesiones» en Mi cuenta, sin listar las sesiones**: un solo botón con confirmación que cierra todas las sesiones de la cuenta salvo la actual y dice cuántas cerró, sin tocar los enlaces pendientes (eso es de fijar una contraseña). No se listan las sesiones abiertas: `sesiones_autenticacion` no guarda dispositivo ni IP y añadirlos sería un dato personal nuevo (compliance A6) para un uso poco frecuente; si algún día hace falta, será una issue aparte con su EIPD. *(feature #1057, 2026-11-03)*
- **Verificación en dos pasos (TOTP)** (decisiones de la usuaria): obligatoria para todos los roles que entran en Administración (admin, secretaría, dirección técnica, responsable de material) y opcional para el resto; entrar con Google no cuenta como segundo factor (también pide el código); a quien ya tiene sesión abierta se le exige con una pantalla obligatoria al navegar, como la contraseña temporal; el secreto se guarda cifrado con una clave por club en el servidor (`TOTP_CLAVE_CIFRADO`), no solo protegido por la RLS. *(techdebt #1056, 2026-11-03)*
- **Decisiones de seguridad de la auditoría #650**: incidencias generales solo para el personal del club; el entrenamiento puntual lo puede crear cualquier entrenador en cualquier equipo; límite de intentos con una tabla en Postgres. *(análisis #650, 2026-10-07)*

## Conservación de datos

Plazos detallados en `compliance/09-politica-conservacion.md`. Decisiones de la auditoría #885 (2026-10-20 y 2026-10-23), aplicadas en #914:

- **Las fotos de la checklist de cierre se borran al mes**: sirven para controlar el cierre del pabellón.
- **Operaciones**: resumen **por temporada** y borrado del detalle de las resueltas a las 2 temporadas.
- **Alertas automáticas resueltas**: se borran a los 3 meses, sin resumen, salvo las que volverían a saltar al borrarlas.
- **Historiales técnicos** (balones, cierres automáticos, sincronizaciones): se borran a las 2 temporadas.
- **Las actas de liga se conservan punto a punto.** Los tiempos muertos solo guardan el equipo que los pide y la hora, sin personas, así que el acta pública los muestra igual que la del club *(feature #1019)*.
- **Los calendarios y clasificaciones completos de las competiciones** de temporadas cerradas **se conservan** para consulta.
- **El histórico deportivo** (entrenamientos, partidos, asistencias) **se conserva** como historia del club.
- **La asistencia y las convocatorias antiguas siguen ligadas a la persona** mientras esté en el club (sus estadísticas): la purga solo borra el `motivo`, y la persona se anonimiza al suprimirla (2026-10-23).
- **El uso del almacenamiento se mide en Ajustes › Administración**, frente a los límites del plan gratuito.
- **Avisos y registro de envíos: 90 días; comunicados, mensajes y respuestas: se borran al cerrarse la temporada siguiente.** *(análisis #344, 2026-11-20)*
- **«Cerrar temporada» no borra nada**: solo bloquea la edición. El borrado lo hace la purga diaria. Su otro objetivo, generar una memoria de la temporada, está pendiente de definir (#915).

## Front y diseño

- **Aplicación deportiva editorial, no dashboard SaaS**: marfil, cabecera verde, Oswald en mayúsculas para títulos, Inter para texto, radio máximo 8 px, bordes de 1 px, sin sombras salvo modales y menús. *(épica #72, CLAUDE.md)*
- **Oswald para los títulos** mientras no se resuelva la evaluación de Anton. *(techdebt #201)*
- **El mockup manda**: no se reinterpreta ni se «embellece». *(docs/WORKFLOW.md)*
- **Los mockups viven en `docs/mockups/`, no en `public/`**: todo lo que hay en `public/` se publica al desplegar, y los mockups no deben ser accesibles desde la web. En `public/` solo va lo que la app sirve. *(techdebt #916, 2026-10-20)*
- **Sin Context Provider para los datos del club** mientras pocos componentes cliente los necesiten: cada página cliente se divide en `page.tsx` de servidor + componente cliente. *(issue #241)*
- **La zona horaria del club sí llega por Context Provider** (`ProveedorZonaClub`, sembrado en `app/layout.tsx`): la usan decenas de componentes cliente, varios dentro de modales anidados. *(feature #720)*
- **El escudo del club también llega por Context Provider** (`ProveedorEscudoClub`, sembrado en `app/layout.tsx` y `WebPublicaClub`): lo pintan `EscudoEquipo` y el detalle de partido en nuestro equipo de una competición ADS (sin escudos de organizador), en filas, modales y la web pública; los rivales ADS siguen con `Shield`. Excepción a la decisión de #241, por el mismo motivo que la zona. *(feature #1090)*
- **Al cambiar la zona, los eventos ya creados conservan su instante**: no se reanclan a la hora de pared; Ajustes avisa antes de cuántos hay. Los horarios planificados (hora de pared) siguen a la misma hora en la zona nueva. *(feature #720)*
- **Las horas de las federaciones no usan la zona del club**: FMVB publica la hora de Madrid; RFEVB, la local del pabellón del club local, que se deduce del código postal de sus pabellones (35 y 38: Canarias; el resto, la península). *(feature #720)*

## Organizadores de competición

- **La app no pide nada a Clupik: lee las páginas que el admin guarda desde su navegador** y sube al bucket privado `clupik` de Storage (`<temporada>/<categoría>[/<fase>[/<grupo>]]/`, calendario de todas las jornadas y clasificación de cada grupo, cada semana). Clupik pone su reto anti-bots (HTTP 429 «Comprobando tu navegador») a toda visita nueva que no sea un navegador, también a la primera petición del servidor, y su API es de pago: el reto **no se salta nunca** (ni navegador en el servidor ni cookies copiadas). Se descartaron, por ahora, pedir acceso a Clupik y un marcador del navegador que enviara la página (Clupik puede bloquearlo y necesitaría la sesión de la app). *(feature #1063, 2026-11-10; sustituye a «se lee de su web pública», análisis #564)*
- **ADS Sierra se enlaza como una federación**: el catálogo son sus categorías conocidas (`CATEGORIAS_CLUPIK`, cuyas carpetas crea la app) por los grupos que el admin crea en Storage, y se asocia a un equipo de la app igual que una competición federada; solo la sincronización es distinta. Sin escudos: muchos equipos de ADS no lo tienen. *(feature #1063, 2026-11-10)*
- **Las competiciones de Clupik se sincronizan a mano** («Sincronizar ahora», «Actualizar todo») después de subir las páginas, y si se quiere, cada día a las 16:00 (Europe/Madrid) con el cron de `grupo=clupik`, que solo vuelve a leer Storage; no en la diaria de las 03:15 ni tras cada partido (feature #601), que no generan alertas para ellas. *(análisis #564, 2026-11-03; feature #1063, 2026-11-10)*
- **En Clupik el equipo propio se elige a mano al enlazar la competición y se guarda su id de equipo** (`/team/<id>`): Clupik no asocia equipos a un club. El calendario solo trae nombres; la clasificación del grupo, que se lee en la misma sincronización, da la correspondencia nombre ↔ id, así que un cambio de nombre no rompe nada. Los equipos para elegir salen de la clasificación subida. Un grupo de Clupik es una competición de la app: la 2ª fase la enlaza el admin como otra competición. *(análisis #564, 2026-11-03)*
- **La clasificación de Clupik se lee de su página, no del Excel exportado**: el `.xls` es binario y pediría una dependencia nueva (la habitual tiene vulnerabilidades conocidas), y la página trae lo mismo. *(análisis #564, 2026-11-03)*
- **La categoría de Clupik va con la competición, no con la temporada**: un club juega varias a la vez, así que `external_id` es la carpeta de la competición (`<categoría>/<fase>/<grupo>`; `<categoría>/<fase>` si la fase no tiene grupos; `<categoría>` si es una sola competición, monofase y monogrupo), y `temporada_externa` la carpeta de la temporada (su nombre en minúsculas y con guiones). ADS Sierra no pide datos del club en Temporadas › Organizadores. *(feature #1062, 2026-11-03; feature #1063, 2026-11-10)*
- **ADS Sierra es un organizador de `tipo = 'ads'`**, no una federación (no tiene pabellones del club que importar), con `adaptador = 'clupik'` y un `code` que empieza por `clupik-` (`clupik-ads-sierra`). *(feature #1062, 2026-11-03)*

## Marcador en directo

- **La integración se activa por club y viene desactivada**; no por equipo ni por partido. El ajuste no viaja en «Exportar configuración»: depende de la credencial de cada instalación. *(épica #1107, 2026-12-28)*
- **Anotan cualquier familia del equipo y sus entrenadores; siguen el partido las familias, los deportistas y los entrenadores del equipo.** Los permisos los comprueba Rotamos: el marcador no tiene cuentas. Otra persona autorizada puede tomar el relevo, con confirmación. *(épica #1107, 2026-12-28)*
- **Rotamos guarda el resultado y la cronología**; el resultado del marcador es provisional y manda el de la federación. Con el partido finalizado (resultado federado o puesto a mano) no se ofrece anotarlo, aunque no hayan pasado las 4 horas. *(épica #1107, 2026-12-28)*
- **Un derbi tiene un solo marcador**, compartido por los dos equipos; una competición «sin número fijo» de sets se anota como amistoso y un partido sin competición, a 5. También anota quien lleva el partido por reasignación. *(feature #1109, 2026-12-29)*
- **El resultado del marcador no finaliza el partido**: sale entre los jugados como «Provisional» y no cuenta para clasificaciones ni avisos. En un partido sin federación se propone en «Gestionar partido» y solo se guarda si alguien lo confirma. *(feature #1110, 2026-12-29)*
- **La recogida se cierra a las 24 horas del partido**, no al verlo terminado (en el marcador se puede deshacer el final), y entonces se borra la clave de edición. Sin cron propio: va en las tareas de partidos y competiciones. *(feature #1110, 2026-12-29)*

## Comunicación y notificaciones

Decisiones del análisis #344 (Fase 9), 2026-11-20. El análisis absorbe #691 y #40; #39 (SMS) y #919 (Telegram) se descartan.

- **Tres canales: centro de avisos en la app (siempre), push en el móvil (Web Push) y email.** El centro de avisos guarda todos los avisos en la base, sin depender del dispositivo; el push necesita service worker y, en iPhone, la app instalada (iOS 16.4 o posterior).
- **El email es de respaldo**: solo a quien no tiene el push activo o lo pide; lo no urgente va en un resumen diario por persona y lo urgente (p. ej. una cancelación de hoy) sale al momento, con contador diario y aviso al admin cerca del tope de Brevo. Brevo cuenta cada destinatario como un envío, también en copia oculta; se descartó una lista externa (Google Groups) por sincronizar miembros fuera de la app y sumar un encargado del tratamiento.
- **Cada persona elige, por tipo de aviso, push y/o email** en «Mi cuenta»; los valores de entrada los fija el club.
- **Avisos automáticos**: entrenamientos (cancelación, cambio de pista u hora, puntual nuevo), partidos (cambio de fecha, hora o pabellón, aplazamiento, convocatoria y desconvocatoria), mensajes y operaciones e incidencias para quien gestiona su ámbito (absorbe #926). «Pagos pendientes» queda fuera: no hay módulo de pagos.
- **Comunicación**: comunicados del club (a todo el club, por rol o por equipo), mensajes de equipo con histórico (sustituyen al mensaje vigente único), mensajes en un entrenamiento o partido y **respuestas privadas**: un hilo solo entre quien responde y quien publicó, sin conversación visible para el equipo.
- **El admin tiene un historial de envíos** (de #40); las plantillas editables no entran.
- **Los dashboards de todos los roles** (Admin, Entrenador, Deportista/Familia, Dirección técnica y Material) evolucionan con un bloque «¿qué necesita mi atención ahora?».
- **Fuera del análisis**: el aviso de entrenamientos sin registrar (#920) y la reserva del hueco desde el aviso (#927) siguen como issues propias.
- **Los mockups los aporta la usuaria** (prompt en `docs/mockups/notificaciones/PROMPT_MOCKUPS.md`, pantallas M1-M12); ninguna feature visual empieza la UI sin su mockup.

## Calidad y CI

- **En local, solo los tests afectados** (`npm run test:cambios`) y la suite completa en los casos de `CLAUDE.md`; **la suite completa corre en la PR** y es la comprobación definitiva. *(techdebt #746)*
- **La suite no se repite al hacer push a `main`** si el árbol ya se probó en verde en la PR. *(techdebt #734)*
- **Los tests de integración van en serie** (`maxWorkers: 1`) para evitar la contención contra el Postgres local. *(bugfix #264, ver `docs/TESTING.md`)*
- **Todo test que escribe en la base deja la base como estaba.** *(feature #637, ver `docs/TESTING.md`)*
- **La PR ejecuta siempre la integración completa**; se descartó ejecutar solo la «afectada» y dejar la completa para `main`. *(techdebt #912)*
- **Los tests de integración solo necesitan Postgres**: siembran y comprueban por `pg` (`tests/setup/tablasPropietario.ts`), sin PostgREST ni GoTrue, y simulan Storage con *mocks*; no se mantiene ningún test contra el Storage real. *(techdebt #912, ver `docs/TESTING.md`)*

- **`npm audit` queda en 0 vulnerabilidades, también en dependencias de desarrollo**: cuando el aviso solo se arregla en un major que una dependencia directa no admite, se fija la versión parcheada con `overrides` en `package.json` (hoy `minimatch` y `glob`) en vez de bajar de versión la dependencia directa (`npm audit fix --force`) o aceptar el aviso. Un `override` se retira en cuanto las dependencias que lo arrastran lo incluyan. *(techdebt #980, ver `docs/CI.md` §«Dependencias vulnerables»)*

## Trabajo con Claude Code

- **Commit solo cuando la usuaria lo pide** en ese turno; aprobar la implementación no lo autoriza. *(2026-09-04)*
- **Una issue cada vez**: la usuaria abre cada rama. *(2026-10-16)*
- **Se sigue `docs/WORKFLOW.md` sin preguntar si hay que seguirlo**, pero respetando sus paradas (diagnóstico, plan, aprobación de issues). *(2026-09-25)*
