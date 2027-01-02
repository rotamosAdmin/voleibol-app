# Estado actual del proyecto

> Documento de estado operativo.
>
> Describe exclusivamente el comportamiento vigente de la aplicación.
> No incluye historia de bugs, cronología de implementación ni decisiones descartadas.
> Para el contexto histórico consultar `docs/PROJECT_HISTORY.md`.

**Última revisión de estructura:** 2026-10-20 (techdebt #916). Cada sección se actualiza en la rama que cambia su funcionalidad.

**Versión de la aplicación:** la de `package.json` (`version`).

---

## Índice

- **[Estado funcional](#estado-funcional)**
  - [Autenticación](#autenticación)
  - [Instalación de un club nuevo (feature #786, análisis #777)](#instalación-de-un-club-nuevo-feature-786-análisis-777)
  - [Publicación de la web pública por club (feature #793)](#publicación-de-la-web-pública-por-club-feature-793)
  - [Privacidad (feature #577, épica #572)](#privacidad-feature-577-épica-572)
  - [Roles y permisos (feature #581, épica #572)](#roles-y-permisos-feature-581-épica-572)
  - [Seguridad a nivel de fila (feature #583, épica #572)](#seguridad-a-nivel-de-fila-feature-583-épica-572)
  - [Auditoría de datos personales (feature #584, épica #572)](#auditoría-de-datos-personales-feature-584-épica-572)
  - [Baja, supresión, purga y exportación (feature #585, épica #572)](#baja-supresión-purga-y-exportación-feature-585-épica-572)
  - [Rol deportista](#rol-deportista)
  - [Rol tutor](#rol-tutor)
  - [Gestión de entrenamientos](#gestión-de-entrenamientos)
  - [Dashboard del Entrenador (issue #525, épica #506)](#dashboard-del-entrenador-issue-525-épica-506)
  - [Cancelación de entrenamientos](#cancelación-de-entrenamientos)
  - [Cierre automático de sesiones](#cierre-automático-de-sesiones)
  - [Reasignación de entrenadores](#reasignación-de-entrenadores)
  - [Gestión de balones](#gestión-de-balones)
  - [Incidencias](#incidencias)
  - [Cuadrante semanal](#cuadrante-semanal)
- **[Administración](#administración)**
  - [Navegación](#navegación)
  - [Resumen](#resumen)
  - [Página 404](#página-404)
  - [Equipos](#equipos)
  - [Temporadas](#temporadas)
  - [Partidos (administración)](#partidos-administración)
  - [Competiciones (administración)](#competiciones-administración)
  - [Clasificación (Entrenador/Deportista/Familia)](#clasificación-entrenadordeportistafamilia)
  - [Partidos (entrenador)](#partidos-entrenador)
  - [Web pública de partidos (feature #728)](#web-pública-de-partidos-feature-728)
  - [Personas](#personas)
  - [Operaciones](#operaciones)
  - [Pabellones y canchas](#pabellones-y-canchas)
  - [Estadísticas](#estadísticas)
  - [Torneos y Ligas (feature #828)](#torneos-y-ligas-feature-828)
  - [Ajustes](#ajustes)
  - [Mi cuenta (feature #723)](#mi-cuenta-feature-723)
- **[Arquitectura técnica](#arquitectura-técnica)**
  - [Stack](#stack)
  - [Persistencia](#persistencia)
- **[Integración continua](#integración-continua)**
- **[Funcionalidades pendientes](#funcionalidades-pendientes)**
- **[Criterio editorial](#criterio-editorial)**

Cada sección describe primero cómo funciona hoy y después los detalles. Al tocar una sección, mantener ese orden y quitar la historia que no explique el presente (`docs/WORKFLOW.md` §«Estilo de la documentación»).

---

# Objetivo

Rotamos es una aplicación web multi-club para gestionar entrenamientos, partidos, material deportivo, entrenadores, incidencias y estadísticas. Hoy la usa un único club piloto, el Club de Voleibol Collado Villalba.

El club es la identidad principal de cada pantalla (nombre, escudo y colores de Ajustes › Identidad y Apariencia). Rotamos aparece solo como marca discreta del producto (feature #733):
- en la pestaña del navegador, "{club} · Rotamos";
- en el pie de las 4 pantallas previas al login, junto a "Política de privacidad", con el número de versión (`vX.Y.Z`, el de `package.json`) debajo (feature #1075);
- al final de todos los emails, "Enviado con Rotamos". El remitente es solo "{club}", sin "Gestión";
- en los textos legales: plantillas de `compliance/` y política de privacidad (desde la v3).

Los nombres técnicos (paquete, Supabase, formato de configuración portable y repositorio) no cambian hasta confirmar dominio y marca.

---

# Estado funcional

## Autenticación

**Estado:** Implementado

### Incluye

- Inicio y cierre de sesión, con un único campo que acepta indistintamente
  email o nombre de usuario, y checkbox "Recordarme" (issue #502)
- Login con Google (OAuth 2.0 propio, sin Supabase Auth): vinculación
  automática con una cuenta ya existente cuando coincide el email; no crea
  cuentas nuevas (issue #502)
- Nombre de usuario nominal (feature #144): toda cuenta lleva un usuario
  que calcula la base de datos a partir del nombre y los apellidos
  (nombre.AAABBB — María Pérez Gómez → `maria.pergom`, José Luis García
  Rodríguez → `joseluis.garrod`; con número si ya existe: `maria.pergom1`),
  siempre en minúsculas; ya no se escribe ni se edita a mano, y se
  recalcula al corregir el nombre o los apellidos. Las cuentas existentes
  se regeneraron con la migración
- Alta sin email: al invitar a una persona desde Admin el email es
  opcional (antes de la feature #144 se elegía método de acceso: email,
  usuario o ambos); sin email se crea con una contraseña
  temporal aleatoria (feature #647; antes, la fija `PASSWORD`) que quien da
  el alta ve una sola vez, con botón de copiar, y cambio obligatorio en el
  primer login (`/cambiar-contrasena-inicial`, issue #502), que no admite
  repetir la temporal. Las cuentas creadas antes de la #647 con `PASSWORD`
  y aún sin cambiar se dejaron tal cual (decisión de la feature: la app no
  estaba todavía en uso real; el hash scrypt no permite distinguirlas en
  SQL de una temporal) — si preocupa alguna, se regenera con la llave de
  Personas (feature #646)
- Recuperación de contraseña (feature #646): `/recuperar-contrasena`
  acepta email o nombre de usuario, como el login. El enlace va al email
  de login; si no hay, al de contacto (`personas.email`); si tampoco, a
  todos los tutores activos de sus familias con email (un correo por
  tutor). Sin ningún email, se crea una solicitud en Operaciones
  (Administración, "Solicitud de restablecimiento de contraseña…", sin
  duplicar mientras haya una abierta). Mensaje siempre genérico; una
  cuenta desactivada o de baja no recibe nada ni genera solicitud
- Contraseña temporal (feature #646): desde la solicitud en Operaciones o
  desde la llave de Admin › Personas (cuentas sin email de destino), quien
  tiene `gestionarPersonas` genera una contraseña aleatoria que se muestra
  una sola vez; obliga a cambiarla en el primer acceso (no admite repetir
  la misma), resuelve las solicitudes abiertas de la persona y quita los
  bloqueos de login
- Restablecimiento mediante enlace
- Bloqueo de perfiles inactivos
- Auditoría de intentos de acceso bloqueados
- Límite de intentos (techdebt #654, `lib/auth/limiteIntentos.ts`): 5
  fallos de login en 15 minutos bloquean la cuenta (email y usuario
  comparten contador; también las que no existen, para no delatarlas), con
  bloqueo progresivo en 24 horas (15 min, 1 hora, 24 horas); 20 fallos en
  15 minutos bloquean la IP. Recuperación: 3 solicitudes por email y 10 por
  IP en una hora. Mismo mensaje que unas credenciales incorrectas (o el
  éxito genérico de la recuperación), y la verificación de contraseña tarda
  lo mismo exista o no la cuenta. Restablecer la contraseña o aceptar una
  invitación quita el bloqueo; el tercer bloqueo en 24 horas de una cuenta
  existente genera la alerta "Intentos de acceso repetidos" en Operaciones
- Política de contraseñas (techdebt #890): entre 8 y 128 caracteres,
  comprobada en el servidor al restablecerla, al aceptar una invitación y al
  cambiar la inicial. Fijar una contraseña nueva por cualquier vía
  (restablecimiento, cambio de la inicial, contraseña temporal del club)
  cierra la sesión en los demás dispositivos y anula los enlaces pendientes
  de la cuenta (techdebt #1042); las pantallas de restablecer y de cambio
  inicial avisan de lo primero. Una contraseña elegida que aparece en
  filtraciones conocidas (Have I Been Pwned) se rechaza; si el servicio no
  responde, se acepta
- Endurecimiento de la sesión (techdebt #1042): la sesión caduca a los 14
  días sin usarla y a los 90 como mucho; cookie `__Host-sesion` en
  Producción; una cuenta desactivada o con la contraseña temporal pendiente
  no ejecuta ninguna acción ni ruta API; pedir otro enlace de recuperación
  anula el anterior; las contraseñas se guardan con scrypt N = 2^17 y las
  antiguas se rehashean en el siguiente login
- «Cerrar las demás sesiones» (feature #1057): desde Mi cuenta, con
  confirmación, cierra la sesión de la cuenta en el resto de dispositivos
  sin cambiar la contraseña y avisa de cuántas ha cerrado; la actual sigue
  abierta y los enlaces pendientes no se tocan. No lista las sesiones
- Verificación en dos pasos (techdebt #1056): código TOTP de una app de
  autenticación (Google Authenticator, Microsoft Authenticator…),
  obligatoria para admin, secretaría, dirección técnica y responsable de
  material, y opcional para el resto desde Mi cuenta. Con ella activa, tras
  la contraseña, Google o el enlace de recuperación o de invitación,
  `/verificar-codigo` pide el código de 6 cifras o uno de los 10 códigos de
  recuperación de un solo uso (10 minutos para escribirlo; «Volver al inicio
  de sesión» lo anula). Los códigos incorrectos cuentan para el mismo
  bloqueo que las contraseñas. Un rol de gestión sin activarla, también con
  la sesión ya abierta, no sale de `/configurar-verificacion` (QR o clave,
  primer código y códigos de recuperación) hasta activarla. Quien gestiona
  personas puede quitársela a quien ha perdido el móvil desde Personas
  (lista y fichas, junto a «Restablecer contraseña», icono de escudo
  tachado) y desde Ajustes › Administrador, con confirmación y auditado
- Patrocinadores en el login (feature #813): bajo el formulario, los
  logotipos de los patrocinadores activos de Ajustes › Patrocinadores, en
  su orden, cada uno enlazado a su web en una pestaña nueva (salvo «Al
  pulsar el logotipo: Nada»). Hasta 4 a la vez en escritorio y 2 en móvil
  (menos si el ancho no da); si no caben todos, carrusel por grupos cada
  5 segundos que se pausa con el ratón encima o el foco dentro, se detiene
  al elegir un grupo con los puntos o al tocarlo, se puede pasar de grupo
  deslizando el dedo, y no se mueve solo con «reducir animaciones». Sin patrocinadores activos, o si fallan al
  cargarse, no aparece nada y el login funciona igual (se cargan aparte,
  sin retrasar el formulario)

### Archivos principales

- `app/login`
- `components/patrocinadores/` (feature #813)
- `app/cambiar-contrasena-inicial`
- `app/api/auth/google`
- `app/recuperar-contrasena`
- `app/restablecer-contrasena`
- `lib/actions/auth.ts`
- `lib/auth/altaUsuario.ts`, `lib/auth/google.ts`
- `proxy.ts`

---

## Instalación de un club nuevo (feature #786, análisis #777)

**Estado:** Implementado (consola, sin pantalla)

### Incluye

- `npm run club:instalar -- <club>`, sobre una base recién montada con
  `npm run esquema:club`: pide confirmación del proyecto Supabase de
  destino, se niega si hay migraciones pendientes o el club ya está en uso
  (administrador o política publicada), pide y valida los datos del club y
  del responsable del tratamiento y los del primer administrador, muestra
  el resumen y la política, y tras una segunda confirmación, en una sola
  transacción, actualiza el club, publica la política de privacidad v1 y
  crea el administrador con contraseña temporal (se muestra una vez; se
  cambia en el primer acceso). Lo ejecuta el usuario, nunca Claude Code.
- El resto (identidad completa, escudo, imagen de login, paleta, temporada
  y organizadores) se configura después desde la app.

### Archivos principales

- `scripts/club/instalar.ts`
- `scripts/club/instalarClub.ts`
- `lib/auth/altaUsuario.ts` (`crearUsuario`, opción `contrasenaTemporal`)
- `lib/compliance/plantillaPoliticaPrivacidad.ts`

---

## Publicación de la web pública por club (feature #793)

**Estado:** Implementado (consola, sin pantalla)

### Incluye

- Cada `.env.local.<club>` declara su web pública con `WEB_PUBLICA_SLUG` y
  `WEB_PUBLICA_DATABASE_URL` (rol `web_publica.<ref>`), las dos o ninguna.
- `npm run web-publica:clubes` valida todos los clubes (slug válido y sin
  repetir; URL del mismo proyecto, no local y con el usuario
  `web_publica`) y muestra, leído en solo lectura con `web_publica`, qué se
  publicaría de cada uno. Si alguno falla, no sube nada.
- Con `-- --subir`, tras confirmar, reescribe entero el secreto
  `WEB_PUBLICA_CLUBES` con `gh secret set` (sin mostrar contraseñas) y
  ofrece lanzar «Publicar web pública» con «estructura». Lo ejecuta el
  usuario, nunca Claude Code.

### Archivos principales

- `scripts/club/publicarWebPublica.ts`
- `scripts/club/webPublica.ts`

---

## Copias de seguridad (techdebt #903)

**Estado:** Implementado (workflow y consola, sin pantalla), funcionando
para `collado` y `dragons`. Restauración ensayada el 2026-10-21 (copia de
`dragons` en la base local); el siguiente ensayo, en un año.

### Incluye

- Workflow «Copia de seguridad», diario: `pg_dump` de los datos de `public`
  de cada club con el rol de solo lectura `copia_seguridad`, y los domingos
  todos los buckets de Storage; cifrado con `age` en el runner y subido a
  Backblaze B2 (UE), con 30 días de retención. Detalle en `docs/CI.md`
  §"Copias de seguridad".
- `npm run copias:clubes [-- --subir]`: valida las variables `COPIA_*` de
  cada `.env.local.<club>`, comprueba con el rol `copia_seguridad` que puede
  leer todas las tablas y, con `--subir`, reescribe el secreto
  `COPIAS_CLUBES` y ofrece lanzar la copia. Lo ejecuta el usuario, nunca
  Claude Code.
- Restauración en un proyecto nuevo: `docs/INSTALACION_CLUB.md`
  §"Restaurar una copia de seguridad".
- Workflow «Avisar de fallos programados»: abre una issue (o comenta en la
  abierta) cuando falla una ejecución programada de cualquier workflow con
  cron (`docs/CI.md` §"Avisos de fallos").

### Archivos principales

- `.github/workflows/copia-seguridad.yml`, `scripts/copia-seguridad/copiar.sh`
- `.github/workflows/avisar-fallos.yml`
- `scripts/club/copiasClubes.ts`, `scripts/club/copiaSeguridad.ts`,
  `scripts/club/github.ts` (común con `web-publica:clubes`)
- `migrations/1793400000000_903-rol-copia-seguridad.sql`
- `migrations/1793500000000_903-politica-privacidad-v4.sql` (política de
  privacidad v4, con las copias de seguridad)

---

## Privacidad (feature #577, épica #572)

**Estado:** Implementado

### Incluye

- Textos legales versionados en `textos_legales`: cada versión es
  inmutable (la BD rechaza UPDATE/DELETE), con su `hash` sha256 y
  `vigente_desde`, y con los datos del club ya rellenos. Versión 1 de la
  política de privacidad publicada por migración para el club piloto, con
  la plantilla de `compliance/03` tal cual (decisión de la usuaria, ver
  issue #923). Versión 2 (feature #675): añade al §3 la confirmación
  de un cambio de email de la cuenta; vuelve a pedir el acuse a todos y
  mantiene la excepción de los DPA pendientes. Versión 3 (feature #733):
  el §1 nombra la aplicación, Rotamos; igual que la 2, vuelve a pedir el
  acuse a todos y mantiene esa excepción. Versión 4 (techdebt #903): las
  copias de seguridad (Backblaze y GitHub en el §5, su plazo de 30 días en
  el §6, la medida en el §9) y la primera capa ya no dice que todos los
  proveedores estén en la UE; vuelve a pedir el acuse y mantiene la
  excepción, ampliada a la copia mientras no esté configurada. Su número
  es el siguiente al último del club: cambiar el email de protección de
  datos (#879) también publica una versión. Desde la techdebt #784 las
  migraciones ya no siembran la política: en un club nuevo, la versión 1
  la publica `npm run club:instalar` (feature #786) con los datos de ese
  club.
- Página pública `/privacidad` (con o sin sesión): versión vigente,
  "Última actualización · Versión N". Enlazada desde las 4 pantallas
  previas al login (`AuthLayout`), el sidebar y "Más" de Admin y
  Entrenador (`FileText`, "Privacidad") y un pie discreto en Deportista y
  Familia. Desde la feature #863, todos esos accesos (y el de la pantalla
  de acuse) abren la política en una modal con `X`, no en la página
  completa; `/privacidad` queda para el email y el acceso directo.
- El email de invitación incluye la primera capa ("Información básica") y
  el enlace a la política.
- Cookies: solo técnicas (sesión y estado OAuth), sin banner; se informa
  en la propia política (§8).

- Acuse obligatorio (feature #578): pantalla `/acuse-privacidad` con la
  primera capa de la versión vigente, enlace a la política completa y la
  casilla "He leído la información sobre protección de datos". `proxy.ts`
  bloquea el resto de la app hasta registrarlo (después del cambio de
  contraseña inicial, si lo hay). Vuelve a pedirse al publicarse una
  versión nueva del texto y cuando a un tutor le vinculan un hijo menor de
  14. Se guarda en `aceptaciones_textos_legales`: usuario, versión, fecha,
  IP y user agent, y una fila más por cada hijo menor de 14 de la familia
  del tutor (los hijos sin fecha de nacimiento cuentan como menores hasta
  la #579). Es un acuse de información, no un consentimiento.

### Archivos principales

- `app/privacidad`
- `app/acuse-privacidad`
- `lib/textosLegales.ts`
- `lib/acuseTextosLegales.ts`
- `lib/auth/invitacion.ts`
- `components/ui/EnlacePrivacidad.tsx`
- `proxy.ts`

---

## Roles y permisos (feature #581, épica #572)

**Estado:** Implementado

### Incluye

- Matriz de permisos por rol en `lib/auth/permisos.ts` (mínimo acceso):
  layouts, páginas, Server Actions y Route Handlers preguntan por un
  permiso (`puede()`, `comprobarPermiso()`, `exigirPermiso()`), no por un
  rol. Ver la tabla en `docs/DATABASE.md` §Roles.
- Rol `secretaria`: entra en Administración, pero solo ve Personas (y
  Privacidad); el resto de `/admin` la devuelve a `/admin/personas`, que es
  también donde aterriza. Gestión completa de Personas (altas, edición,
  invitaciones, familias), salvo dar de alta, editar o desactivar a un
  admin u otra secretaria. Los equipos de las fichas no enlazan a
  Temporadas para ella. En móvil, su BottomNav solo tiene Personas y
  Privacidad va en el pie.
- Rol `director_tecnico` (feature #603): entra en Administración y aterriza
  en el Resumen. Gestiona lo deportivo igual que el admin (Temporadas con
  equipos, plantillas, horarios, partidos y competiciones; Cuadrante;
  Reasignaciones; Estadísticas). Ve Pabellones y canchas en solo lectura.
  En Operaciones solo ve las que le afectan (área "Dirección Técnica",
  asignadas a un director técnico o abiertas por uno): las resuelve,
  reabre y reasigna, y crea tareas; no elimina ni configura alertas. El
  conteo de operaciones del Resumen sigue el mismo filtro. Nunca entra en
  Personas (ni en el menú ni en Accesos rápidos). El selector de
  responsable de Operaciones ofrece admins y directores técnicos. Como el
  admin, si además es entrenador/deportista/tutor, esas áreas lo devuelven
  a `/admin` (el selector de área de la feature #613 cubre solo entrenador,
  deportista y familia).
- Rol `responsable_material` (feature #604): entra en Administración y
  aterriza en Operaciones. Menú: Pabellones y canchas, Operaciones,
  Estadísticas y Privacidad (en móvil, BottomNav con Operaciones,
  Pabellones y Estadísticas, sin "Más"; Privacidad en el pie). En
  Pabellones solo edita el inventario de balones de cada cancha ("Editar
  balones", nombre bloqueado); el resto, en solo lectura. Estadísticas en
  solo lectura. En Operaciones solo ve las de su ámbito (área "Material",
  incidencias de subtipo material, asignadas a un responsable de material
  o abiertas por uno): las resuelve, reabre y reasigna, y crea tareas; no
  elimina ni configura alertas. Nunca entra en Personas, Temporadas,
  Cuadrante, Reasignaciones ni Resumen. El selector de responsable de
  Operaciones lo ofrece también.
- Alta de staff (`+ Nuevo entrenador`): un admin elige rol Entrenador /
  Administrador / Secretaría / Director técnico / Material; una secretaria
  solo da de alta entrenadores (y no puede editar ni desactivar a un
  director técnico ni a un responsable de material).
- DNI enmascarado para todos los roles (`•••••678A`, `lib/dni.ts`): las
  fichas lo reciben ya enmascarado del servidor y el listado no lo lee; el
  completo solo se pide al abrir "Editar datos personales"
  (`obtenerDniPersona`). Desde la feature #582 se guarda aparte, en
  `datos_federativos_persona` (datos federativos, 1:1 con `personas`).
  Cada vez que alguien lo ve completo queda registrado en la auditoría
  (feature #584).
- `tesorero` sigue sin permisos ni pantallas: llegará con el módulo de
  cuotas. El
  entrenador no ve ningún dato personal de los deportistas.
- Bugfix #653: `/entrenador` expulsa a `/` a cualquiera sin
  `accederEntrenador` (tutor, secretaria, responsable de material…), igual
  que los layouts de Deportista y Familia. Quien no tiene ningún área
  (tesorero, sin roles) aterriza en `/sin-acceso`: estado vacío "Sin
  acceso" con "Cerrar sesión" (antes iba a `/entrenador`).

### Archivos principales

- `lib/auth/permisos.ts`
- `lib/dni.ts`
- `app/admin/layout.tsx`
- `app/entrenador/layout.tsx`
- `app/sin-acceso`
- `app/admin/personas/*`
- `migrations/1791056740783_581-rol-secretaria.sql`

---

## Seguridad a nivel de fila (feature #583, épica #572)

**Estado:** Implementado en las tablas de datos personales

### Incluye

- La app conecta con el rol `app_voleibol` (`DATABASE_URL_APP`), no como
  dueña de las tablas: las políticas de RLS se aplican de verdad.
- Cada transacción va en nombre de un usuario (`conTransaccion(fn,
  usuarioId)`) o, sin usuario, por el camino de sistema explícito
  (`conTransaccionSistema`: login, tokens, crons, avisos, páginas públicas).
- Políticas por club y por rol en `personas`, `usuarios`, `persona_roles`,
  `datos_federativos_persona`, `familias`, `familia_tutores`,
  `familiares_deportista` y `aceptaciones_textos_legales`: nadie ve datos
  personales de otro club; solo admin/secretaría los modifican; el DNI solo
  lo ven la propia persona y admin/secretaría. Detalle en
  `docs/DATABASE.md`, "Row Level Security".
- Sesiones, tokens e intentos de acceso (`sesiones_autenticacion`,
  `tokens_credencial`, `intentos_acceso`,
  `historial_intentos_acceso_bloqueado`): solo el camino de sistema.
- Plantillas, posiciones, asistencias, convocatorias y mensajes del
  entrenador: por equipo, rol y persona (la asistencia, solo la propia
  deportista, su familia, el entrenador del equipo y admin/secretaría).
- Incidencias, operaciones e historiales: por función (las incidencias,
  solo el personal del club; las operaciones, quien entra en Operaciones o
  las ha abierto; cada historial, quien gestiona lo suyo).
- Lo deportivo y las ligas: lo ve todo el club; lo escribe la gestión
  deportiva, el personal (sesiones y partidos), el equipo (al materializar
  un entrenamiento) o el árbitro asignado (resultados de liga).
- Catálogo y configuración: lo ve todo el club; lo escribe quien lo
  gestiona (el admin, el responsable de material los balones, la gestión
  deportiva equipos, temporadas y competiciones). Ninguna tabla queda con
  una política que lo permita todo (techdebt #892). Data API de Supabase
  desactivada en Producción.

### Archivos principales

- `lib/db/pool.ts`, `lib/db/conTransaccion.ts`
- `migrations/1791063011561_583-rls-real.sql`,
  `migrations/1791064015111_583-renombrar-politicas-largas.sql`
- `tests/rpc/rlsReal.test.ts`

---

## Auditoría de datos personales (feature #584, épica #572)

**Estado:** Implementado (sin interfaz)

### Incluye

- Cada alta, cambio o baja en `personas`, `usuarios`, `persona_roles`,
  `datos_federativos_persona`, `familias`, `familia_tutores` y
  `familiares_deportista` deja una fila en `auditoria_datos_personales`
  (triggers): quién, qué tabla y registro, persona afectada, operación,
  cuándo, valores anterior y nuevo, y club.
- El DNI se guarda enmascarado y el hash de la contraseña nunca; los
  logins (`ultimo_login_en`) no dejan rastro.
- Cada vez que alguien ve el DNI completo (modal "Editar datos personales"
  de Admin › Personas) queda una fila `VER_DNI`.
- La app no puede escribir ni borrar la auditoría; solo el admin de su club
  puede leerla (todavía sin pantalla). Conservación: 3 años
  (`compliance/09`); la borra la purga (feature #585).
- Desde la feature #585, también cada exportación (`EXPORTAR`) y cada
  supresión (`SUPRIMIR`); los valores que se suprimen no se copian a la
  auditoría (`[suprimido]`).

### Archivos principales

- `migrations/1791066579918_584-auditoria-datos-personales.sql`
- `app/admin/personas/actions.ts` (`obtenerDniPersona`)
- `tests/rpc/auditoriaDatosPersonales.test.ts`

---

## Baja, supresión, purga y exportación (feature #585, épica #572)

**Estado:** Implementado

### Incluye

- **Baja lógica** desde la ficha de la persona (Admin › Personas, bloque
  "Protección de datos", admin y secretaría): `personas.fecha_baja`, cuenta
  desactivada y altas de equipo cerradas; sus datos quedan como histórico.
  Sirve también para un menor sin cuenta. "Reactivar" la deshace (los
  equipos no se recuperan). Una persona de baja sale como "De baja" en la
  lista, con su propio valor en el filtro Estado, y su cuenta no se
  reactiva con el interruptor de la lista.
- **Supresión** (solo admin, confirmada escribiendo el nombre): la persona
  queda como "Persona suprimida · <8 primeros caracteres del id>"
  (`personas.nombre` es único), sin contacto, DNI, cuenta, roles ni
  vínculos familiares; su histórico de equipos y asistencias se conserva
  (sin motivos), y los cierres de pabellón y cambios de balones que hizo,
  sin autor («persona suprimida» en «Ver cierres»). Los datos originales se guardan en una copia bloqueada
  (`datos_bloqueados_persona`) inaccesible para la app, que se borra a los
  5 años de la baja. No se puede suprimir a un admin ni al único tutor de
  una familia con hijos de alta. En la ficha de familia, un bloque por tutor.
- **Exportación** (admin y secretaría): descarga un JSON con los datos de la
  persona (contacto, DNI, cuentas, roles, vínculos, equipos, asistencias y
  acuses) para los derechos de acceso y portabilidad.
- **Purga** de los plazos de `compliance/09` (`purgar_datos_vencidos()` +
  fotos de incidencias y de la checklist de cierre en Storage): cada tabla
  que crece tiene su regla. Las operaciones resueltas de hace 2 temporadas
  se resumen por temporada (`operaciones_resumen_temporada`) y se borran; las
  alertas resueltas, a los 3 meses; los historiales técnicos, a las 2
  temporadas; y se anonimizan incidencias, cierres de pabellón y árbitros de
  liga. Por `POST /api/purgar-datos-vencidos`
  con `CRON_SECRET`, una vez al día (03:45) desde un workflow de GitHub
  Actions, lanzado por cron-job.org, que llama a los dos clubes.
- **Alerta "Invitación no aceptada"** en Operaciones (área Administración):
  una por persona con cuenta de hace 30 días o más que nunca ha entrado;
  no borra nada. Activable y desactivable como el resto.
- Los endpoints de cron (`/api/cerrar-sesiones-vencidas`,
  `/api/actualizar-competiciones`, `/api/purgar-datos-vencidos` y, desde la
  feature #601, `/api/actualizar-partidos-jugados`) son rutas
  públicas en `proxy.ts`: sin eso, el cron sin sesión recibía una
  redirección a `/login`.

### Archivos principales

- `migrations/1791068267771_585-baja-supresion-purga.sql`,
  `migrations/1791069653290_585-nombre-persona-suprimida-unico.sql`
- `app/admin/personas/BloqueProteccionDatos.tsx`
- `app/admin/personas/actions.ts` (`darDeBajaPersona`, `reactivarPersona`,
  `suprimirPersona`, `exportarDatosPersona`)
- `lib/compliance/exportarDatosPersona.ts`, `lib/compliance/purgarDatosVencidos.ts`
- `app/api/purgar-datos-vencidos/route.ts`, `.github/workflows/purgar-datos-vencidos.yml`
- `lib/operaciones/detectarAlertasInvitacionNoAceptada.ts`
- `tests/lib/bajaSupresionPersonas.test.ts`, `tests/lib/purgarDatosVencidos.test.ts`,
  `tests/lib/detectarAlertasInvitacionNoAceptada.test.ts`,
  `tests/components/BloqueProteccionDatos.test.tsx`

---

## Rol deportista

**Estado:** Implementado

### Incluye

- Alta de deportista desde Admin eligiendo método de acceso — email
  (invitación por email, mismo mecanismo de token de un solo uso que
  entrenador/admin), usuario/contraseña (sin email, contraseña inicial
  forzada a cambiar) o ambos (issue #502)
- Regla de los 14 años (feature #579, art. 7 LOPDGDD): la fecha de
  nacimiento (año "2012", que se guarda como 31/12, o fecha completa
  "01/07/2012") y la cuenta son opcionales; un menor de 14 se da de alta
  **sin cuenta** (no puede tenerla). Desde la feature #622 la fecha no es
  obligatoria (no siempre se conoce: un deportista puede jugar en una
  categoría superior a la suya); sin ella, la casilla "Ha cumplido 14
  años" es lo que permite crearle cuenta, y sin casilla cuenta como menor.
  Al cumplir 14,
  "Crear cuenta" en su ficha de Admin. La asistencia cuelga de la persona,
  no de la cuenta, así que un deportista sin cuenta sale en las listas de
  asistencia del entrenador; la responde su tutor desde `/familia`
  (feature #580)
- Login propio (solo deportistas con cuenta, es decir, de 14 años o más,
  salvo las cuentas creadas antes de la #579)
- Pantalla mínima tras iniciar sesión: ficha propia (nombre, fecha de
  nacimiento) y el/los equipo(s) con alta activa
- Calendario (`/deportista/calendario`, issue #328, Fase 3 del análisis #239):
  vista semanal de los entrenamientos de tus equipos (`WeekGrid`/
  `TrainingCard`, mismo criterio que Cuadrante), sin acciones — solo lectura.
  Sigue leyendo `horarios_planificados` (el patrón recurrente, siempre
  disponible) y superpone el estado real desde `eventos`/`sesiones` cuando ya
  existe sesión materializada, porque `eventos` solo tiene fila para HOY y
  solo si el entrenador ya visitó su Inicio (`lib/generarSesiones.ts`) — los
  días futuros no tendrían datos si se leyera `eventos` a secas. Desde la
  feature #694 incluye también los partidos de sus equipos y los de otros
  equipos a los que está convocada puntualmente (feature #630), con la
  misma tarjeta que el Cuadrante ("Equipo vs Rival", lugar de
  `textoLugarPartido`, entrenador, duración estimada, tachado si está
  cancelado); los de fecha por confirmar (feature #689) no aparecen
- Varias áreas (feature #613): una persona con más de un rol de entrenador,
  deportista y tutor entra en todas sus áreas (`/entrenador`, `/deportista`,
  `/familia`), que ya no se expulsan entre sí: cada layout solo echa a quien
  no tiene su permiso (`redireccionArea`, `lib/auth/areas.ts`), y quien
  gestiona lo deportivo (admin, director técnico) sigue yendo a `/admin`.
  Cambia de área con el selector «Entrenador / Mi actividad / Familia»
  (`SelectorArea`, `SegmentTabs` en bloque) encima del contenido: en
  desktop/tablet en todas las pantallas del área, en móvil solo en su
  pantalla de inicio. `TopTabs`, `BottomNav` y el menú lateral son siempre
  los del área activa. Aterriza por la prioridad de `rutaInicial()`
  (entrenador > deportista > familia), sin preferencia guardada

### En marcha — épica #430 (rediseño del dashboard del deportista)

Rediseño completo de `/deportista` sobre un mockup propio (`VistaDeportista_Desktop.png`/
`VistaDeportista_Mobile.png` en `docs/mockups/Player`). La issue #432
construyó la capa de datos (`lib/deportista/`): próximo entrenamiento/partido,
calendario de partidos, mensaje vigente del entrenador (primer consumo real
de `mensajes_equipo`, issue #431) y alta/actualización de la respuesta de
asistencia (primer consumo real de `asistencias_evento`, issue #431).

La issue #435 construyó el primer componente de interfaz que consume esa
capa: `ProximoEntrenamientoCard`/`DetalleProximoEntrenamientoModal`
(`components/deportista/`, visibles en `/design-system`), con el botón
"Cómo llegar" ya funcional (`lib/mapas/enlaceComoLlegar.ts`, dirección
guardada del pabellón) y la confirmación de asistencia contra
`POST /api/deportistas/asistencia`. Desde la issue #540 (sub-issue del
análisis #458), los botones de asistencia ya no dependen de que el
entrenamiento tenga `eventoId`: si todavía no lo tiene (un horario
recurrente futuro no tiene fila en `eventos` hasta que el entrenador visita
su Inicio ese mismo día), se materializa bajo demanda
(`lib/generarSesiones.ts#materializarOcurrencia`) en la misma transacción en
la que se guarda la respuesta. Solo quedan deshabilitados si tampoco hay
`horarioPlanificadoId` (entrenamiento puntual ya cancelado, o fuera de la
ventana de 6 semanas). La issue #541 (cierra el análisis #458) cubrió la
consecuencia directa: cambiar después el entrenador habitual de esa
plantilla ya propaga a cualquier sesión de un día futuro que un deportista
hubiera provocado que se materializara por adelantado (ver docs/DATABASE.md
"Issues #71/#79/#541").

La issue #436 añadió `ProximoPartidoCard`/`DetalleProximoPartidoModal`
(mismo directorio, mismo criterio de visibilidad en `/design-system`), sobre
`obtenerProximoPartidoDeportista` (issue #432, ampliada con `eventoId`,
`tipoLiga`/`categoria` del equipo y el grupo de la competición sincronizada
enlazada al partido).

La issue #460 cerró los escudos reales de ambos equipos en
`DetalleProximoPartidoModal`: solo cuando el partido viene de una
competición sincronizada (`partidos.origen = 'sincronizado'`) y FMVB dio el
id de club de ambos equipos (`partidos.club_id_externo`/`rival_club_id_externo`,
ya capturados por `FMVBAdapter` pero descartados hasta ahora). Las imágenes
se sirven vía `GET /api/escudos/[proveedor]/[clubIdExterno]` (issue #505,
antes `[clubIdExterno]` solo FMVB; proxy de `FMVBAdapter.obtenerEscudoFMVB`/
`RFEVBAdapter.obtenerEscudoRFEVB` según el proveedor, docs/ARCHITECTURE.md)
para no hotlinkear la federación directamente desde el navegador. Desde la
techdebt #738 los escudos se guardan en la app (bucket `escudos`): se
descargan de la federación una sola vez por club (al sincronizar la
competición o la primera vez que se piden) y no se refrescan; un club sin
escudo se reintenta pasados 7 días. Partidos
manuales/amistosos, y
cualquier fallo al cargar la imagen (`onError`), siguen mostrando el icono
`Shield` neutro de siempre — nunca un escudo simulado.

La issue #437 cerró la confirmación de asistencia: `DetalleProximoPartidoModal`
ya tiene el mismo toggle "Sí asistiré"/"No puedo ir" + motivo opcional que
`DetalleProximoEntrenamientoModal` (issue #435) — decisión explícita del
usuario, apartándose a propósito del mockup `detalleProximoPartido.png`, que
solo mostraba "Avisar ausencia" sin confirmación en positivo. Ambos
fetchers (`obtenerProximoEntrenamientoDeportista`/`obtenerProximoPartidoDeportista`)
devuelven ahora `respuestaActual` (la respuesta ya guardada del propio
deportista para ese evento, si la hay): las tarjetas muestran un
`StatusBadge` cuando existe, y el modal correspondiente precarga el
toggle/motivo con ella para poder modificarla antes del evento — sin esto,
"modificar la respuesta" solo existía a nivel de `upsert` en
`registrarRespuestaAsistenciaDeportista` (issue #432), sin ningún punto de
entrada real en la interfaz. "El entrenador recibe la incidencia en
Operaciones" queda fuera de esta issue (notificaciones: análisis #691); `respondido_en` ya guarda la fecha/hora de cada respuesta
para cuando esa comunicación se implemente. Bugfix #686: "Guardar" con
éxito cierra el modal y refresca la página (`router.refresh()`), así que la
tarjeta muestra al momento el `StatusBadge` de la respuesta nueva y el
modal, al reabrirlo, la precarga; cerrar el modal (clic fuera o Escape) con
una respuesta o motivo distintos de los guardados — incluida la que precarga
el botón rápido de la tarjeta — pide confirmación en un `ModalConfirmacion`
(«Salir sin guardar», `useConfirmacion`) antes de descartarlos
(`components/deportista/respuestaSinGuardar.ts`).

La issue #438 (Integración con Google Maps) cerró lo que #435/#436 habían
dejado pendiente: el recuadro de `DetalleProximoEntrenamientoModal` ahora
embebe un mapa real (`enlaceEmbedMapa()` en `lib/mapas/enlaceComoLlegar.ts`,
iframe `output=embed` sin API key — sin coste ni gestión de proyecto de
Google Cloud); no se
añadió a `DetalleProximoPartidoModal` porque su mockup nunca lo llevó. Y un
partido de visitante puede ahora tener su propia dirección postal
(`partidos.direccion`, docs/DATABASE.md) para que "Cómo llegar"/"Google
Maps" funcione también fuera de casa cuando se conoce — antes esos botones
solo existían para eventos en instalaciones propias del club.

La issue #439 añadió `MiSemanaCard` (mismo directorio, mismo criterio de
visibilidad en `/design-system`): resumen de 7 días (lunes-domingo,
navegable con `<`/`>`) con entrenamientos/partidos de cualquiera de los
equipos del deportista, sobre `obtenerMiSemanaDeportista` — no sustituye a
`/deportista/calendario` (vista semanal completa, con partidos desde la
feature #694), es un
resumen compacto. No reutiliza `lib/calendario/obtenerSemanaEntrenamientos.ts`
para los puntuales: esa función depende de la RPC
`cuadrante_entrenamientos_puntuales()`, que no expone `evento_id` (solo el
id de la sesión) y no permite abrir el modal de detalle de asistencia al
pulsar un día — en su lugar reutiliza los mismos helpers que
`obtenerProximoEntrenamientoDeportista` (`obtenerHorariosYEstadoReal` +
`entradasRecurrentesDelDia` para recurrentes, `sesiones`/`eventos` directo
para puntuales). Decisiones explícitas del usuario no cubiertas por el
mockup `docs/mockups/components/miSemana.png`: el día "hoy" lleva un borde
`border-club` (el mockup, confirmado contra `VistaJugador_Desktop.png`, no
lo muestra — se añade a propósito, aparte); un día con entrenamiento y
partido a la vez divide la franja de estado en dos mitades apiladas, cada
una independientemente pulsable; un evento cancelado no se oculta (el día
se sigue mostrando teñido, atenuado, con la etiqueta "Cancelado"). El texto
"Partido" usa `bg-competicion/20 text-ink` en vez de `text-competicion`
(mismo criterio que `StatusBadge` tono `advertencia`): el amarillo
institucional (#F2C230) tiene muy poco contraste como color de texto.
`WeekSelector` ganó una prop `variante` (`completa`/`compacta`, issue #439)
para su cabecera — sin cambios en los usos existentes de Cuadrante.

La issue #440 añadió `MensajeEntrenadorCard` (mismo directorio, mismo
criterio de visibilidad en `/design-system`), sobre
`obtenerMensajeEntrenadorDeportista` (issue #432, ampliada con `leido` —
nueva tabla `mensajes_equipo_lecturas`, marca de lectura por deportista y
mensaje, escrita por `lib/deportista/marcarMensajeEntrenadorLeido.ts` a
través de `POST /api/deportistas/mensaje-leido` al montarse la tarjeta). A
diferencia de `ProximoEntrenamientoCard`/`ProximoPartidoCard`, no abre
ningún modal de detalle: el contenido del mensaje ya cabe entero en la
tarjeta, así que un segundo nivel no aportaba nada. Sin mockup propio.

Esta misma issue cerró también el lado de escritura, que la #431/#432
habían dejado sin ninguna interfaz: `lib/entrenador/gestionarMensajeEquipo.ts`
(listar los equipos del entrenador, cargar el mensaje vigente del equipo
elegido y guardar) y la pantalla `/entrenador/mensaje`
(`FormularioMensajeEquipo`, nueva entrada "Mensaje al equipo" en el tab bar
de Entrenador y en `/entrenador/mas`). Decisión explícita del usuario: la
nota original de la issue hablaba de generar el mensaje "desde la ventana
de detalle del equipo", pero esa pantalla no existe todavía para
Entrenador (solo la de Admin, `comprobarEsAdmin`-only) — se aplaza a
cuando llegue el rediseño de la vista Entrenador, y esta issue se resuelve
con una entrada de navegación simple en su lugar. Sin histórico de
mensajes (tampoco pedido): guardar actualiza en el sitio el mensaje
vigente del equipo si ya hay uno, en vez de insertar uno nuevo.

La issue #441 añadió `MiEquipoCard`/`DetalleMiEquipoModal` (mismo directorio,
mismo criterio de visibilidad en `/design-system`), sobre
`obtenerMiEquipoDeportista` — escudo (del club, no hay escudo por equipo),
categoría/género/grupo/tipo de liga, jugadores con alta activa (ordenados
por dorsal — reordenables por nombre o fecha de alta desde la feature #640 —,
posición combinada, distintivo de capitanía, destacando al propio deportista logueado) y
cuerpo técnico (entrenador principal/secundario). Mismo patrón tarjeta+modal
que "Próximo partido"; añade pestañas propias en estado local (Jugadores/
Cuerpo técnico/Información) que no abren el modal al cambiarlas. Sin mockup
para el contenido de "Cuerpo técnico"/"Información" (solo "Jugadores"
aparece activa en los dos mockups) — decisiones explícitas del usuario, ver
`docs/pantallas/deportista-familia.md`. `SegmentTabs`
(`components/ui/SegmentTabs.tsx`) ganó una prop `variante`
(`pildora`/`subrayado`, issue #441) para esta pestañas en estado local —
sin cambios en el uso existente de `/admin/personas`.

La issue #442 añadió `ClasificacionCard`/`DetalleClasificacionModal` (mismo
directorio, mismo criterio de visibilidad en `/design-system`), sobre
`obtenerClasificaciones` (issue #363, ya existente — sin lib nueva). A
diferencia del resto de tarjetas del dashboard, solo "Ver completa" abre el
modal (lo pide la propia issue), no toda la tarjeta. La tarjeta muestra la
primera clasificación de la lista (top N por posición según el alto
disponible de la tarjeta — issue #516, ver más abajo —, más el equipo propio
al final si queda fuera de ese top N); sin clasificaciones disponibles
(ningún equipo con competición sincronizada) muestra el `EmptyState`
"Clasificación no disponible" que pide la issue. Con más de una
clasificación disponible (varios equipos, o un equipo en varias
competiciones — nota "Preparado para múltiples competiciones" de la propia
issue) el modal ofrece un `<select>` para elegir cuál ver; con una sola,
texto plano. El mockup del modal tiene una pestaña "Resultados" además de
"Clasificación"; quedó fuera de la #442 (decisión explícita del usuario,
los criterios de aceptación no la pedían) — sub-issue aparte, #467.

La issue #467 añadió esa pestaña "Resultados": `SegmentTabs`
(`variante="subrayado"`) para alternar entre ambas, y
`ListaResultadosCompacta` (`components/deportista/ListaResultados.tsx`,
construida a mano sin mockup propio de contenido) lista los partidos ya
jugados (rival, fecha, marcador en sets) de `lib/competiciones/obtenerResultados.ts`
(nueva, mismo patrón que `obtenerClasificaciones.ts`). Requirió adelantar
una porción mínima de "resultado, marcador" del análisis #291 (decisión
explícita de la usuaria; el dorsal de juego sigue pendiente en #932): `partidos.sets_favor`/`sets_contra`
(`integer`, `NULL`), sincronizados desde `FMVBAdapter.getResults()` (la API
de FMVB sí distingue el marcador en sets, aunque no lo hacía el DTO
original de la #391) — `CompetitionService` los persiste por partido en
cada sincronización. Solo partidos `origen = 'sincronizado'` y
`estado = 'finalizado'`; un partido manual no tiene marcador que mostrar.

La issue #477 (bugfix sobre la #442) añadió el escudo real por equipo y
corrigió el resaltado del equipo propio en `ClasificacionCard`/
`DetalleClasificacionModal`, ambos ausentes hasta entonces pese al mockup:
`clasificaciones` gana `club_id_externo` (mismo patrón que
`partidos.club_id_externo`, issue #460) y `FMVBAdapter.getStandings()` lo
resuelve por fila junto a `esEquipoPropio` (comparando ids de club, como ya
hace `esLocal` en `getFixtures`) — más fiable que la comparación anterior
por `equipo_nombre`, que `CompetitionService` sigue usando como único
criterio para `ManualAdapter`/`CSVAdapter` (sin id de club). El escudo se
sirve por el mismo proxy `/api/escudos/[proveedor]/[clubIdExterno]` de
"Próximo partido", con idéntico fallback al icono `Shield` neutro. De paso, `Modal`
(`components/ui/Modal.tsx`) ganó una prop opcional `ancho` (`"sm"` por
defecto, `"md"` nuevo) para que `DetalleClasificacionModal` deje de ser tan
estrecho — sin tocar ningún otro de sus usos existentes.

La issue #444 añadió `CalendarioPartidosCard`/`DetalleCalendarioPartidosModal`/
`DetallePartidoJugadoModal` (mismo directorio, mismo criterio de visibilidad
en `/design-system`), sobre `obtenerCalendarioPartidosDeportista` (issue
#432, ampliada con los mismos campos que `obtenerProximoPartidoDeportista` +
`setsFavor`/`setsContra`). Un único componente de tarjeta cubre los dos
mockups "Tus próximos partidos"/"Calendario de partidos" (`título`/`icono`
por props): próximos partidos no cancelados, o resultados ya jugados si no
hay ninguno próximo (regla de la propia issue). "Ver todos" abre el
calendario completo de temporada, con navegación por mes y pestañas
"Todos" + una por cada `tipoLiga` del equipo — el badge de tipo (y esas
pestañas) reutiliza `tipoLiga` real del equipo, no una distinción
"Liga"/"Amistoso" que no existe en `partidos` (mismo criterio ya fijado
para `ProximoPartidoCard`/`BloqueProximosPartidos`, decisión explícita del
usuario). Cada fila abre el detalle del partido: `DetalleProximoPartidoModal`
tal cual si es futuro, o el nuevo `DetallePartidoJugadoModal` de solo
lectura (con resultado en sets) si ya se jugó.

La issue #488 amplió `CalendarioPartidosCard`/`DetalleCalendarioPartidosModal`
con una prop `soloResultados`: en vez de caer a resultados solo cuando no
hay próximos, muestra siempre los partidos ya jugados (más reciente
primero), sin próximos ni cancelados. En el dashboard (`app/deportista/page.tsx`)
sustituye a la segunda instancia "Calendario de partidos" (ahora "Últimos
resultados", icono `History`). El marcador en sets de los partidos
federados ya se sincronizaba correctamente desde `FMVBAdapter.getResults`
(issue #467); la #488 no tocó esa lógica.

La misma issue #488, a petición del usuario tras la primera pasada, añadió
el desglose de puntos por set ("20-25 / 25-17 / …", `lib/formatearDetalleSets.ts`)
en "Últimos resultados" y `DetallePartidoJugadoModal` —
`partidos.set1_favor`/`set1_contra` … `set5_favor`/`set5_contra` (migración
`1790611348080_488-detalle-sets-partido.sql`, 5 columnas fijas por set, no
jsonb ni tabla nueva), rellenas por `FMVBAdapter.getResults` desde
`puntos_local_juego_1..5`/`puntos_visitante_juego_1..5` — y "Jornada N"
(`partidos.jornada`) en cualquier partido próximo o disputado con jornada
conocida. Ninguna pieza tiene mockup propio. `docs/DATABASE.md` documenta
las columnas nuevas; migración ya aplicada en local y Producción, con
`docs/schema.sql` regenerado.

La issue #538 corrigió el badge de tipo (y las pestañas de
`DetalleCalendarioPartidosModal`) para un equipo que compite en más de una
competición: antes todos sus partidos mostraban el mismo `tipoLiga` genérico
("Federado"), sin forma de distinguir a qué competición pertenecía cada
resultado. `etiquetaTipoPartido`/`claveTipoPartido`
(`lib/clasificacionEquipos.ts`) usan el `tipoCompeticion` real de la
competición sincronizada enlazada (`competiciones.tipo_competicion`, ya
existente desde el análisis #356) cuando lo hay, con el mismo `tipoLiga`
genérico como respaldo (partidos manuales/amistosos, o proveedor sin el
concepto); el color del badge sigue viniendo de `tipoLiga`. Mismo criterio
en `CalendarioPartidosCard`, `DetalleCalendarioPartidosModal`,
`DetallePartidoJugadoModal` y `DetalleProximoPartidoModal` — los cuatro
comparten `PartidoCalendarioDeportista`/`ProximoPartidoDeportista`, que
ahora incluyen `tipoCompeticion`.

Ajuste posterior, corrección visual pedida por el usuario tras la primera
pasada: en un partido disputado (fila de `CalendarioPartidosCard`/
`DetalleCalendarioPartidosModal`), "Jornada N" ya no va al final de la
línea de marcador — queda antepuesta al nombre de los equipos
("Jornada 1 · Equipo vs Rival", `text-text-secondary`), y el desglose por
set queda solo en su propia línea. En un partido próximo sigue con icono
`Hash` junto a hora/instalación (`CalendarioPartidosCard`,
`ProximoPartidoCard`), y en "Información del partido" de
`DetalleProximoPartidoModal`/`DetallePartidoJugadoModal` sigue como fila
propia — ninguna de las dos estaba mal, no se tocaron.

Mismo ajuste: `DetallePartidoJugadoModal` no mostraba los escudos reales de
los equipos (siempre el icono `Shield` genérico) — bug de la propia issue
#444, que copió la composición de `DetalleProximoPartidoModal` antes de que
la #460 le añadiera esa lógica y nunca la heredó. Corregido con el mismo
criterio que ese modal (`origen === 'sincronizado'` + `clubIdExterno`/
`rivalClubIdExterno`, `onError` con fallback a `Shield`).

La issue #445 añadió `AccesosRapidosCard` (mismo directorio, mismo criterio
de visibilidad en `/design-system`): navegación estática a Calendario/
Clasificación/Pabellones y canchas (iconos reutilizados tal cual de sus
usos existentes, `ChevronRight` por tarjeta). El mockup
`accesosRapìdosPlayer.png` (y `VistaJugador_Desktop.png`) solo muestra esas
3 tarjetas, aunque las notas de la issue mencionaban también "Mi perfil" —
decisión explícita: se sigue el mockup (ya tiene su propia entrada en el
sidebar del mismo mockup, añadirla aquí sería redundante). Cabecera con
`LayoutGrid` en vez del `Zap` del mockup, mismo criterio ya fijado en el
bloque equivalente de Admin (issue #384): `Zap` está reservado en
CLAUDE.md para "Entrenamiento puntual". Retirado por la issue #510 (ver
más abajo) — sus accesos ya eran alcanzables desde otras tarjetas de la
misma pantalla.

La issue #433 integró todos los componentes anteriores en `/deportista`
(`app/deportista/page.tsx` sustituido por completo), cerrando la pantalla
provisional que había hasta ahora. Decisiones explícitas del usuario, fuera
de los criterios de aceptación textuales de la issue: la navegación no
cambia (`TopTabs`/`AppHeader` intactos) aunque `VistaJugador_Desktop.png`
muestra un sidebar propio — no hay pantallas reales detrás de la mayoría de
sus enlaces todavía, y el sidebar es exclusivo de Admin y Entrenador (CLAUDE.md, issue #565). "Tus
próximos partidos" (2 filas) y "Últimos resultados" (todas, issue #488) son
dos instancias de `CalendarioPartidosCard` sobre los mismos datos — nueva
prop opcional `limite` (recorta la lista ya decidida entre
próximos/históricos, nunca antes: si se recortara la entrada, un equipo sin
partidos próximos perdería el fallback a históricos). `MiSemanaCard`
navega por `?semana=` (mismo patrón que `/deportista/calendario` con
`?inicio=`) a través de un adaptador cliente nuevo, `MiSemanaNavegable`
(traduce los `href` a `router.push` porque `MiSemanaCard` espera funciones,
no strings — el propio componente no se toca). Nueva
`lib/temporadaActiva.ts` (`select nombre from temporadas where activa =
true`, sin exigir rol admin a diferencia de `obtenerEquiposActivos`) resuelve
el "Temporada 2025/2026" de la cabecera. La versión responsive
(orden/breakpoints de móvil) la hizo la #446.

La issue #510 retiró `AccesosRapidosCard` de la columna izquierda (sin
sustituto: sus accesos ya eran alcanzables desde otras tarjetas de la misma
pantalla) y, a cambio, dio a las dos `CalendarioPartidosCard` de la columna
derecha una nueva prop opcional `filasMinimas` (2 en "Tus próximos
partidos", 3 en "Últimos resultados") que reserva altura mínima para ese
número de filas — con menos partidos, la tarjeta deja espacio en blanco al
final en vez de encoger. Sin mockup propio.

Ajuste posterior de la misma issue #510, pedido tras ver el resultado: sin
"Accesos rápidos" la columna izquierda quedaba visiblemente más corta que
la derecha. Nuevo `components/deportista/DeportistaGridPrincipal.tsx`
sincroniza con `ResizeObserver` (mismo mecanismo que `ResumenGridPrincipal`
del Resumen de Admin) la altura de la fila `MiEquipoCard`/`ClasificacionCard`
con el resto de la columna derecha una vez descontada "Mi semana" — cada
tarjeta de esa fila, al ser el grid item directo, se estira sola
(`align-items: stretch`) dejando espacio en blanco al final si hace falta,
sin necesidad de scroll interno.

La issue #516 corrigió el espacio en blanco que dejaba esa sincronización
de altura bajo `ClasificacionCard`: su tabla recortaba siempre a los 5
primeros por posición, sin usar el alto extra que la tarjeta ya tenía
disponible desde la #510. Mismo patrón `ResizeObserver` que ya resolvió
esto para la fila de avatares de `MiEquipoCard` (issue #504): en vez del
límite fijo, se calcula cuántas filas caben de verdad en el espacio
disponible bajo la cabecera de la tarjeta.

### Archivos principales

- `app/api/deportistas/route.ts`
- `app/api/deportistas/asistencia/route.ts` (issue #435)
- `app/admin/personas` (pestaña Deportistas)
- `app/deportista`
- `lib/deportista/obtenerFichaDeportista.ts`
- `lib/calendario/obtenerSemanaEntrenamientos.ts` (compartido con `/familia/calendario`)
- `lib/deportista/` (issue #432, épica #430 — capa de datos del dashboard)
- `components/deportista/` (issue #435 — componentes de interfaz de la épica, no genéricos)
- `lib/mapas/enlaceComoLlegar.ts` (`enlaceComoLlegar` issue #435, `enlaceEmbedMapa` issue #438)
- `lib/deportista/obtenerMiSemanaDeportista.ts` / `components/deportista/MiSemanaCard.tsx` (issue #439)
- `components/ui/WeekSelector.tsx` (variante `compacta`, issue #439)
- `lib/deportista/marcarMensajeEntrenadorLeido.ts` / `app/api/deportistas/mensaje-leido/route.ts` / `components/deportista/MensajeEntrenadorCard.tsx` (issue #440)
- `lib/entrenador/gestionarMensajeEquipo.ts` / `app/entrenador/mensaje/` (issue #440)
- `lib/deportista/obtenerMiEquipoDeportista.ts` / `components/deportista/MiEquipoCard.tsx` / `components/deportista/DetalleMiEquipoModal.tsx` (issue #441)
- `components/ui/SegmentTabs.tsx` (variante `subrayado`, issue #441)
- `components/deportista/ClasificacionCard.tsx` / `components/deportista/DetalleClasificacionModal.tsx` (issue #442, sobre `lib/competiciones/obtenerClasificaciones.ts` existente; issue #516 sustituye el recorte fijo a 5 filas por uno calculado con `ResizeObserver`)
- `components/deportista/ListaResultados.tsx` / `lib/competiciones/obtenerResultados.ts` (issue #467, pestaña "Resultados" del modal anterior; `partidos.sets_favor`/`sets_contra` sincronizados vía `FMVBAdapter`/`CompetitionService`)
- `lib/deportista/obtenerCalendarioPartidosDeportista.ts` (issue #432, ampliada en la #444) / `components/deportista/CalendarioPartidosCard.tsx` / `components/deportista/DetalleCalendarioPartidosModal.tsx` / `components/deportista/DetallePartidoJugadoModal.tsx` (issue #444)
- `app/deportista/page.tsx` (issue #433 — layout completo, sustituye la pantalla provisional; issue #510 retira `AccesosRapidosCard`)
- `components/deportista/DeportistaGridPrincipal.tsx` (issue #510 — sincroniza con `ResizeObserver` la altura de las dos columnas)
- `components/deportista/MiSemanaNavegable.tsx` (issue #433 — adapta `MiSemanaCard` a navegación `?semana=`)
- `lib/temporadaActiva.ts` (issue #433 — nombre de la temporada activa, sin exigir rol admin)

---

## Rol tutor

**Estado:** Implementado

### Incluye

- Alta de tutor desde Admin eligiendo método de acceso — email (invitación
  por email, mismo mecanismo de token de un solo uso que
  entrenador/admin/deportista), usuario/contraseña o ambos (issue #502). El
  alta crea también
  la unidad familiar (`familias`) del tutor, lo vincula como su contacto
  principal (`familia_tutores`) y vincula uno o varios deportistas ya
  existentes a esa familia (`familiares_deportista`, issue #302). Una persona
  puede ser tutora de varias familias, pero cada una con hijos distintos: si
  ya es tutora de un hijo en otra familia, tanto el alta de familia como
  «Añadir tutor» responden «<tutor> ya es tutor de <hijo> en otra familia»
  y no crean nada (padres separados: cada tutor solo en su familia)
- Login propio
- Pantalla mínima tras iniciar sesión: hijos vinculados a su familia y
  el/los equipo(s) con alta activa de cada uno; nunca se ve un deportista no
  vinculado a la familia del tutor
- El rol se llamaba `familia` hasta la issue #302 — renombrado a `tutor`
  para no confundirlo con la unidad familiar, que ahora es su propia tabla
- Calendario (`/familia/calendario`, issue #328, Fase 3 del análisis #239):
  igual que el calendario de deportista, pero de los equipos de todos los hijos
  vinculados (deduplicados si comparten equipo) — mismo criterio de lectura
  desde `horarios_planificados` con superposición de `eventos`/`sesiones`, y
  con los partidos de esos equipos y los de las convocatorias puntuales de
  los hijos (feature #694)
- Varias áreas (tutor que además es entrenador o deportista): selector de
  área, ver «Varias áreas» en "Rol deportista"
- Inicio de Familia con varios hijos (feature #1072): arriba, lo común de
  la familia — "Hoy" (entrenamientos y partidos del día de todos los hijos,
  y de la persona tutora si también es deportista, con el nombre de cada
  uno; "No hay actividades hoy" si no hay ninguno) | "Próximo
  entrenamiento" | "Próximo partido" (los más cercanos de todos los hijos,
  con el nombre del hijo). Debajo, una pestaña por hijo (`?deportista=`;
  sin pestañas con un solo hijo, y sin pestaña para la persona tutora, que
  tiene «Mi actividad») con sus equipos, "Su semana", "Clasificación",
  "Próximos partidos" y "Últimos resultados", como la vista Deportista. Solo
  se leen la semana, los partidos y la clasificación del hijo de la pestaña
- Confirmación de asistencia por los hijos (feature #580, épica #572): en
  `/familia`, desde "Hoy", las tarjetas de próximos y las de cada hijo — las
  mismas tarjetas y modales de Deportista, con su "¿Asistirás?", que
  responden por ese hijo (de cualquier edad, tenga o no cuenta propia). El deportista de 14
  o más con cuenta sigue pudiendo responder él mismo; vale la última
  respuesta. `POST /api/deportistas/asistencia` acepta `deportistaId`
  (`personas.id`) y comprueba en código que es el propio llamante o un hijo
  de su familia, y que tiene alta activa en el equipo del evento.
  `asistencias_evento.respondido_por` guarda la cuenta que respondió (tutor
  o deportista). La semana (`?semana=`) se conserva al cambiar de pestaña

### Archivos principales

- `app/api/familias/route.ts`
- `app/admin/personas` (pestaña Familias)
- `app/familia`
- `lib/familia/obtenerHijosFamilia.ts`
- `lib/familia/cargarInicioFamilia.ts` y `lib/familia/obtenerHoyFamilia.ts` (inicio de Familia, #1072)
- `components/familia/HoyFamiliaCard.tsx`
- `lib/calendario/obtenerSemanaEntrenamientos.ts` (compartido con `/deportista/calendario`)
- `lib/deportista/registrarRespuestaAsistenciaDeportista.ts` y
  `app/api/deportistas/asistencia/route.ts` (respuesta por un hijo, #580)

---

## Gestión de entrenamientos

**Estado:** Implementado

### Incluye

- Sesiones planificadas
- Entrenamientos puntuales
- Generación automática diaria
- Detección de conflictos horarios (misma cancha, siempre solo aviso; o mismo equipo entrenando a la vez en otra cancha del mismo pabellón — issue #164 — donde, si es exactamente un conflicto, se pregunta si es un único entrenamiento fusionado en dos pistas o dos independientes — issue #259, decisión persistida en `horarios_planificados.fusionado_con_id`)
- Entrenamiento compartido entre dos equipos (feature #827, analysis #826): si un horario coincide exactamente (misma cancha, día, hora de inicio y duración) con el de **otro** equipo, la ficha de equipo pregunta si entrenan juntos (`ModalCompartirEntrenamiento`) en vez de bloquear; cualquier otro solape en la misma cancha sigue bloqueando. Se guarda en `horarios_planificados.compartido_con_id` (ambos sentidos). Cada equipo conserva su sesión, entrenador, asistencia y cancelación; al generar las sesiones no hay aviso ni incidencia `conflicto_horario` entre ellos. Se indica «Cancha 1 · con ADULTOS 2» en la ficha de equipo, los cuadrantes de admin, entrenador y deportista/familia y el Inicio del entrenador; en «Hoy en el club» del Resumen se agrupan como «ADULTOS 1 + ADULTOS 2» salvo que solo uno lo haya cancelado. Editar el horario fuera de esa franja (o borrar uno de los dos) deja de compartir. La importación por CSV importa como compartida, con aviso, la fila que coincide exactamente con un único horario de otro equipo (existente o de una fila anterior del archivo)
- Entrenamiento fusionado (issue #261): mientras dos horarios estén fusionados se comportan como una única sesión — mismo `entrenador_habitual_id` en los dos (resuelto una sola vez al fusionar si difería, vía `ModalEntrenadorFusion`, y sincronizado automáticamente en cada edición posterior mientras sigan fusionados), sin incidencia `conflicto_horario` falsa entre ellos, cancha mostrada como "Cancha 1 + Cancha 2" (ficha de equipo, `/admin/horarios`, cuadrante de admin y de entrenador, e Inicio del entrenador), y una única `PantallaSesion` que aplica balones combinados y cancelar/finalizar/reasignar a las dos sesiones reales a la vez. "Dividir" (ficha de equipo y `/admin/horarios`) es la única forma de deshacer la fusión, dejando cada horario editable por separado desde ese momento. Por debajo se mantienen siempre 2 filas reales (`horarios_planificados` y `sesiones`, una por cancha) — nunca se colapsan en una — para no perder la identidad de cada pista.
- Bloqueo (no solo aviso) al crear o editar sobre un pabellón/cancha no disponible — issue #260, primera excepción del criterio general de "nunca bloquear, solo avisar"
- Duraciones personalizadas
- Entrenamientos que cruzan medianoche
- Comentario opcional del entrenador, guardado (columna `observaciones`) únicamente al finalizar el entrenamiento

### Archivos principales

- `app/entrenador`
- `lib/generarSesiones.ts`

---

## Dashboard del Entrenador (issue #525, épica #506)

`/entrenador` monta en una sola pantalla los bloques de la épica (antes
solo en `/design-system`), sobre `VentanaEntrenador_Desktop.png`:

- Cabecera "Hoy" con la fecha y la temporada activa.
- "Entrenamientos y partidos de hoy" (`BloqueHoyEntrenador`): misma lógica
  que la antigua pantalla Hoy — sesiones fusionadas como una sola fila,
  pastillas de reasignación, cancelar (`Trash2`) / deshacer, finalizados
  ocultos por defecto ("Ver todo lo de hoy", `?todas=1`) y las sesiones
  como segundo entrenador bajo demanda (`?segundo=1`, solo consulta,
  mezcladas por hora con su pastilla "Lleva:"). Desde la feature #587 los
  partidos siguen el mismo criterio: los ve el asignado (con "Reasignado a
  X" si lo ha cedido) y quien lo lleva ("Sustituyes a X"), y el segundo
  entrenador tras `?segundo=1` ("Lleva: X"; el enlace pasa a decir
  "entrenamientos y partidos" si hay alguno).
  Feature #599: un partido visitante no abre `/entrenador/partido/[id]`
  sino "Ver" → detalle de partido de Deportista (próximo, sin
  "¿Asistirás?" y con convocatoria si entrena al equipo; o jugado, con el
  marcador también en la fila si está finalizado). Sin finalizar, ese
  detalle permite además reasignar (y deshacer), pedir el aplazamiento o
  reportar una incidencia, como `/entrenador/partido/[id]`; tras hacerlo,
  Hoy se refresca.
- Mensaje del entrenador (editable en Modal; al guardar se revalida
  `/entrenador`) y Operaciones / Avisos (enlaza a `/admin/operaciones`, que
  hoy solo abre para admin — decisión explícita del usuario, pendiente del
  rediseño de su visibilidad).
- Mis equipos, Clasificación y Asistencia del equipo, con el filtro de
  equipo compartido solo entre ellos. En el detalle de cada equipo (`›`),
  cada jugadora muestra su edad (la mínima si solo se conoce el año) y el
  teléfono de sus tutores como enlace `tel:` (feature #605, permiso
  `verContactoDeportistas`); ni DNI, ni fecha de nacimiento, ni dirección,
  ni email, ni el nombre del tutor. La categoría es la del equipo. La vista
  Deportista del mismo modal no recibe estos datos.
- Próximos partidos y Últimos resultados de todos sus equipos.
- Mi semana a todo el ancho, con cambio de semana sin recargar.

Navegación (issue #565): menú lateral (`AdminSidebar`, el mismo de Admin)
en desktop/tablet, plegable con la hamburguesa de la cabecera, con las 7
opciones que antes tenía el menú horizontal (Inicio, Cuadrante,
Entrenamiento puntual, Partidos, Incidencia general, Solicitud, Mensaje al
equipo); en móvil, `BottomNav` + "Más" sin cambios. El dashboard usa sus 3
columnas desde 1280px; por debajo los bloques se apilan. El orden móvil del
mockup es de la issue #535.

---

## Cancelación de entrenamientos

**Estado:** Implementado

### Incluye

- Cancelación desde Hoy
- Cancelación desde la sesión
- Cancelación desde el cuadrante
- Motivo obligatorio
- Deshacer cancelación
- Recuperación del hueco mientras permanezca libre
- Histórico de cancelaciones
- Emails de hueco liberado y ocupado
- Un entrenamiento terminado (inicio + duración ya pasados, 90 min si no
  tiene duración) se queda como esté: ni se cancela ni se deshace su
  cancelación, ni en la interfaz (Hoy, sesión y cuadrante no muestran los
  botones; `lib/entrenamientoTerminado.ts`) ni en las cuatro funciones SQL,
  que lo rechazan. Mientras está en curso sí se puede cancelar (bugfix #146)

### Archivos principales

- `app/entrenador/cuadrante`
- `app/entrenador/sesion`
- `lib/notificarIncidencia.ts`

---

## Cierre automático de sesiones

**Estado:** Implementado

### Incluye

- Una sesión `pendiente`/`en_curso` cuya hora de finalización quedó hace más de 60 minutos y que nadie ha finalizado manualmente pasa a `finalizada` sin intervención humana.
- Queda constancia auditable de que el cierre fue del sistema, no del entrenador, y de que no se ha podido verificar la cantidad de balones que deja la sesión al acabar.
- Si el entrenador llegó a contar los balones recibidos y faltaban, abre la incidencia de material de inicio (feature #267, bugfix #887) a nombre de quien llevaba la sesión, con su aviso por email.
- Disparador programado sustituible sin tocar código de la aplicación (hoy cron-job.org, cada 15 minutos).

### Archivos principales

- `lib/cerrarSesionesVencidas.ts`
- `app/api/cerrar-sesiones-vencidas/route.ts`
- `app/entrenador/sesion/[id]/PantallaSesion.tsx`
- `migrations/1793600000000_887-incidencia-balones-cierre-automatico.sql`

---

## Reasignación de entrenadores

**Estado:** Implementado

### Incluye

- Reasignación temporal (entrenamientos y, desde la feature #587, partidos)
- Conservación del entrenador habitual
- Sincronización opcional con la sesión de hoy
- Aviso al entrenador sustituido
- Historial de reasignaciones

---

## Gestión de balones

**Estado:** Implementado

### Incluye

- Balones recibidos
- Balones perdidos
- Auditoría automática
- Estadísticas por entrenador
- Estadísticas por equipo
- Balones asignados por cancha y tipo (feature #845): el detalle de cada cancha tiene la sección «Balones asignados» con una fila por tipo del catálogo (V4000 y V5000; `lib/pabellones/tiposBalon.ts`), con la cantidad esperada y los disponibles. Un tipo sin cantidad sale «Sin configurar», distinto de 0, y no genera avisos de faltantes; tampoco lo genera una cantidad esperada 0 (feature #846: no puede faltar lo que no se espera), y un faltante muestra «faltan N» en la cancha y en la tarjeta móvil. Los campos aceptan solo enteros ≥ 0 (vacío = sin configurar; se valida en cliente y en las Server Actions) y se apilan en una columna en móvil. Guardar la cantidad esperada no toca lo perdido en entrenamientos y partidos. El alta de pabellón y «Añadir cancha» usan los mismos campos (`CamposBalones`). Los detalles y formularios en modal se cierran con la «X». Datos en `canchas_balones` (migración `1792240000000`).
- Checklist de cierre del pabellón (feature #450): el administrador define, en el panel «Editar pabellón» (sección «Checklist de cierre»), los elementos que hay que comprobar al cerrar — añadir, editar, eliminar y reordenar; cada uno puede pedir foto. Depende del pabellón, no de la cancha; sin elementos no se pide nada. Al cerrar la última actividad del día en el pabellón (un entrenamiento con «Finalizar entrenamiento», o un partido local con el botón nuevo «Finalizar partido»), a quien la cierra le sale la checklist en un modal con «X»; hasta marcar todo y subir las fotos pedidas no se cierra. «Reasignar checklist» la pasa a otro entrenador del último turno (las actividades que acaban más tarde): quien reasigna cierra lo suyo y la otra persona la ve como aviso en su dashboard. Las fotos (hasta 15 MB de original; el navegador las reduce y el servidor las guarda como JPEG de 1600 px como máximo y sin EXIF, como las de incidencias, techdebt #906) se guardan en el bucket privado `incidencias` bajo `cierres/` con la hora del servidor, mostrada en Europe/Madrid. «Última actividad» = nada abierto ese día en ese pabellón: sesiones sin finalizar ni cancelar y partidos locales sin cerrar para el material, sin contar cancelados, aplazados ni sin fecha confirmada; hoy también cuentan los entrenamientos planificados cuya sesión aún no se ha creado (se crean al abrir la app), para que no le salga al primero que cierra si el de otra cancha todavía no ha arrancado. «Ver cierres» (en la sección de la checklist, visible también en solo lectura) abre el histórico del pabellón de los últimos 60 días con algo que contar: por día, si la checklist está completada (quién, cuándo, lo marcado y las fotos con su hora) o pendiente (de quién), y los entrenamientos que cerró el sistema porque nadie los cerró (#32); un día con cierres automáticos y sin checklist es un día en que nadie cerró el pabellón. No hay enlace desde el cuadrante. Un partido tiene dos cierres distintos: el de la federación (`estado = 'finalizado'`, lo pone el resultado) y el del material (`partidos.cierre_material_en`, el botón «Finalizar partido»). Si el cierre automático (#32) deja un pabellón con checklist sin hacer, queda pendiente del responsable de la última sesión, sin bloquear nada. Datos en `pabellon_checklist_items`, `cierres_pabellon` y `cierres_pabellon_items`. Las fotos se borran al mes (purga diaria, también las subidas sin llegar a completar la checklist); en «Ver cierres», un elemento cuya foto ya se borró muestra «Foto borrada al mes». Limitación conocida: un partido local que nadie cierra para el material bloquea la checklist de ese día.

---

## Incidencias

**Estado:** Implementado

### Incluye

- Incidencias de entrenamiento
- Incidencias generales
- Adjuntar fotografías
- Resolución manual — desde `/admin/operaciones` (issue #333; sin pantalla
  propia de administración: se retiró en favor de la bandeja central, ver
  "Operaciones" en la sección Administración)
- Resolución automática de conflictos

---

## Cuadrante semanal

**Estado:** Implementado

### Administrador

- Vista editable
- Importación CSV
- Exportación CSV
- Borrado de entrenamientos puntuales

### Entrenador

- Vista semanal (escritorio: cuadrícula de 7 columnas; móvil, por debajo de
  `md`: un día a pantalla completa con cambio por flechas o swipe — issue
  #219)
- Cancelar entrenamiento
- Deshacer cancelación (bugfix #687: el diálogo ya no queda tapado por los
  entrenamientos pintados después de la tarjeta cancelada)
- Visualización del entrenador real de cada sesión
- Partidos propios (ver "Partidos (entrenador)")

### Partidos en el cuadrante (issue #348)

Filtro "Mostrar partidos" de `FiltrosCuadrante` (antes placeholder, solo
afectaba a la visibilidad de fines de semana sin eventos): con él activo,
los partidos de la semana se mezclan con los entrenamientos, reutilizando
`TrainingCard`/`WeekGrid`/`DiaColumnaCuadrante` sin variante nueva —
`equipoNombre` como "Equipo vs Rival", sede real si es local o el `lugar`
en texto libre si es visitante, y tachado solo si `estado = 'cancelado'`
(no en aplazado/solicitud). Sin `estadoBadge` desde el bugfix #561: en
columnas estrechas (varios partidos a la vez) la etiqueta se salía de la
tarjeta, y el estado no aporta en el cuadrante — si un partido aparece ahí
es porque tiene horario; el detalle sigue en la ficha del partido. Admin y
Entrenador ven los partidos de todos los equipos, sin filtrar por
`entrenador_id` — mismo criterio que los entrenamientos de esta misma
pantalla (bugfix #476: hasta entonces un entrenador ajeno al partido no lo
veía aquí, restricción que sí sigue aplicando en su propia lista de "Tus
partidos", `/entrenador/partido`, issue #347). Sin acciones en la tarjeta: la
gestión sigue en `/admin/partidos` (feature #755) y `/entrenador/partido/[id]`. La
duración usada para posicionar la tarjeta es una estimación fija
(`lib/duracionPartido.ts`, 120 min) — un partido no guarda
`eventos.duracion_minutos`.

---

# Administración

## Navegación

**Estado:** Implementado (issue #321, épica #24 F-005.6)

- Desktop/tablet (`≥768px`): `AdminSidebar` plegable mediante botón
  hamburguesa en `AppHeader` (icono `Menu`, junto al escudo) — expandido
  por defecto, carril de solo iconos al plegar.
- Móvil (`<768px`): sin sidebar — `BottomNav` (Inicio/Personas/Temporadas/Más,
  issue #362 — Temporadas sustituye a Equipos, que dejó de ser una sección
  propia de Administración) igual que Entrenador. `/admin/mas` reúne el
  resto de enlaces (Pabellones y canchas, Cuadrante, Partidos — feature
  #632, Reasignaciones, Estadísticas, Incidencias, Privacidad — feature
  #577, Ajustes — feature #670, solo admin) + Cerrar sesión.
- Ajustes (feature #670) va en un bloque aparte al pie del sidebar, bajo
  el rótulo "Administración", solo para el admin (`gestionarClub`).
- `/admin/cuadrante` pasó de `WeekGridDesktop` a `WeekGrid` (el mismo
  contenedor responsive que ya usaba Entrenador desde la #219): antes no
  tenía tratamiento móvil porque Admin no tenía navegación pensada para
  ese breakpoint.

## Resumen

**Estado:** Implementado (épica #377, integrado en la issue #385)

- `/admin` (página de aterrizaje de Administración): cabecera con saludo
  dinámico por franja horaria (`lib/saludoPorHora.ts`) + fecha larga de hoy.
- Fila de 4 `KpiCard` (issue #379): Equipos activos (equipos de la
  temporada activa, → `/admin/temporadas`), Actividad hoy (→
  `/admin/cuadrante`), Pabellones utilizados hoy (→ `/admin/pabellones`) y
  Operaciones abiertas (→ `/admin/operaciones`, ya filtra a `abierta` por
  defecto). "Actividad hoy" y "Pabellones utilizados hoy" se derivan de la
  misma agenda del día que pinta "Hoy en el club" — no son consultas aparte
  (`lib/resumen/kpisAgendaHoy.ts`). Bugfix #730: "Actividad hoy" (antes
  "Entrenamientos hoy", que contaba también partidos y cancelados) suma
  entrenamientos y partidos no cancelados, con el desglose en el subtítulo
  ("N entrenamientos · M partidos"); los pabellones son los de actividad de
  local — propios por `pabellonId` y, en un partido local sincronizado sin
  cancha, por el `lugar` del proveedor normalizado —; los partidos de
  visitante no cuentan.
- "Hoy en el club" (issue #380): agenda del día (entrenamientos, partidos y
  cancelaciones) con CTA final a `/admin/cuadrante`. Issue #615: un partido
  finalizado muestra su resultado en sets (o "—" si no lo hay) y el badge
  "Finalizado"; pulsar un partido no cancelado abre su detalle, el mismo de
  Deportista (partido jugado si está finalizado; próximo partido sin
  "¿Asistirás?" en otro caso). Entrenamientos y cancelados no navegan.
  Issue #620: un partido de hoy ya empezado, ni finalizado ni cancelado,
  sincronizado y de competición con proveedor activo no manual lleva un
  icono "Actualizar resultado" que resincroniza con la federación solo la
  competición de ese partido (`actualizarResultadoPartidoAction(partidoId)`
  en `app/admin/temporadas/competicionesSincronizacionActions.ts`, misma sincronización
  que "Sincronizar ahora") y refresca el bloque. Contra abusos, no hay
  actualización masiva y la acción —que vuelve a comprobar en servidor
  permiso `gestionarDeportivo`, temporada abierta y todas las condiciones
  anteriores salvo "de hoy", que la feature #632 retiró para la pantalla de
  Partidos— rechaza si esa competición se sincronizó (por cualquier vía,
  con éxito o error, según `historial_sincronizaciones_competicion`) hace
  menos de 5 minutos.
- "Operaciones pendientes" (issue #381): conteo por tipo (incidencia,
  alerta, solicitud, tarea) de lo abierto, cada fila enlaza a
  `/admin/operaciones?tipo=<tipo>`.
- "Próximos partidos" (issue #382): los dos siguientes partidos del club
  (sin cancelados ni descansos: un rival «DESCANSA» no se juega, así que no
  es «próximo» aquí ni en «Próximo partido» / «Tus próximos partidos» de
  Deportista, Familia y Entrenador; sí sale en Partidos, el calendario
  completo y el detalle del día). La casilla de fecha va rellena
  (`bg-club/10`, sin borde, textos `text-club`) como el día actual de
  «Esta semana»; cada fila enlaza a la semana del partido en la pantalla de Partidos
  (`/admin/partidos?inicio=<día>`, feature #755; antes, issue #385, a la
  ficha de su temporada) — ahí vive "Gestionar partido" (`ModalPartido`),
  sin auto-abrir el detalle. "Ver todos" enlaza a la pantalla de Partidos
  (`/admin/partidos`, feature #632).
- "Esta semana" (issue #383): carga semanal (lunes-domingo actual, no
  navegable) de entrenamientos y partidos. Desde el bugfix #618 cada día
  cuenta entrenamientos y partidos por separado (antes los partidos solo
  entraban en el total semanal) y pulsar un día abre su detalle (hora,
  equipo, entrenamiento/partido vs rival, cancelados marcados) — mismo
  modal que "Mi semana" de Entrenador. Los datos salen del mismo núcleo
  que "Mi semana" (`obtenerMiSemanaEntrenador` con todos los equipos del
  club), con el día calculado en la zona del club.
- "Accesos rápidos" (issue #384): navegación estática a Temporadas,
  Personas, Cuadrante y Estadísticas.
- Todos los datos (`lib/resumen/*.ts`) son admin-only (`es_admin()` en
  SQL); sin ruta nueva creada por la integración — todos los enlaces
  reutilizan pantallas ya existentes.
- Vista móvil verificada explícitamente (issue #399): el layout de una sola
  columna, el grid 2×2 de KPIs, `BottomNav` y el ocultamiento de
  `AdminSidebar` ya existían desde las issues #385/#321 — no hizo falta
  ningún componente nuevo (`AppHeader`+`BottomNav` ya cubren cabecera y
  navegación). Único cambio: los CTA de texto ("Ver todo el cuadrante de
  hoy", "Ir a operaciones", "Ver todos") no llegaban a los 44×44px de área
  táctil mínima — se amplió su hit-area con `min-h-11` compensado con
  márgenes negativos, sin mover el texto visualmente.

## Página 404

**Estado:** Implementado (issue #310)

- `app/not-found.tsx` — Next.js la usa para cualquier ruta que no coincida
  con ningún segmento. Cabecera `AppHeader` + `EmptyState` (icono `Compass`,
  botón "Volver al inicio"), sin diseñar nada nuevo — mismo criterio que el
  resto de estados vacíos (`CLAUDE.md` "EMPTY STATES").
- `proxy.ts` comprueba con `rutaExiste()` (`lib/rutaExiste.ts`, issue #371)
  si la ruta pedida existe de verdad antes de redirigir a `/login` a una
  visita sin sesión: si no existe, deja pasar la petición para que Next.js
  resuelva esta pantalla igual que a un usuario autenticado. Antes de la
  #371, cualquier ruta no pública redirigía siempre a `/login` sin
  comprobar nada, así que un visitante anónimo con un enlace roto nunca
  veía esta pantalla.
- Cada visita con sesión registra una alerta en Operaciones (`operaciones`,
  `tipo = 'alerta'`, `area_responsable = 'Administración'`,
  `registrarPaginaHuerfana()` en `lib/operaciones/`) con la ruta visitada
  (solo el pathname, como mucho 300 caracteres) y quién la visitó — mismo
  tipo de fila que `detectarAlertasEntrenamientoInsuficiente()` (ver
  "Operaciones" más abajo), pero disparada al vuelo desde un componente
  cliente (`app/PaginaNoEncontrada.tsx`, necesita `usePathname()`) en vez de
  por barrido bajo demanda. Como es una Server Action (un endpoint público),
  está acotada (bugfix #888): sin sesión no registra nada, hay una sola
  alerta abierta por ruta (resuelta, puede volver a saltar) y como mucho 5
  alertas «Página no encontrada» abiertas a la vez.

## Equipos

**Estado:** Implementado — submódulo de Temporada desde la issue #362
(análisis #356): ya no es una sección propia de Administración.
`/admin/temporadas/[id]/equipos` (índice) y
`/admin/temporadas/[id]/equipos/[equipoId]` (ficha) — retirado de
`AdminSidebar`/`BottomNav`, alcanzable desde la ficha de cada temporada
(«Gestionar equipos» / «Ver todos los equipos»).

Desde la feature #1066 la ficha tiene dos pestañas (`SegmentTabs` con
`href`, `?pestana=`): **Gestión** (entrenadores, deportistas y horarios,
como siempre) y **Evolución** (`SeccionInformacionEquipo`, ver «Información
del equipo» en Partidos).

Índice (feature #753, `EquiposExplorer`): buscador por nombre, filtros por
tipo de liga, categoría, género y con/sin competición (la URL fija los
iniciales: `?competicion=sin` desde el KPI del bloque, `?nuevo=1` abre el
alta), y tabla con tipo de liga, categoría, género, entrenadores
(«Sin entrenador principal» si falta), su competición o competiciones
(enlazadas al bloque de competiciones de la temporada hasta la #754) o «Sin
competición», y «Faltan datos por rellenar» si falta clasificarlo. Alta y
edición en un `Modal` (siempre en la temporada de la URL), borrado con
confirmación. En una temporada cerrada no hay acciones y el servidor las
rechaza. «← nombre de la temporada» vuelve a ella.

- CRUD completo
- Horarios planificados, con vigencia (feature #75): cada horario tiene
  fecha de inicio («Desde», por defecto hoy) y de fin («Hasta», obligatoria,
  por defecto el final de la temporada del equipo) en el alta y la edición de
  la ficha del equipo, y la fila muestra «Del dd/mm/aaaa al dd/mm/aaaa». El
  servidor rechaza un fin anterior al inicio o posterior al final de la
  temporada (`lib/vigenciaHorario.ts`). Un horario antiguo sin fin se muestra
  como «Sin fecha de fin» y se completa al editarlo; la importación CSV deja
  como fin el de la temporada del equipo. Sin migración: usa
  `horarios_planificados.vigente_desde`/`vigente_hasta`, que ya respetan la
  generación de sesiones y los cuadrantes.
- Entrenadores principales y secundarios
- Alta/baja de deportistas por equipo, con dorsal de camiseta y posiciones de
  juego editables por deportista (issue #281, épica #24 F-005.5) — un
  deportista puede tener varias posiciones, una marcada como principal
- Capitanía (feature #640): capitán/a y subcapitán/a opcionales por equipo,
  como mucho uno de cada en altas activas, y nunca los dos cargos a la vez.
  Se asigna en el modal "Editar" de la ficha del equipo
  (`ModalDorsalPosiciones` con la prop `capitania`); asignar un cargo ya
  ocupado lo transfiere (el anterior titular queda sin capitanía, el modal
  avisa de a quién sustituye). Desde la ficha del deportista ese mismo modal
  no muestra ni toca la capitanía. Se ve con `DistintivoCapitania` (C/SC,
  rotulado según el género del equipo) en la ficha del equipo y en
  "Mi equipo" de Deportista y Entrenador
- La plantilla de la ficha del equipo es un `DataTable` ordenable pulsando
  las cabeceras Dorsal, Deportista (nombre) y Alta (feature #640), con las
  bajas siempre al final; "Mi equipo" (`DetalleMiEquipoModal`) se ordena
  igual pulsando Dorsal/Nombre/Alta encima de la lista (por defecto, dorsal).
  Lógica común en `lib/ordenPlantilla.ts`; sin desplegable "Ordenar por"

---

## Temporadas

**Estado:** Implementado (issue #263, Fase 1 del análisis funcional #239)

`/admin/temporadas` — administra la tabla `temporadas` (existente desde
#248/#249, sin pantalla propia hasta esta issue). Desde la feature #749
(épica #500, mockup `docs/mockups/seasons/Temporadas_Desktop.png`) ya no
hay listado:

- Entrar en `/admin/temporadas` lleva a la temporada activa
  (`/admin/temporadas/[id]`, ruta que se conserva porque la enlazan las
  fichas de deportista y entrenador). Sin temporada activa: cabecera con el
  selector y `EmptyState` con «Nueva temporada» y, si hay temporadas no
  cerradas, «Activar temporada» (elige cuál y navega a ella)
- Cabecera (`CabeceraTemporadas`): selector de temporada
  (`SelectorTemporada`: todas, solo con su nombre, feature #753;
  elegir una solo navega, no la activa) y menú `⋮` (`MenuTemporada`) con
  «Nueva temporada» (`ModalNuevaTemporada` → `FormularioTemporada`, nace
  inactiva; sin borrado, nunca, issue #239), «Activar temporada» (solo si la
  consultada no es la activa ni está cerrada, con confirmación) y «Cerrar
  temporada» (ver abajo)
- Activar desactiva la anteriormente activa y activa la indicada en la
  misma transacción, respetando el índice único parcial
  `temporadas_una_activa_por_club` — a partir de ahí es el `DEFAULT`
  (`temporada_activa_id()`) de los equipos que se creen desde ese momento;
  los equipos ya existentes no cambian de `temporada_id`. Una temporada
  cerrada no se puede activar: `activarTemporada` lo rechaza en servidor
  sin tocar la activa actual
- Franja de la temporada (`FranjaTemporada`): nombre, `StatusBadge`
  Activa/Inactiva/Cerrada, fechas dd/mm/aaaa y ayuda
- Columna «Configuración de la temporada» (`ConfiguracionTemporada`):
  «Datos generales» (nombre, inicio, fin) en solo lectura hasta «Editar»;
  validación junto al campo (obligatorios, fin no anterior al inicio,
  `lib/temporadas/datosTemporada.ts`), que `crearTemporada` y
  `actualizarTemporada` repiten en servidor
- Organizadores (feature #750, misma tarjeta y mismo «Editar»): todos los
  proveedores activos de `proveedores_competicion` (también Manual), con
  nombre, descripción, logo (feature #762; icono genérico en Manual/CSV) y
  casilla; la selección se guarda en
  `temporada_organizadores` con los datos generales. Al marcar uno cuyo
  adaptador pide datos del club (FMVB: id del club; RFEVB: id del club e
  ids de grupo) se piden en un `Modal`, validados (obligatorios, solo
  números); si se cancela, queda sin marcar. Los datos se ven bajo la
  descripción y se consultan («Ver datos») o cambian («Editar datos») en el
  mismo `Modal`; un organizador habilitado sin sus datos obligatorios
  (como los que habilitó la migración, que no puede leer las variables de
  entorno) muestra «Faltan datos». Uno con competiciones en la temporada
  no se puede desmarcar: avisa de cuántas y enlaza al bloque de
  competiciones (y el servidor lo rechaza). «Nueva temporada» propone los
  organizadores y datos de la temporada más reciente, editables antes de
  crearla. Temporada cerrada: solo lectura, también en servidor.
  Feature #762: el logo de cada federación es el mismo para todos los
  clubes, así que no es un dato del club: viaja con el código
  (`public/organizadores/<code>.png`, declarado por cada adaptador), sin
  columna en la base de datos ni pantalla para cambiarlo. Desde la
  feature #751 son los datos con los que los adaptadores FMVB y RFEVB
  sincronizan, actualizan el catálogo, distinguen local/visitante, buscan
  los pabellones del club (los de la temporada activa) y resuelven el
  escudo propio (los de la temporada del equipo) — ya no hay variables de
  entorno `FMVB_CLUB_ID`/`RFEVB_CLUB_ID`/`RFEVB_GRUPOS_IDS`. Si faltan,
  la sincronización falla con un mensaje para el administrador (qué dato y
  en qué temporada, también en el último error de la competición y en la
  sincronización programada) y, fuera de la pantalla de la temporada
  («Hoy en el club», Partidos, importar dirección en Pabellones), un
  enlace «Ir a la temporada»; el escudo propio cae en el del club. No forman parte de la exportación de
  configuración portable (son de este club y de cada temporada)
- Columna «Equipos de la temporada» (feature #753,
  `BloqueEquiposTemporada`): «Gestionar equipos» y «Ver todos los equipos»
  llevan al listado; KPIs Equipos totales / Equipos con competición / Sin
  competición (equipos con o sin alguna fila en `competiciones`), este en
  rojo y enlazado al listado filtrado solo si hay alguno; «Equipos
  destacados»: hasta 8, de mayor a menor categoría y después género, con
  categoría, género (M/F/Mixto) y «Sin competición» en la fila, cada uno a
  su ficha. Sin equipos, `EmptyState` con «Nuevo equipo» (abre el alta del
  listado) salvo en una temporada cerrada. Ya no muestra los recuentos de
  deportistas y entrenadores (no están en el mockup). La competición de
  cada equipo en el listado de equipos enlaza al listado de competiciones
  filtrado por ese equipo (#754)
- Columna «Competiciones de la temporada» (feature #754,
  `BloqueCompeticionesTemporada`): «Gestionar competiciones» y «Ver todas
  las competiciones» llevan al listado; KPIs Competiciones totales /
  Sincronizadas / Pendientes / Con errores (filas de `competiciones` por
  `estado_sync`; el «Activas» del mockup no existe en el modelo), «Con
  errores» en rojo y enlazado al listado filtrado (`?estado=error`) solo si
  hay alguna; «Últimas competiciones configuradas»: las 5 más recientes,
  cada una con el logo de su organizador (feature #762; la copa en Manual),
  agrupando los equipos del club en una misma competición (mismo
  organizador y `external_id`) con «N equipos» y «Con errores» si alguna
  de sus filas falla; cada una abre su detalle (`ModalCompeticion`) y se
  sincroniza con su `RefreshCw` (todas las filas de la competición); otro
  `RefreshCw` junto al título sincroniza la temporada entera («Actualizar
  todo»), con el resultado en una línea bajo el título. Sin
  competiciones, `EmptyState` con «Nueva competición» (abre el alta del
  listado) salvo en una temporada cerrada o sin equipos
- Enlace "Temporadas" en el sidebar de Admin, icono de cabecera
  `CalendarDays` (regla de iconografía de fechas de `docs/DESIGN.md`)

Cierre de temporada (issue #361, sub-issue de la #356, "histórico
inmutable"): "Cerrar temporada" (icono `Lock`, nunca `Trash2`; desde la
#749, en el menú `⋮`, `ModalCerrarTemporada`), con confirmación explícita y sin acción de "reabrir" en la
interfaz — irreversible desde aquí. Columnas `cerrada`/`cerrada_en`/
`cerrada_por` (mismo patrón que `pabellones`/`canchas`, issue #258),
independientes de `activa` (docs/DATABASE.md). Una vez cerrada: `StatusBadge`
"Cerrada" sustituye a "Activa"/"Inactiva" (en la franja y en el selector),
desaparece «Editar» de los datos generales, se ocultan los botones de alta
de Equipos/Competiciones de esa temporada, y cada punto de escritura que depende de
`equipo_id`/`temporada_id` (equipos, horarios, partidos, competiciones)
rechaza la operación en código (`lib/db/comprobarTemporadaAbierta.ts`), no
solo en la interfaz.

---

## Partidos (administración)

**Estado:** Implementado (issue #346, Fase 5 núcleo del análisis funcional
#239) — modelo de datos en #345, interfaz de Entrenador en #347 (ver más
abajo), en el cuadrante desde el #348 (ver "Cuadrante semanal")

Desde la feature #755 (épica #500) se crean, editan y cambian de estado en
la pantalla de Partidos (`/admin/partidos`, ver "Pantalla de Partidos"
abajo). Hasta entonces vivían en una sección "Partidos" de la ficha de la
temporada (`/admin/temporadas/[id]`), retirada: el rediseño de Temporadas
no la lleva.

- Alta: «+ Nuevo partido» en la cabecera (`NuevoPartido` →
  `FormularioPartido`, en un `Modal`): equipo (de la temporada activa),
  rival, fecha/hora, local/visitante (pabellón+cancha del club, o lugar en
  texto libre si es visitante), jornada, competición, entrenador —
  `insert eventos` (`tipo = 'partido'`) + `insert partidos` en la misma
  transacción, sin función SQL nueva (patrón de `crear_entrenamiento_puntual()`
  pero resuelto en código)
- Edición de cualquiera de esos campos y cambio de estado (`ModalPartido`),
  desde «Gestionar partido» en el detalle de un partido pendiente o
  disputado — también de un partido sincronizado con una federación, como
  antes (la siguiente sincronización puede sobrescribir lo editado) —
  catálogo de 6 valores (`partidos_estado_check`): pendiente de
  programación, confirmado, finalizado, solicitud de aplazamiento, aplazado,
  cancelado. El estado de `partidos` es independiente del `estado` de
  calendario en `eventos` (mismo criterio que `sesiones`, docs/DATABASE.md)
- Detección de conflictos de cancha al crear/editar un partido local (issue
  #348): mismo aviso no bloqueante que un entrenamiento puntual, contra
  entrenamientos y contra otros partidos (`comprobar_conflicto_horario`
  ampliada, docs/DATABASE.md §Horarios)
- Sin campos de balones en esta interfaz (`balones_entregados`/
  `todos_devueltos`/`tipo_balon` de `partidos`): son operativos del día del
  partido, para la interfaz de Entrenador (#347), no para esta alta
  administrativa
- Solo en los equipos de la temporada activa y abierta: sin ella no hay
  «+ Nuevo partido», y «Gestionar partido» no aparece en los partidos de
  otra temporada. El bloqueo real es de servidor: `crearPartido`,
  `actualizarPartido` y `cambiarEstadoPartido` rechazan una temporada
  cerrada (`errorTemporadaCerrada`). La fecha "por confirmar" de un partido
  sincronizado (feature #689) no se edita en el formulario
- Las Server Actions siguen en `app/admin/temporadas/partidosActions.ts` y llegan
  por props (`AccionesGestionPartidos`, `lib/partidos/gestionPartidos.ts`):
  `PartidosExplorer` no puede importarlas por la web pública (feature
  #728). Opciones de los formularios (equipos de la temporada activa con su
  entrenador principal, entrenadores, pabellones con canchas):
  `lib/partidos/obtenerOpcionesGestionPartidos.ts`

### Pantalla de Partidos (feature #632)

`/admin/partidos`, para admin y director técnico (`gestionarDeportivo`),
con entrada propia en el sidebar y en "Más". Es el destino del "Ver todos"
de "Próximos partidos" del Resumen. Desde la feature #755 también se crean,
editan y cambian de estado los partidos (ver "Partidos (administración)").

Desde la feature #704 es la misma vista que la del entrenador (ver "Módulo
Partidos" en docs/pantallas/partidos.md), con todos los equipos del club. Tiene
pestañas Partidos / Clasificación. La pestaña Clasificación
(`/admin/partidos/clasificacion`) muestra las clasificaciones completas de
los equipos de la temporada activa, y se pueden marcar varios equipos a la
vez. De cada equipo salen todas sus competiciones de la temporada: primero
las que no han terminado y después las terminadas (bugfix #1030).

- Todos los partidos del club, en cualquier estado:
  - de una jornada (feature #807, ver "Jornada, partidos jugados y
    calendario");
  - del mes (por defecto desde la feature #758; antes, la semana);
  - de la semana (lunes-domingo);
  - o de los equipos de la temporada activa.
- Selector `‹ Hoy ›` como el del Cuadrante (por semanas o por meses). El
  intervalo va en la URL (`?intervalo=jornada|semana|mes|temporada&inicio=…`).
- Filtros de equipo, jornada, sede (local/visitante) y entrenador
  responsable ("Sin asignar" incluido; feature #636). Se aplican en el
  navegador y se guardan en la URL, así se conservan al cambiar de semana o
  de intervalo.
- **Tipo de liga (feature #1088).** Además, el filtro de selección múltiple
  «Tipo de liga» (Federado, ADS, Nacional, Adultos: el `tipoLiga` del equipo,
  `equipos.tipo_liga`), en Administración, Entrenador y la web pública. De
  entrada solo están marcados Federado y Nacional: los partidos de ADS
  (Clupik, que se actualizan con menos agilidad) quedan ocultos hasta que se
  marca ADS. Un partido sin tipo se ve siempre; elegir un equipo concreto en
  «Equipo» prevalece (se ven sus partidos aunque su tipo esté desmarcado); la
  última casilla marcada no se puede desmarcar. Solo se ofrece con más de un
  tipo entre los equipos de la lista, y sin equipos Federado ni Nacional
  entran marcados todos. Va en la URL (`?tipo=federado,ads,nacional`; sin él,
  la selección de entrada). «Quitar filtros» y «Limpiar filtros» (móvil)
  marcan todos los tipos, y «Filtros (n)» cuenta el tipo mientras no estén
  todos marcados. Lo mismo vale para la clasificación de la derecha de la
  pestaña Partidos: con «Equipo: Todos» solo ofrece los equipos de los tipos
  marcados; con un equipo elegido se ve la suya. La pestaña Clasificación de
  Admin no cambia.
- **Derbi: dos equipos del club (feature #1089).** Un partido entre dos
  equipos del club —en liga propia, federado (FMVB/RFEVB) o ADS (Clupik)— se
  guarda como una fila por equipo (calendario, convocatoria y asistencia de
  cada uno), pero se ve **una sola vez** en Partidos de Administración y
  Entrenador, en la pestaña Partidos de la web pública, en «Hoy en el club» y
  en «Próximos partidos» del Resumen de Admin, y con **los dos nombres en
  negrita** (el rival es del club, como el propio). Es la misma regla para las
  cuatro fuentes (`lib/competiciones/derbis.ts`): el mismo partido del
  proveedor (`proveedor_id` + `external_id`) guardado en dos competiciones del
  club y con el rival del club (mismo `club_id_externo` en los dos lados en
  federado, o un rival distinto en cada copia en liga y ADS). Dos copias que no
  cumplen eso (un partido del otro equipo contra un tercero) no son un derbi.
  En Partidos la deduplicación es **después** de filtrar: con «Equipo» elegido
  se ve el derbi desde ese equipo, y con «Todos» una sola fila (la de menor
  id). Un entrenador de uno solo de los equipos lo ve una vez, con el rival en
  negrita. `PartidoAdmin.derbiClave` lo rellenan `obtenerPartidosAdmin` y
  `obtenerDatosWebPublica` (un `datos.json` anterior no la trae: se ve como
  antes). Calendario, cuadrante, Deportista y Familia no cambian. Pendiente: la
  sincronización federada no distingue el equipo dentro de un grupo (filtra por
  club), así que en un derbi federado `es_local` sale `true` en las dos filas.
- Feature #758: si el intervalo tiene partidos pero los filtros los ocultan
  todos, el estado vacío dice "Demasiados filtros" / "No hay partidos con
  estos filtros." con el botón "Quitar filtros" (todos a "Todos", mismo
  intervalo). Sin partidos en el intervalo sigue "Sin partidos". Igual en
  Entrenador y en la web pública.
- Desde la feature #704 los partidos van en una lista por fecha ascendente,
  disputados y pendientes juntos. Ya no hay tabla ni orden por cabeceras
  (#696).
  - Cada fila muestra la fecha, el equipo y el grupo de competición
    (`etiquetaCompeticion`, o el texto libre `partidos.competicion` si no
    tiene competición enlazada), y los dos equipos con escudo en orden
    local–visitante.
  - Si está pendiente muestra hora y lugar; si está finalizado, el
    marcador y los parciales. Siempre muestra el estado.
  - A la derecha, la clasificación de un equipo: el filtrado o, con "Todos",
    el que se elija en su selector.
- Feature #636: el intervalo, el selector `‹ Hoy ›` y los filtros van en
  una sola barra (`FilterBar` con `inicio`): en escritorio ancho, todo en
  una línea; si no cabe, se reparte en varias. Cambiar el entrenador
  asignado se hace en «Gestionar partido» (feature #755).
- Feature #741: en móvil (`<768px`), en vez de esa barra, una barra plegada
  "Filtros (n)" (n = filtros distintos de "Todos") y el contador debajo. Al
  pulsarla se abre un panel modal arriba con Periodo, Semana/Mes (o
  Temporada), Equipo, Jornada, Sede (y Entrenador en Admin), "Limpiar
  filtros" (vuelve al mes actual, feature #758) y "Aplicar". Los cambios no se aplican hasta "Aplicar"; cerrar
  los descarta. Igual en Entrenador y en la web pública (mismo
  `PartidosExplorer`, `components/partidos/FiltrosPartidosMovil.tsx`).
  Feature #810: el periodo y su navegación salen del panel. Bajo la barra,
  el selector de periodo hace de rótulo («Semana ▾», con «Hoy» a la
  derecha) y debajo el campo `‹ semana/mes/Jornada N ›` (o «Temporada X»),
  que navegan al momento sin abrir el panel. El panel solo tiene filtros
  (n cuenta solo filtros) y «Limpiar filtros» ya no cambia el periodo; sin
  temporada activa no hay barra.
  Los detalles de un partido (disputado o pendiente) llevan además una `X`
  de cerrar en la esquina superior derecha, en móvil y escritorio, en
  todas las pantallas que los abren.
- Detalle del partido igual que en "Hoy en el club" (#615). "Actualizar
  resultado" (`RefreshCw`) con la misma Server Action que allí (#620):
  partido ya empezado (de hoy o de un día anterior, p. ej. jugado el fin de
  semana y aún sin resultado), ni finalizado ni cancelado, y de competición
  sincronizada con una federación. Siguen la espera de 5 minutos por
  competición y el bloqueo de temporada cerrada. El criterio vive en
  `lib/partidos/puedeActualizarResultadoPartido.ts`, compartido con
  `BloqueHoyEnElClub`.
- Datos: `lib/partidos/obtenerPartidosAdmin.ts` (sobre
  `obtenerPartidosCalendarioPorIds`, la misma consulta del calendario de
  Deportista). El intervalo lo calcula `lib/partidos/intervaloPartidos.ts`.
  La pantalla está en `app/admin/partidos/page.tsx`. Desde la feature
  #704, el explorador vive en `components/partidos/PartidosExplorer.tsx`,
  compartido con Entrenador.

---

### Lugar de los partidos de local (feature #634)

En todas las ventanas que muestran el lugar de un partido (Próximo partido,
calendario y detalles de Deportista/Entrenador, Hoy y Próximos partidos del
Entrenador, `/entrenador/partido`, cuadrantes, Resumen, Partidos de
Administración y de la temporada), un partido de local se ve como
"Local · <pabellón> · <cancha>". Si no tiene cancha asignada (partido
sincronizado), "Local · <pabellón y dirección del proveedor>": FMVB, RFEVB y
CSV guardan ya el pabellón del feed en `partidos.lugar` también de local, y
"Ver en Google Maps" usa ese texto. Sin ningún dato, "Local". Los
visitantes muestran su lugar como antes, y ahora también en "Hoy en el
club". El texto y el enlace salen de `lib/partidos/lugarPartido.ts`. Los
partidos ya sincronizados se corrigen en la siguiente sincronización.

### Los partidos en pabellones del club ocupan cancha (feature #841)

Todo partido local que se juega en un pabellón del club ocupa cancha, venga
de la federación, de una liga o de un alta manual. Un partido de visitante,
o uno en un pabellón ajeno, no ocupa nada del club.

- **Por defecto, el pabellón completo** (todas sus canchas): un partido usa
  la pista entera aunque para entrenar se divida. Al crear o editar un
  partido (Partidos › «Nuevo partido» / «Gestionar partido») se elige el
  pabellón y, si tiene varias canchas, «Pabellón completo» o «Solo algunas
  canchas» (se marcan; poco frecuente).
- **Sincronización:** el `lugar` del proveedor se casa con un pabellón del
  club (por nombre o dirección, sin tildes ni signos; si casan varios gana el
  más largo y un empate no elige ninguno). Si no casa, el partido no ocupa
  nada: no se inventa. Cada sincronización reprocesa también los partidos ya
  cargados. Una elección manual de canchas (o guardar un partido cambiando
  dónde juega) no se pisa; guardarlo sin cambiar su ocupación (p. ej. solo
  el entrenador) no lo marca como manual.
- **Cuadrantes:** el filtro por pabellón muestra el partido si ocupa alguna
  de sus canchas, y el de cancha si ocupa esa; el partido se ve como
  «Local · <pabellón>» (con cancha si es una sola).
- **Conflictos:** `comprobar_conflicto_horario` cuenta estos partidos como
  ocupación de cancha — choques con entrenamientos y otros partidos; el
  aviso al crear un partido comprueba cada una de sus canchas.
- Un pabellón con partidos asignados no se puede borrar (como ya pasaba con
  los que tienen una cancha asignada). Se mantiene el «Local · <lugar del
  proveedor>» para el partido que no casa con ningún pabellón.

Datos: `eventos.pabellon_id` (pabellón completo), `evento_canchas` (varias
canchas) y `partidos.canchas_manual`; ver `docs/DATABASE.md`.

### Acta del partido (feature #860)

Un partido finalizado de un organizador que ofrece acta lleva un enlace al
acta en la web del organizador, que se abre en una pestaña nueva:

- **Dónde.** En la fila de resultado — «Acta» (`EnlaceActa`, icono
  `FileText`) en `FilaPartidoModulo` (Partidos de Administración,
  Entrenador y web pública), en las filas de `CalendarioPartidosCard` /
  `DetalleCalendarioPartidosModal` (Deportista, Familia, Entrenador) y en
  «Hoy en el club» — y en el detalle del partido jugado — «Ver acta» bajo el
  marcador (`DetallePartidoJugadoModal`). Al ser un enlace, va al lado del
  botón de la fila, nunca dentro. La fila de un partido visitante en «Hoy» del
  Entrenador no lo lleva (toda la tarjeta es un botón); sí su detalle.
- **Cuándo.** Solo partidos `finalizado` con acta guardada
  (`partidos.acta_url`) y de un organizador con
  `proveedores_competicion.ofrece_acta`. Un partido con acta irregular
  (feature #769) se guarda como no finalizado y no la tiene. Si el organizador
  deja de ofrecer acta, los enlaces ya guardados dejan de verse (la consulta y
  `web_publica_partidos` los filtran).
- **«Ofrece acta».** Es del organizador, no de la temporada: sin marcar por
  defecto, marcado en la Federación Madrileña (FMVB) y no en la RFEVB. Se
  edita con un `Interruptor` en el bloque «Organizadores» de la
  configuración de la temporada (en modo «Editar», actúa al momento; Server
  Action `actualizarOfreceActaOrganizador`) y solo aparece en los
  organizadores cuyo adaptador sabe obtener actas
  (`CompetitionProvider.obtenerActa`, hoy solo FMVB).
- **Obtención (FMVB).** La sincronización pide `competiciones/getPartido`
  (`partidoId` = `partidos.external_id`) de cada finalizado sin acta y
  guarda el `href` de `imagenActa` (acta electrónica,
  `Public/ResumenPartido.aspx?Id=…`, o acta de imagen,
  `api/ImagenActa/imagenActaPartido?Id=…`) en `partidos.acta_url`
  (`lib/competiciones/actasPartidos.ts`). Solo se acepta http(s) del mismo
  servidor que la API. Un fallo al pedir un acta no falla la sincronización:
  se reintenta en la siguiente, que también completa los finalizados
  anteriores. No se guarda en un resultado puesto a mano.

### Jornada, partidos jugados y calendario (feature #807)

En Partidos de Administración, de Entrenador y de la web pública (mismo
`PartidosExplorer`):

- **Periodo Jornada.** El desplegable Periodo es Jornada · Semana · Mes ·
  Temporada. Con Jornada se cargan los partidos de la temporada activa y el
  campo `‹ Jornada N ›` (con «Hoy») recorre las jornadas que tienen algún
  partido con los filtros Equipo/Sede/Entrenador (la jornada N de todas las
  competiciones a la vez). Se entra en la jornada del próximo partido
  pendiente (ni finalizado ni cancelado, desde hoy); si ya no queda
  ninguno, en la última. Las flechas no recargan: la jornada vista va en
  `?jornada=`. El desplegable Jornada desaparece y, al volver a otro
  periodo, reaparece en «Todas». En móvil, lo mismo en el panel «Filtros».
- **Periodo recordado.** El último periodo elegido se guarda en la cookie
  `partidos_intervalo` de ese navegador (un año): la app la lee en el
  servidor al entrar sin `?intervalo=` y la web pública en el navegador.
  Sin cookie, Mes.
- **Jornada en cada fila**: `EQUIPO · Jornada N · competición`.
- **«Ocultar partidos jugados»**: casilla en la cabecera de la lista,
  marcada al entrar, que oculta los finalizados (aplazados, cancelados y
  pendientes de resultado siguen). Desmarcada queda en la URL
  (`?jugados=mostrar`) mientras se navega. Si solo quedan jugados, el
  estado vacío «Sin partidos pendientes» con «Mostrar jugados».
- **Guardar en calendario** (`GuardarEnCalendario`): en cada fila de un
  partido que aún no ha empezado, no cancelado y con fecha confirmada
  (`CalendarPlus`, en el hueco de «Actualizar resultado»), en su detalle
  (Admin y web pública) y en `/entrenador/partido/[id]`. Pregunta en cuál:
  Google Calendar y Outlook (outlook.com / Microsoft 365) abren su
  pantalla de nuevo evento con los datos; Apple Calendar descarga un
  `.ics`. Evento «Voleibol: Local vs Visitante» (el deporte, para
  distinguirlo de otros eventos deportivos), 2 horas, instalación y
  dirección y, en la descripción, nombre del club, competición y jornada
  (`lib/partidos/eventoCalendario.ts`; el club llega por la prop
  `nombreClub` desde cada página).

### Información adicional del partido (feature #799)

En la app (las cuatro áreas) y en la web pública:

- **Posición al comenzar el partido.** Cada sincronización de una
  competición guarda en sus partidos que aún no han empezado la posición de
  nuestro equipo y la del rival (`partidos.posicion_propia`/
  `posicion_rival`); al empezar quedan fijas. Solo si ya se ha disputado al
  menos una jornada. Se ve como «3º» junto al escudo en las filas de
  Partidos (Admin, Entrenador y web pública, en una casilla fija para que
  quede alineada), «3º en la tabla» bajo cada equipo en los detalles de
  partido, y «Equipo (3º) vs Rival (5º)» en Hoy en el club, Hoy del
  Entrenador, Próximo partido, Próximos partidos (Resumen y Entrenador),
  Últimos resultados y calendarios de Deportista/Familia. Partidos manuales
  y jugados antes de la #799: sin posición.
- **Análisis del rival.** En el detalle de un partido de una competición
  sincronizada, el escudo y el nombre del rival abren «Análisis de
  {rival}» (`AnalisisRivalModal`, encima del detalle): balance (posición,
  puntos, victorias/PJ y %, sets y puntos a favor/en contra) y contundencia
  (3-0/3-1, 3-2, 2-3, 0-3/1-3) frente a los de nuestro equipo, una
  valoración orientativa («más fuerte / parejo / asequible», ±15 puntos de
  % de victorias; si alguno de los dos ha jugado menos de 5 partidos,
  avisa de que hay pocos datos y la estimación puede no ser acertada) y los
  enfrentamientos previos en la competición y, desde la feature #868, el
  desplegable «Detalle de resultados del rival (N)» con todos sus partidos de la
  competición (ver más abajo).
  En la app lo carga `obtenerAnalisisRivalAction` (`lib/actions/`), que
  cada layout pasa a `ProveedorAnalisisRival`; en la web pública se calcula
  sobre `datos.json` (`lib/webPublica/analisisRivalWebPublica.ts`), sin
  la valoración ni su aviso de pocos datos — solo los datos comparativos:
  la web es abierta y no califica a los rivales (bugfix #805). Regla
  común: `lib/partidos/analisisRival.ts`.
- **Información del equipo (feature #1066).** En la lista de partidos y en
  su detalle, el nombre de NUESTRO equipo también es pulsable. En la app abre
  un modal (`InformacionEquipoModal`, vía `ModalEquipo`) con la información
  básica y la evolución mínima de su competición vigente: posición y puntos,
  ganados/jugados, % de victorias, sets, racha, los gráficos de puntos y
  posición por jornada y los últimos 5 resultados; carga el equipo con
  `obtenerInformacionEquipoAction` (`lib/actions/`, cualquier sesión), que
  cada layout pasa a `ProveedorAnalisisRival` (`cargarEquipo`). El enlace
  «Ver evolución completa» del modal lleva a la información completa según el
  área (`rutaEquipo` de `LayoutArea`): `/admin/equipo/[equipoId]` (resuelve
  la temporada y redirige a la pestaña Evolución de la ficha del equipo), y
  `/entrenador/equipo/[equipoId]`, `/deportista/equipo/[equipoId]` y
  `/familia/equipo/[equipoId]` (`PantallaEquipoLectura`, solo lectura, datos
  de competición). La web pública no tiene esa página: el nombre abre un modal
  con los últimos 5 resultados del equipo (`UltimosResultadosEquipoModal`,
  sobre `datos.json`), y nada más. El rival conserva su análisis.
  `SeccionInformacionEquipo` muestra, por competición del equipo (selector
  si tiene varias, la vigente primero): **Resumen** (posición, puntos,
  ganados/jugados, % de victorias, sets y puntos a favor/en contra con su
  diferencia, racha de los últimos 5 V/D), **Evolución por jornada**
  (puntos acumulados y posición tras cada jornada, dos gráficos SVG
  `GraficoEvolucion`), **Resultados** (todos los disputados),
  **Local frente a visitante** y **Próximos partidos**. La evolución se
  rehace con todos los partidos de la competición (`partidos_competicion`)
  y la puntuación 3/2/1/0 de `lib/ligas/clasificacion.ts`: la posición es
  orientativa y, si los puntos finales no coinciden con la clasificación
  oficial, se avisa. Cálculo puro en `lib/equipos/informacionEquipo.ts`,
  lectura en `lib/equipos/obtenerInformacionEquipo.ts`. Sin competición
  enlazada o sin datos, `EmptyState`. Sin migraciones. Todavía no hay
  estadísticas de jugadoras (tiempo de juego, rotaciones): no se capturan
  alineaciones; la sección está organizada en bloques para añadirlas.
- **Resultados del resto de la jornada y del rival (feature #868).** Cada
  sincronización de una competición de FMVB o RFEVB guarda **todos** los
  partidos del grupo (`partidos_competicion`, local y visitante tal cual
  los da el organizador; un finalizado sin ganador se guarda como no
  finalizado y sin marcador, como el acta irregular de la #769). Con ellos:
  - **Resultados de la jornada.** En el detalle de un partido jugado, bajo
    «Ver acta» (y, como «Resultados jornada», bajo «Acta» en las filas de
    Partidos, sin entrar en el detalle), «Resultados de la jornada» abre una modal con el resto de
    encuentros de esa jornada (nuestro partido no sale): escudos, marcador
    en sets y parciales; los no disputados, «vs» sin hora ni resultado.
    Se actualiza en cada sincronización. Solo con competición sincronizada
    y jornada.
  - **Equipo que descansa (feature #870).** Si el rival es «DESCANSA»
    (jornada con número impar de equipos), la fila de Partidos muestra
    «Descansa esta jornada» en lugar del enfrentamiento, sin hora, lugar,
    estado ni detalle, y «Resultados jornada» cuando todos los demás
    encuentros de la jornada están finalizados (`jornadaTerminada`,
    `obtenerPartidosAdmin`). En la modal de resultados ese encuentro sale
    como «<equipo> · Descansa» y los nombres se recortan con «…»
    (`TextoRecortado`). El rival es «DESCANSA…» (cualquier nombre que
    empiece por esa palabra, `esEquipoDescanso`) y se trata igual en todas
    partes donde se muestra un partido: listas compactas
    (`textoEnfrentamiento`), cuadrantes, «Hoy», Mi semana, detalle de un
    día, resultados, operaciones e incidencias (`textoContraRival`) y los
    dos detalles de partido (sin escudo de rival, mapa ni «Guardar en
    calendario»).
  - **Detalle de resultados del rival.** En «Análisis de {rival}», tras
    Contundencia, desplegable «Detalle de resultados del rival (N)» (también
    accesible desde las filas de Partidos: el nombre del rival es un enlace al
    análisis) con sus partidos jugados jornada a jornada
    («J03 · Pierde 2-3 ante Equipo Z», con parciales), incluidos los jugados
    contra nuestro equipo. Solo cuentan los anteriores al inicio del
    partido: una vez empezado, no cambia (`lib/partidos/resultadosCompeticion.ts`).
  En la app los cargan `obtenerAnalisisRivalAction` y
  `obtenerResultadosJornadaAction` (`lib/actions/analisisRival.ts`, que cada
  layout pasa a `ProveedorAnalisisRival`); en la web pública se calculan
  sobre `datos.json` (`partidosCompeticion`, opcional: un fichero anterior
  no los trae y los bloques no se muestran). Un resultado puesto a mano en
  nuestro partido (`resultado_manual`) no se refleja en estas listas, que
  son las del organizador.
- **Resultado manual.** «Gestionar partido» lleva un bloque «Resultado» en
  partidos ya empezados: sets obligatorios (validados con los sets por
  partido de la competición) y puntos por set opcionales
  (`lib/partidos/resultadoManual.ts`); «Guardar resultado» lo finaliza y
  «Quitar resultado» lo devuelve a «Confirmado». En un partido
  sincronizado queda marcado (`partidos.resultado_manual`): ninguna
  sincronización (cron, «Actualizar todo», «Sincronizar ahora») le toca
  estado, marcador, acta ni puntos, ni siquiera cuando la federación
  publica un marcador que parece válido (el acta puede ser la errónea que
  motivó la corrección; feature #1022). Solo lo libera «Actualizar
  resultado» de ese partido en Partidos, tras confirmar: descarta el
  marcador manual y aplica lo que publique la federación, y desde
  entonces es un partido más. Fecha, hora, lugar y rival sí se siguen
  sincronizando. Se ve «Resultado manual» en la fila y el
  detalle, y «· manual» en las listas compactas. La clasificación de esa
  competición lleva asterisco en nuestro equipo y en el rival, con la nota
  «* Falta sumar al menos un resultado añadido manualmente.».

---

## Competiciones (administración)

**Estado:** Implementado (issue #359, Fase A del análisis #356) — modelo de
datos en #357, `CompetitionService`/adaptadores en #358, `FMVBAdapter` (con
acceso real a la API de la Federación Madrileña de Voleibol) en #360, y
`RFEVBAdapter` (con acceso real a la API de la Real Federación Española de
Voleibol, `rfevb.fontventa.com` — mismo backend/forma de payload que FMVB)
en #505: segundo proveedor real, con la misma peculiaridad de que RFEVB no
tiene endpoint para descubrir en qué grupos participa el club, así que
`listCompetitions()` se alimenta de los ids de grupo de la temporada
(Temporadas › Organizadores desde la #750/#751; antes la variable
`RFEVB_GRUPOS_IDS`) en vez de `getEquiposByClubDeVoley`.
Cierre de temporada con histórico inmutable en #361 (ver sección
"Temporadas" más arriba) — oculta "Sincronizar ahora" para las competiciones
de una temporada cerrada. Clasificación visible para Entrenador/Deportista/
Familia en #363 (cierra el análisis #356) — ver sección "Clasificación
(Entrenador/Deportista/Familia)" más abajo.

Listado de competiciones de una temporada
(`/admin/temporadas/[id]/competiciones`, `CompeticionesExplorer`, feature
#754; antes la sección `CompeticionesDeTemporada` dentro de
`/admin/temporadas/[id]`, issue #359) — sin entrada de menú propia, una
competición cuelga siempre de un equipo de esa temporada. Se llega desde el
bloque «Competiciones de la temporada», desde la competición de un equipo
en el listado de equipos (`?equipo=`) y desde «Ver competiciones» de un
organizador que no se puede deshabilitar (`?organizador=`):

- Listado (`DataTable`/`DataCard`) de las competiciones enlazadas, con
  buscador (competición o equipo), filtros por equipo, organizador y
  estado (`FilterBar`, iniciales desde la URL: `?equipo=`, `?organizador=`,
  `?estado=`) y `StatusBadge` de `estado_sync`
  (pendiente/sincronizado/error); las que fallan muestran debajo el motivo
  (`ultimo_error` sin URLs y recortado, `mensajeErrorSincronizacion`)
- Alta (`FormularioCompeticion`, en un `Modal`; `?nuevo=1` la abre al
  entrar): equipo + organizador habilitado en la temporada
  (`temporada_organizadores`, #750, y `proveedores_competicion.activo`;
  desde la #754 también lo exige `crearCompeticion` en el servidor, y
  `actualizarCompeticion` si cambia el organizador); si el proveedor tiene catálogo (todos
  salvo "Manual"), selector sobre `catalogo_competiciones_proveedor` con
  acción "Actualizar catálogo" (`CompetitionService.actualizarCatalogo()`);
  si es "Manual", los mismos campos (categoría/género/división/grupo) en
  texto libre — `competiciones.external_id` (`NOT NULL`) se genera
  sintético (`manual-<uuid>`) para este caso, sin catálogo real que lo
  provea
- Selector del catálogo en dos niveles (issue #501): si el catálogo del
  proveedor distingue tipo de competición (`tipo_competicion`, FMVB —
  "Federadas"/"Copa CAM"/"Copa Federación"/...), primero hay que elegir el
  tipo y el desplegable de competición se filtra a ese tipo, igual que la
  propia intranet de FMVB. `FMVBAdapter.listCompetitions()` sigue trayendo
  solo grupos en los que participa algún equipo del club (issue #360, vía
  `getEquiposByClubDeVoley`) — nunca el catálogo completo de la federación —,
  y captura el tipo de cada uno de `getDatosGrupoCompeticion` (ya lo
  devuelve esa respuesta, sin llamada aparte a `getTiposCompeticion`). Cae
  al único desplegable de siempre si el catálogo no distingue tipos
  (Manual, o caché de un proveedor con tipos sin refrescar todavía)
- `tipo_competicion` antepuesto (issue #513) allí donde se muestra la
  etiqueta de una competición ya enlazada — columna "Competición" del
  listado, detalle y confirmación de borrado (`etiquetaCompeticion()`,
  reutilizada por los tres) — y en cada opción del desplegable de
  competición del catálogo al crear/editar (`FormularioCompeticion`), para
  que dos competiciones de tipos distintos con la misma
  categoría/género/división/grupo (o con el mismo `nombre` puesto a mano)
  sigan siendo distinguibles
- Exploración del catálogo completo de la federación (issue #524), tras el
  enlace "¿No aparece tu competición? Buscar en toda la federación" bajo el
  selector de catálogo: vía de escape para cuando la relación
  equipo↔club↔grupo del proveedor (`getEquiposByClubDeVoley` en FMVB,
  los ids de grupo de la temporada en RFEVB) no trae una competición en la que el club sí
  participa de verdad. `ExploradorCatalogoCompleto` reproduce en cascada el
  mismo selector Tipo → Competición → División → Fase → Grupo del propio
  buscador público de la federación (fmvoley.com/clasificaciones-y-resultados) —
  el admin solo elige de listas cortas, sin escribir ni conocer ningún id; cada
  nivel se pide con `explorarCatalogoAction()` →
  `CompetitionProvider.listarTiposCatalogo()`/`listarCompeticionesDeTipo()`/
  `listarDivisionesDeCompeticion()`/`listarFasesDeDivision()`/`listarGruposDeFase()`
  (implementados por `FMVBAdapter`/`RFEVBAdapter` sobre
  `getTiposCompeticion`/`getCompeticiones`/`getCompeticionesTemporada`/
  `getFasesCompeticion`/`getGruposCompeticion`; sin implementar en
  `ManualAdapter`/`CSVAdapter`, sin catálogo). Deliberadamente nunca carga el
  catálogo entero de golpe: comprobado contra la API real de FMVB, un solo
  tipo de competición ("Federadas") ya son ~275 grupos en 167 llamadas
  encadenadas. Al elegir el grupo final, `buscarCompeticionPorIdAction()` →
  `CompetitionService.buscarCompeticionPorId()` lo resuelve con
  `CompetitionProvider.buscarPorId()` (mismo endpoint `getDatosGrupoCompeticion`
  que ya usa `listCompetitions()` por grupo) y lo añade a
  `catalogo_competiciones_proveedor` con el mismo upsert que "Actualizar
  catálogo" — tras refrescar, el desplegable normal ya la ofrece y queda
  preseleccionada
- Botón "Sincronizar ahora" por fila (`RefreshCw`; oculto para proveedor
  manual y en una temporada cerrada) — `CompetitionService.sincronizarCompeticion()`,
  refresca `estado_sync`/`ultima_sincronizacion_en`/`ultimo_error`; el
  resultado (o el error) se muestra sobre la tabla
- "Actualizar catálogo" (dentro del formulario, por organizador) solo
  refresca la lista de competiciones que ofrece el organizador; desde la
  #754 se rechaza también en el servidor en una temporada cerrada
- Botón "Actualizar todo" (issue #494, épica #486; oculto si la temporada
  está cerrada o si ninguna competición tiene proveedor no manual) —
  sincroniza de una vez todas las competiciones no manuales de esta
  temporada. `sincronizarTemporadaAction()` comprueba `es_admin()`/temporada
  abierta una sola vez y delega en
  `sincronizarCompeticionesDeTemporada()` (`lib/competiciones/sincronizarCompeticionesActivas.ts`),
  que reutiliza el mismo bucle de sincronización sin sesión ya construido
  para el cron de la issue #491 (`CompetitionService.sincronizarSinSesion()`),
  filtrado por `temporada_id` en vez de por "todas las temporadas abiertas".
  Un fallo al sincronizar una competición no impide sincronizar el resto —
  el resumen ("N competiciones actualizadas" o "N revisadas, M con error",
  con la pista de filtrar por «Error») se muestra tras terminar
- Cada sincronización también recalcula y aplica `partidos.estado` a partir
  de `ResultadoDTO.estado` (issue #391): `FMVBAdapter` deriva
  `pendiente_programacion`/`confirmado`/`finalizado`/`aplazado` de los
  campos `hora`/`finalizado`/`esAplazado` de la API de FMVB;
  `CSVAdapter`/`ManualAdapter` solo distinguen `finalizado`. No hay backfill
  de partidos ya cargados: su estado se corrige en la siguiente
  sincronización
- Modalidad, sets por partido y fecha de fin (feature #764,
  `lib/competiciones/reglasCompeticion.ts`): en el alta y la edición
  (`FormularioCompeticion`), «Modalidad» (pista/playa), «Sets por partido»
  (pista a 5 por defecto o a 3; playa a 3; ambas «Sin número fijo
  (amistosos)») y «Fecha de fin» opcional. Con partidos finalizados el
  enlace sigue sin poder editarse (#489), pero «Editar» abre solo esos
  tres campos (`actualizarReglasCompeticion`). La fecha de fin es
  inclusiva: desde el día siguiente la competición está «Terminada»
  (badge en el detalle y el bloque de la temporada, «Terminada el …» en el
  listado) y no se sincroniza por ninguna vía — cron, «Actualizar todo»,
  «Sincronizar ahora», «Actualizar resultado» de un partido (oculto en Hoy
  y Partidos) ni la sincronización tras editar el enlace —; se comprueba en
  `CompetitionService` sin tocar `estado_sync` ni el historial. Para
  reabrirla basta con quitar o retrasar la fecha
- Borrado desde el listado (feature #764): `Trash2` en cada fila de
  `CompeticionesExplorer` (no en temporada cerrada) que abre el detalle
  directamente en la confirmación de borrado (`borrarCompeticion`, #490)
- Acta irregular (feature #769, `lib/competiciones/actaIrregular.ts`): un
  resultado `finalizado` en el que ningún equipo llega a los sets
  necesarios — 3 a 5 sets, 2 a 3 sets, según `competiciones.sets_por_partido`
  desde la feature #764; sin número fijo no se valida — (visto en
  FMVB: `finalizado` con 0-0) se guarda como `confirmado` y sin marcador
  (borra el que hubiera), así que conserva el icono de actualizar
  resultado; la siguiente sincronización lo finaliza cuando el organizador
  corrige el acta. Regla común a todos los organizadores, en
  `CompetitionService`; solo se aplica si el proveedor da los sets
  (CSV/manual no). Genera la alerta "Acta irregular" en Operaciones (ver
  "Operaciones")
- Actualización automática del resultado (feature #601,
  `lib/competiciones/actualizarPartidosJugados.ts`, `POST
  /api/actualizar-partidos-jugados` con `CRON_SECRET`): tras cada partido
  sincronizado (de proveedor real y activo, temporada abierta, competición
  vigente, con hora programada y ni finalizado, ni cancelado ni aplazado;
  no las de Clupik, que se sincronizan una vez al día),
  sincroniza su competición a los 120, 150 y 180 minutos de empezar mientras
  siga sin finalizar. Cada intento cuenta como hecho si la competición ya
  se sincronizó después por cualquier vía (también «Actualizar resultado»);
  con el cron retrasado solo se lanza el último intento vencido, y una vez
  por competición. Más de 24 horas después de empezar ya no se reintenta
  solo. Si tras el intento de los 180 minutos sigue sin finalizar, alerta
  "Partido sin resultado" en Operaciones (ver "Operaciones"). Lo lanza
  cron-job.org cada 10 minutos, sábados y domingos de 10:00 a 23:00
- Temporada completa desde el principio (feature #689): FMVB publica todas
  las jornadas pero deja sin hora (`0:00`) ni pabellón las que faltan más de
  ~2 semanas, con la fecha de referencia de la jornada. Antes
  `FMVBAdapter.getFixtures` las descartaba y solo se veían 2-3 jornadas;
  ahora se cargan con `partidos.fecha_por_confirmar = true`
  (`FixtureDTO.fechaPorConfirmar`; mismo criterio en `RFEVBAdapter`, que en
  la práctica programa toda la temporada) y la sincronización que las
  programa les pone fecha, hora y lugar y quita la marca. En las listas de
  partidos (Admin › Partidos y de la temporada, `/entrenador/partido` y su
  detalle, Próximo partido, calendario y próximos partidos de Deportista y
  Entrenador, Próximos partidos del Resumen) se muestran con la fecha de su
  jornada (desde la feature #743; antes, la caja de fecha en "—") y "Fecha
  y hora por confirmar" en lugar de la hora
  (`lib/partidos/fechaPorConfirmar.ts`), ordenados por esa fecha; en las vistas por día u hora (cuadrantes, "Hoy en el
  club", Hoy y Asistencia del Entrenador, Mi semana, Esta semana y, desde
  la feature #694, el Calendario semanal de Deportista/Familia) no
  aparecen hasta tener fecha real. No cuentan para los solapes de
  entrenador (feature #587)
- Cada sincronización también borra los partidos `origen = 'sincronizado'`
  de esa competición cuyo `external_id` ya no aparece en la respuesta del
  proveedor (issue #483): cuando FMVB reprograma o corrige un
  enfrentamiento asignándole un `external_id` nuevo, la fila antigua
  quedaba huérfana para siempre (duplicado con rival/estado obsoletos) —
  ninguna resincronización posterior la tocaba. El conjunto "vigente" es la
  unión de `fixtures`+`resultados` (`CSVAdapter` solo pone en `resultados`
  los partidos jugados); se omite el borrado si esa unión sale vacía, para
  no arrasar lo ya sincronizado ante un fallo transitorio del proveedor
- Detalle de una competición (`ModalCompeticion`, desde la fila del
  listado o desde «Últimas competiciones configuradas»; formato de los
  detalles de partido desde la #754): organizador, estado, equipo, última
  sincronización, último error en un aviso (sin URLs) y su Clasificación
  (`TablaClasificacionCompacta`, con escudos y el equipo propio resaltado),
  que se pide al abrir (`obtenerClasificacionCompeticionAction`). Si la
  competición agrupa varios equipos del club, un selector «Equipo» elige a
  cuál se aplican las acciones y de cuál se ve la clasificación. En una
  temporada cerrada, solo consulta
- Errores de crear/editar/borrar: los de Postgres ya no se muestran
  crudos (nombres de tablas o restricciones); se registran en el servidor
  y el administrador ve un mensaje genérico (#754)
- Edición (issue #489, épica #486): botón "Editar" en `ModalCompeticion`
  (único punto de entrada, sin icono aparte por fila) que sustituye el
  detalle por `FormularioCompeticion` en modo edición — mismo formulario del
  alta, pero con el equipo fijo/deshabilitado (cambiarlo equivale a borrar y
  crear otro enlace, issue #490) y sin preseleccionar ninguna entrada del
  catálogo aunque el proveedor no cambie: se obliga a reelegirla. Bloqueada
  (botón deshabilitado + aviso) si ya existe algún `partidos.estado =
  'finalizado'` bajo esa competición — en ese caso solo queda borrarla
  (#490). Si el proveedor o el `external_id` resultan distintos a los que
  tenía, `actualizarCompeticion()` dispara
  `CompetitionService.sincronizarCompeticion()` justo después de guardar: los
  partidos ya sincronizados con el vínculo anterior se limpian solos ahí
  (mismo mecanismo del #483 para partidos obsoletos)
- Borrado (issue #490, épica #486): botón "Borrar" en `ModalCompeticion`
  (mismo único punto de entrada que "Editar"), con confirmación explícita
  que sustituye el detalle por un aviso dentro del propio modal —
  `borrarCompeticion()` borra explícitamente en código sus `eventos`/
  `partidos` asociados (jugados o no, sin filtro por `estado` ni por
  `origen`), ya que `partidos.competicion_id` es `ON DELETE SET NULL` y no
  cascadea solo; al borrar `eventos` cascadean también `incidencias`,
  `operaciones`, `asistencias_evento` y `sesiones` de esos partidos.
  `clasificaciones` y `historial_sincronizaciones_competicion` sí cascadean
  solos por FK al borrar la fila de `competiciones`. Bloqueado si la
  temporada está cerrada, mismo criterio que el resto de escrituras
- `lib/competiciones/proveedores/construirAdaptador.ts` resuelve el
  `CompetitionProvider` a partir de `proveedores_competicion.adaptador`
  (`manual`, `fmvb`, `rfevb`, `liga`, `clupik`); `csv` lanza error
  explícito — sin proveedor `csv` sembrado ni flujo de subida desde esta
  pantalla todavía
- **ADS Sierra (Clupik)** (features #1062 y #1063, análisis #564): primer
  organizador que no es una federación. ADS Sierra publica en clupik.pro,
  sin API gratuita, y su web pone un reto anti-bots a todo lo que no es un
  navegador, así que la app no le pide nada: el admin guarda desde su
  navegador («Guardar como») la página de **Calendario** de todas las
  jornadas (dirección terminada en `/all`) y la de **Clasificación** de cada
  grupo y las sube, desde el panel de Supabase, al bucket privado `clupik`,
  en `<temporada>/<categoría>[/<fase>[/<grupo>]]/` (p. ej.
  `temporada-2026-27/cadete-femenino/1fase/grupo1/`; una categoría sin fases
  ni grupos, como una liga a ida y vuelta, lleva las páginas directamente en
  `temporada-2026-27/alevin-femenino/`). La temporada es el
  nombre de la de la app en minúsculas y con guiones; las carpetas de fases
  y grupos, solo minúsculas, números y guiones. El nombre de los ficheros no
  importa: cada página dice qué es por su dirección, y si hay varias del
  mismo tipo vale la última subida. `npm run clupik:subir -- <club>
  <carpeta>` (`scripts/clupik/`) sube de una vez la carpeta local de la
  temporada, tras comprobar cada grupo con las mismas reglas que la
  sincronización, avisa de los grupos sin enlazar y sincroniza
  (`docs/INSTALACION_CLUB.md` §«ADS Sierra: subir las páginas de Clupik»).
  - **Enlazar**, igual que una federación: «Actualizar catálogo» crea las
    carpetas de las diez categorías de ADS Sierra que falten (absoluto
    femenino y masculino, alevín femenino y mixto, benjamín mixto, cadete
    femenino y mixto, infantil femenino y mixto, juvenil femenino; la
    absoluta es `senior`) y trae una competición por carpeta con páginas
    (o de grupo): con fases y grupos («1fase» → «1ª Fase», «grupooro» →
    «Grupo Oro»), solo con fase (sin grupo) o, en una competición única, la
    propia categoría (sin fase ni grupo, que se configuran igual). Al elegir la
    competición del catálogo aparece «Vuestro equipo en el grupo», con los
    equipos de la clasificación subida (`equiposExternosAction`), y la
    competición pasa a 3 sets. Se guarda en `competiciones.equipo_externo`
    (`external_id` = la ruta de la carpeta sin la temporada: `<categoría>/<fase>/<grupo>`, `<categoría>/<fase>` o `<categoría>`); cambiarlo vuelve a
    sincronizar. Sin «Buscar en toda la federación»
  - **Sincronizar**: con el equipo propio, la clasificación da su nombre y
    con él se encuentran nuestros partidos. Trae partidos (hora UTC del
    atributo `data-sort`; el texto «GMT+1» no vale), resultados con sets y
    puntos por set, todos los partidos del grupo y la clasificación (puntos
    tal cual; sin desglose 3-0/3-1/3-2 ni puntos en contra). Sin escudos,
    actas ni pabellones del club. Las filas de «descansa» se descartan (con o
    sin enlace «Ver»), y un partido sin programar («9999-99-99» en Clupik)
    queda con la fecha de su jornada, por confirmar. Si
    falta una de las dos páginas, el calendario no es el de todas las
    jornadas, las dos no son del mismo grupo, se guardó la pantalla
    «Comprobando tu navegador» o el equipo no está en la clasificación, la
    sincronización falla con ese motivo. Se sincroniza con «Sincronizar
    ahora» y «Actualizar todo», y cada día a las 16:00 si está el cron; no
    en la diaria de las 03:15 ni tras cada partido
- Las 5 tablas del modelo de datos de Competiciones siguen en deny-all
  explícito para PostgREST (decisión confirmada al abordar esta issue): la
  única barrera real es el chequeo `es_admin()` en código
  (`competicionesCrudActions.ts` y sus hermanas `competicionesCatalogoActions.ts` y `competicionesSincronizacionActions.ts`), mismo criterio que el resto de la app desde
  la épica #120 — admin nunca opera sobre estas tablas vía PostgREST

---

## Clasificación (Entrenador/Deportista/Familia)

**Estado:** Implementado (issue #363, cierra el análisis #356) — cierra el
círculo de consumo de `clasificaciones`, hasta ahora solo visible para Admin
(`ModalCompeticion`, ver sección anterior). Solo lectura, sin acciones —
mismo criterio que el calendario de deportista (#328).

`lib/competiciones/obtenerClasificaciones.ts` resuelve las competiciones
enlazadas a una lista de `equipoIds` y su clasificación (mismas dos
consultas que hacía `/admin/temporadas/[id]` para `ModalCompeticion` hasta
la #754, que la pide por competición con `obtenerFilasClasificacion`) —
compartida por los tres roles, mismo patrón que
`lib/calendario/obtenerSemanaEntrenamientos.ts`. Las competiciones de cada
equipo salen en `sqlOrdenCompeticiones` (`lib/competiciones/reglasCompeticion.ts`,
bugfix #1030): la que termina más tarde primero (sin `fecha_fin`, antes que
todas) y, a igualdad, la más reciente, así que las vigentes van siempre
delante de las terminadas. `obtenerResultados` y la web pública
(`SQL_ORDEN_COMPETICIONES_WEB_PUBLICA` sobre `web_publica_clasificaciones`)
siguen el mismo orden. Las
vistas de un solo equipo (inicio de Deportista/Familia, clasificación del
entrenador, panel de la pestaña Partidos) muestran la primera, así que una
competición terminada nunca tapa la que está en curso.

Dos vistas de la misma tabla (`TablaClasificacionCompacta`, feature #742):
**compacta** (Pos · Equipo · Pts · PJ · PG · PP) en las tarjetas
Clasificación de los dashboards de Deportista y Entrenador y en la columna
derecha de Partidos; **expandida** (además G3 · G2 · P1 · P0 · SF · SC ·
PF · PC: ganados 3-0/3-1 y 3-2, perdidos 2-3 y 0-3/1-3, sets y puntos a
favor y en contra) en la pestaña Clasificación de Admin, la web pública,
el modal «Ver completa», el detalle de competición de Temporadas y
Familia. La expandida hace scroll horizontal solo en los números (Pos y
Equipo fijos) y lleva un enlace «Leyenda» que abre un `Modal` con el
significado de cada abreviatura. El desglose solo lo dan FMVB/RFEVB; sin
él, «—». En ambas, un nombre de equipo que no cabe y queda recortado con
«…» se lee entero en un popover al pasar el ratón o al tocarlo en el móvil
(`TextoRecortado`, feature #797); si cabe, no hay popover.

- **Entrenador**: columna derecha de `/entrenador/partido`
  (`PanelClasificacionPartidos`, desde la feature #704). Muestra la clasificación
  completa con escudos (`TablaClasificacionCompacta`) de un equipo cada vez.
  Admin tiene la misma columna en `/admin/partidos` y, además, la pestaña
  `/admin/partidos/clasificacion` con selección múltiple
  (`ListaClasificaciones`). En móvil (feature #743), la lista de equipos
  de esa pestaña se pliega en una barra "Equipos (n de m)" que abre un
  panel con "Aplicar", como los filtros de Partidos (#741); igual en la web
  pública.
- **Deportista**: `ClasificacionCard`/`DetalleClasificacionModal`
  (`components/deportista/`, issue #442/#467/#477/#516, ver más arriba) en
  el Dashboard — reemplazó al bloque "Posición" original de esta issue
  #363. Columnas Pos/Equipo/Pts/PJ desde el rediseño #442; la #518 añadió
  PG/PP tanto en la
  tarjeta como en el modal de detalle, y `Modal` ganó la opción de ancho
  `"lg"` para que la tabla ampliada quepa sin apretarse. La misma #518
  corrigió dos usos de `etiquetaCompeticion` que llevaban desde la #363 sin
  consultar `tipo_competicion` (`lib/competiciones/obtenerClasificaciones.ts`
  y `obtenerResultados.ts`) — la #513 ya anteponía el tipo en la etiqueta,
  pero ninguna de las dos consultas se lo pasaba, así que nunca se veía
  aquí — y añadió `jornada` a `PartidoResultado`: la pestaña "Resultados"
  del modal antepone "Jornada N · " a "vs"/"@ rival" cuando se conoce,
  mismo criterio que `CalendarioPartidosCard`/`DetalleCalendarioPartidosModal`
  (issue #488).
- **Familia**: la misma tarjeta `ClasificacionCard` que Deportista, en la
  pestaña de cada hijo de `/familia` (feature #1072).

Fila del equipo propio en negrita/`text-club` en los tres casos. Los tres
muestran siempre el bloque, con `EmptyState` compacto si no hay
clasificación todavía.

---

## Partidos (entrenador)

**Estado:** Implementado (issue #347, Fase 5 núcleo del análisis funcional
#239)

- `/entrenador/partido` (enlace "Partidos" desde "Más", icono `Swords` —
  mismo criterio que Incidencia/Solicitud: consulta puntual, no diaria):
  listado de los partidos del propio entrenador — asignados, los que lleva
  por reasignación y los de los equipos donde es segundo (feature #587) —
  con quién lo lleva, agrupados por fecha, ocultando por defecto los
  `finalizado`/`cancelado` ("Ver todos" los reincorpora)
- Feature #704 (épica #703, mockup
  `docs/mockups/matches/Partidos_Entrenador_Desktop.png`): la pantalla se
  rehace y sustituye al listado anterior. Es la misma vista general que
  Admin › Partidos (`PartidosExplorer`):
  - Semana / Mes / Temporada y `‹ Hoy ›`, con filtros Equipo, Jornada y
    Sede.
  - Todos los partidos en los que puede entrar (los de los equipos que
    entrena como principal o segundo, y los que tiene asignados o lleva
    por reasignación; `obtenerPartidosEntrenador`), disputados y
    pendientes juntos.
  - A la derecha, la clasificación de sus equipos de la temporada activa,
    de una en una (selector si tiene varios y Equipo está en "Todos"). No
    tiene pestañas.
  - Un partido disputado abre el detalle con el resultado. Uno pendiente
    abre `/entrenador/partido/[id]`.
- Los partidos de hoy se muestran también mezclados cronológicamente con los
  entrenamientos en `/entrenador` ("Hoy"), con el mismo `TrainingCard`,
  enlazando a `/entrenador/partido/[id]` en vez de a la sesión
- `/entrenador/partido/[id]`: desde la feature #587, la misma composición
  que el detalle de Deportista (`CabeceraDetallePartido`, extraída de
  `DetalleProximoPartidoModal`: fecha, escudos, "Ver en Google Maps",
  "Información del partido") más el estado, sin "¿Asistirás?"; debajo, quién
  lo lleva ("Entrenador principal: X" / "Sustituido por: X"), balones del
  club (`balones_entregados`/`todos_devueltos`/`balones_no_devueltos`) SOLO
  si `es_local = true` — un visitante no gestiona balones que no son del
  club — y tres acciones:
  - Reasignar (feature #587, `ArrowRight`): mismo diálogo y comportamiento
    que en los entrenamientos (`reasignar_partido()`), con "Deshacer
    reasignación"
  - Solicitar aplazamiento: `crearSolicitud()` (`lib/operaciones/`) con
    `partidoId` — inserta la operación con `partido_id` y mueve
    `partidos.estado` a `solicitud_aplazamiento` en la misma transacción;
    solo disponible desde `pendiente_programacion`/`confirmado`, y para los
    mismos entrenadores que pueden reasignarlo
  - Reportar incidencia: mismo enlace ya soportado desde la #332
    (`/entrenador/incidencia/nueva?partidoId=`)
- "Cómo llegar" (issue #534) en la cabecera de `/entrenador/sesion/[id]` y,
  como "Ver en Google Maps" desde la feature #587, de `/entrenador/partido/[id]`: enlace a Google Maps
  (`lib/mapas/enlaceComoLlegar.ts`, nueva pestaña; en móvil abre la app de
  Maps) con el mismo criterio que Deportista — como local, dirección del
  pabellón con su nombre de respaldo; como visitante, `partidos.direccion`
  con `lugar` de respaldo. Oculto si el evento está cancelado o no hay
  ninguna ubicación. "Próximos partidos" del dashboard de Entrenador ya lo
  ofrecía desde la #532 (`DetalleProximoPartidoModal`)
- Sin resultado/marcador/acta (fuera de alcance del análisis #291)
- Entrenador del partido (feature #587): por defecto el principal del
  equipo (alta manual — `ModalPartido`/`FormularioPartido` lo prellenan —,
  sincronización y migración de los existentes), y si cambia el principal
  sus partidos futuros sin reasignar pasan al nuevo. Pueden entrar,
  reasignarlo y pedir el aplazamiento el asignado, quien lo lleva, el
  principal y el segundo del equipo (y el admin); los balones solo los edita
  quien lo lleva (o el admin), y "Balones entregados" arranca con el total
  disponible del pabellón (`balones_disponibles_pabellon()`, cancha
  completa) hasta que alguien lo toque. Si dos partidos que lleva el mismo
  entrenador se solapan (franja de 2 h) en lugares distintos — desde la
  feature #756, dos partidos en el mismo pabellón (o con el mismo lugar de
  visitante) no cuentan: el entrenador ya está allí —, cada uno queda con una incidencia
  `conflicto_horario` (email a los admins) cuya descripción nombra al
  entrenador y da fecha y hora de ambos partidos (feature #617), y que se
  resuelve sola al desaparecer el solape — ver docs/DATABASE.md "Partidos (feature #587)".
  Varios entrenadores por partido / "Me encargo yo": feature #597
- Convocatoria (feature #546, opcional): en el dashboard, el detalle de un
  partido de "Próximos partidos" (también desde "Ver todas") tiene
  "Generar convocatoria"/"Editar convocatoria" para el entrenador principal
  o segundo del equipo. Despliega el roster activo con una casilla por
  deportista (la primera vez, marcadas las que ya confirmaron) y su
  respuesta. Al guardar, quien queda fuera pierde su respuesta de
  asistencia y ya no puede responder; no se puede anular, solo editar. La
  deportista/familia ve "En convocatoria" (verde) o "Fuera de convocatoria"
  (rojo) en la tarjeta "Próximo partido" y en el detalle, con la asistencia
  deshabilitada si está fuera. La asistencia del entrenador (resumen de hoy
  y detalle) cuenta solo a las convocadas. Sin notificaciones
- Convocatoria puntual de otros equipos (feature #630): en la lista de la
  convocatoria, "Buscar deportistas de otros equipos" muestra las
  convocables — alta activa en otro equipo de la misma temporada, mismo
  organizador (federado+nacional son una vía; ADS y adultos aparte),
  categoría estrictamente inferior (Benjamín < Alevín < Infantil < Cadete <
  Juvenil < Junior < Senior < Primera Nacional < Superliga 2 < Superliga 1),
  y mismo género (un partido mixto admite cualquiera; una deportista de
  equipo mixto solo va a partidos mixtos) — con su equipo y categoría y un
  aviso si su equipo tiene partido o entrenamiento a esa hora (no impide
  convocarla). El servidor rechaza a quien no cumple las reglas. No es una
  segunda alta: la convocada ve el partido en Inicio, Próximos partidos,
  Últimos resultados y Mi semana (Deportista y Familia; el Calendario solo
  muestra entrenamientos) y responde "¿Asistirás?", pero no entra en la
  plantilla, "Mi equipo", asistencia ni clasificación de ningún equipo. Sin
  aviso al entrenador habitual. Al desconvocarla desaparece el partido y su
  respuesta

---

## Web pública de partidos (feature #728)

Web sin usuario ni contraseña, de solo consulta, para que familias y
deportistas vean resultados, próximos partidos y clasificación sin entrar en
la app: `https://rotamos.github.io/<slug>/` (Collado Villalba:
`cv-collado-villalba`). GitHub Pages, gratuito; no indexada (`noindex`).
Favicon e icono de Apple: el escudo del club (feature #810), generados por
el script de datos (`favicon.png`, `apple-touch-icon.png`, con
`lib/iconoClub.ts`, la misma conversión que `/api/club/icono`) y enlazados
por `app/[club]/layout.publica.tsx`; sin escudo, el icono genérico.

### Incluye

- La misma vista que Administración › Partidos (`PartidosExplorer`,
  `modo="publico"`): Jornada (feature #807)/Semana/Mes (por defecto, feature #758)/Temporada con `‹ Hoy ›`, filtros
  Equipo/Jornada/Sede, todos los partidos de la temporada activa (federados
  y manuales, "Fecha y hora por confirmar" incluidos), detalle de solo
  lectura y clasificación a la derecha. Pestaña Clasificación como
  `/admin/partidos/clasificacion`. Sin filtro Entrenador ni "Actualizar
  resultado".
- Sin datos de personas: ni entrenador, ni convocatoria, ni asistencia, ni
  incidencias, ni balones.
- Primera visita: "¿Qué quieres consultar?" — todo el club o uno o varios
  equipos. Se recuerda en ese navegador; "Cambiar equipos" en la cabecera.
  Equipos que ya no existen (otra temporada) se ignoran; sin ninguno válido,
  vuelve a preguntar.
- Cabecera con nombre, escudo y colores del club (Ajustes › Identidad y
  Apariencia); escudos de equipos y rivales como en la app; "Actualizado el
  dd/mm/aaaa a las hh:mm" al pie y, debajo (feature #743), el logo de
  Rotamos (sin texto), enlazado a `mailto:rotamos.sin.falta@gmail.com`.
- Patrocinadores (bugfix #823): la misma franja de logotipos del pie de la
  app (feature #815), antes de "Actualizado el …", con los activos de
  Ajustes › Patrocinadores en su orden o, con «Orden aleatorio», barajados
  en cada carga de página; cada logotipo enlaza a su web salvo «Al pulsar
  el logotipo: Nada». Solo la franja: sin el botón «Patrocinadores» de la
  cabecera ni ningún dato de contacto (la web es abierta). Los logotipos se
  copian a la carpeta del club al regenerar; uno que no se pueda copiar
  deja fuera a ese patrocinador. Sin activos, no aparece ni la línea.
- Cuenta las visitas (feature #774) sin cookies ni datos personales: al
  cargar cada página (Partidos o Clasificación) avisa una vez a la app del
  club (`POST /api/visitas-web-publica`, solo con el slug y la página), que
  suma 1 al recuento del día (`visitas_web_publica`). No cuentan los
  rastreadores conocidos, las peticiones de otro origen ni un slug o página
  que no sean los del club; cambiar de equipos o de filtros no suma, recargar
  sí. Si el aviso falla, la web se ve igual. Admin lo consulta en Ajustes ›
  KPI; los recuentos de más de 12 meses se borran en la purga diaria.
- Se regenera (cron externo, con el `schedule` de GitHub de respaldo) cada hora
  de sábado 07:00 a domingo 23:00 y cada 12 horas el resto de la semana: un cambio en la app aparece en la siguiente
  regeneración, no al momento. Si una regeneración falla, sigue la anterior.

### Archivos principales

- `app/[club]/page.publica.tsx`, `app/[club]/clasificacion/page.publica.tsx`, `app/layout.publica.tsx`, `app/not-found.publica.tsx`
- `components/webPublica/` (`WebPublicaClub`, `PartidosWebPublica`, `ModalElegirEquipos`)
- `lib/webPublica/` (formato de `datos.json`, consulta de las vistas, intervalo, elección de equipos)
- `scripts/web-publica/` (`compilar.mjs`, `empaquetar.mjs`, `generarDatos.ts`)
- `.github/workflows/publicar-web-publica.yml`
- Migración `1791665925971_728-web-publica` (rol `web_publica`, vistas `web_publica_*`)
- Migración `1792098010386_823-patrocinadores-web-publica` (vista `web_publica_patrocinadores` y «Orden aleatorio» en `web_publica_club`)
- Migración `1794900000000_774-visitas-web-publica` (tabla `visitas_web_publica`); `app/api/visitas-web-publica/`, `lib/webPublica/{visitas,enviarVisita,esBot}.ts`, `app/admin/ajustes/kpi/`

## Personas

**Estado:** Implementado

Módulo único (`/admin/personas`, issue #276, épica #24 F-005.1) que
sustituye a las antiguas pantallas separadas de Entrenadores, Deportistas y
Familias:

- Pestañas Entrenadores / Deportistas / Familias (mismo buscador, cambia el
  placeholder según la pestaña activa) sobre una tabla común (`DataTable`)
  con columnas propias por pestaña y filtros propios por pestaña
  (`FilterBar`: Equipo/Temporada/Estado en Entrenadores y Familias;
  Temporada/Categoría/Equipo/Estado en Deportistas) — su vista móvil/tablet
  usa `DataCard` en variante compacta (issue #283, épica #24 F-005.5)
- Alta contextual por pestaña ("+ Nuevo entrenador"/"+ Nuevo deportista"/
  "+ Nueva familia"), reutilizando los flujos de invitación ya existentes
  (`POST /api/entrenadores`, `/api/deportistas`, `/api/familias` —
  invitación de familia vincula en el mismo alta uno o varios deportistas ya
  existentes). Feature #144: nombre, primer apellido (obligatorio) y
  segundo apellido (opcional) por separado (`CamposNombreApellidos`), sin
  exigir que el nombre sea único; el email es opcional (`CampoEmailCuenta`,
  sustituye al selector de método de acceso de la issue #502) y el nombre
  de usuario no se pide: lo genera la app y se muestra al guardar. Con
  email, invitación por email; sin email, contraseña temporal aleatoria
  forzada a cambiar en el primer login, mostrada una vez al guardar con
  `ContrasenaTemporalGenerada` junto con el usuario — en el propio
  formulario de alta, y en "Añadir tutor" y "Crear cuenta" del deportista
  antes de cerrar (feature #647). Bugfix #668: si ya existe una persona
  con el nombre y apellidos iguales o casi iguales (sin distinguir tildes
  ni mayúsculas, y a 2 letras o menos para cubrir erratas; de cualquier
  rol), "Nuevo deportista" no crea nada y pregunta (aviso
  marfil con la persona y sus roles): "Es la misma persona: añadir rol
  de deportista" (`personaExistenteId` → solo `persona_roles`, sin
  segunda persona ni cuenta: una entrenadora que también juega) o "Es
  otra persona: crear igualmente" (`confirmarHomonimo`). Cambia entre
  `/entrenador` y `/deportista` con el selector de área (feature #613)
- Alta masiva de deportistas por CSV (feature #637, épica #498): botón
  "Importar CSV" en la pestaña Deportistas → `/admin/personas/importar`,
  mismo patrón que la importación de horarios (columnas, plantilla de
  ejemplo descargable sin validaciones, resultado fila a fila con
  `ResultadoImportacionCSV`). Columnas `nombre;apellido1;apellido2;
  fecha_nacimiento;mayor_de_14;email;crear_cuenta;equipo;dorsal;
  posicion_principal;otras_posiciones;capitania` (feature #144: nombre y
  apellidos por separado y sin la columna `usuario`; `apellido2` y
  `crear_cuenta` opcionales; `capitania` opcional desde la feature #640:
  un CSV sin ella sigue siendo válido; capitán/capitana/C o subcapitán/subcapitana/SC, solo con equipo;
  si el cargo ya está ocupado — también por una fila anterior del mismo
  archivo — la fila da error, no se transfiere) — solo
  el nombre y `apellido1` son obligatorios; el email o "sí" en
  `crear_cuenta` crean la cuenta, con usuario nominal que aparece en el
  resultado de la fila (con email, invitación; sin él, la contraseña
  temporal de la cuenta aparece
  en su fila del resultado, una sola vez, con aviso de copiarla — feature
  #647); el equipo se busca por nombre (único) y no puede ser de una
  temporada cerrada; dorsal y posiciones solo con equipo; las posiciones
  admiten código, etiqueta o forma femenina. Mismas reglas que el alta
  individual (lógica compartida en `lib/deportista/altaDeportista.ts`),
  una transacción por fila (persona + cuenta + alta en equipo enteras o
  nada). Exige `gestionarPersonas` **y** `gestionarDeportivo` (decisión de
  alcance: en la práctica solo admin; la secretaria no la ve). Bugfix
  #668: una fila con el nombre y apellidos iguales o casi iguales (2 letras
  o menos) que una persona existente (de cualquier rol) o que una fila
  anterior del archivo da error — el CSV
  no puede preguntar si es la misma; se da de alta a mano desde "Nuevo
  deportista" (`lib/personas/posiblesDuplicados.ts`, compartido)
- Deportistas sin cuenta (feature #579): la pestaña Deportistas y su ficha
  (`/admin/personas/deportistas/[personaId]`, antes por id de usuario)
  parten de `personas`, así que listan también a los menores de 14 sin
  cuenta, con estado "Sin cuenta" y sin acciones de acceso. La ficha permite
  editar la fecha de nacimiento (opcional; sin ella, "Ha cumplido 14 años",
  feature #622) y, si ya tiene 14 años, "Crear cuenta"
- Editar nombre y apellidos (feature #144; el nombre de usuario se ve
  pero no se edita — se recalcula al cambiarlos)/email de login (opcional:
  la cuenta siempre tiene usuario)/teléfono/DNI (enmascarado
  fuera del modal de edición, feature #581)/email de
  contacto/dirección (la subida de foto de perfil de la issue #280 se
  retiró en la techdebt #574 por minimización de datos — los avatares de
  `PersonHeader`/`DataCard` muestran solo iniciales), activar/desactivar perfiles y restablecer la
  contraseña (llave `KeyRound`, en toda cuenta activa desde la feature
  #646 — en la fila, en la cabecera de las fichas de entrenador y
  deportista y en cada tutor de la ficha de familia): con algún email de
  destino (login, contacto o tutores) envía el enlace; sin él, genera una
  contraseña temporal (`ModalContrasenaTemporal`), para Entrenadores y
  Deportistas. El email de login (`usuarios.email`) y el de contacto
  (`personas.email`) son campos distintos: el de login es único (valida
  duplicados) pero opcional — la cuenta siempre tiene usuario (feature
  #144); el de contacto, también opcional. Un email de login nuevo no se
  aplica al guardar (feature #1084): lo aprueba el correo de quien lo pide
  (enlace a `/aprobar-cambio-email`) y lo confirma la dirección nueva; el
  modal lo dice («El email de login todavía no ha cambiado…») en vez de
  cerrarse. Vaciarlo sí se aplica al momento
- Columna "Incidencias" con dato real solo en Entrenadores (vía
  `operaciones.creador_id` de sus incidencias) — Deportistas muestra "—", sin relación
  incidencia↔deportista todavía
- Alimenta la lista de "deportistas disponibles" para fichar por equipo
  (ficha de equipo, Admin)
- En las tres pestañas, tanto la fila/tarjeta (`ChevronRight`, prop
  `filaHref` de `DataTable`) como el lápiz de acciones rápidas llevan a la
  ficha dedicada — el lápiz ya no abre ningún modal en ninguna pestaña
- Familias: fila agrupada por unidad familiar (issue #303, F-005.4), no una
  por tutor — columnas Familia (nombre agregado "Familia
  &lt;primer apellido de los tutores&gt;", ver `lib/familia/nombreFamilia.ts`
  — desde la feature #144, `personas.primer_apellido`; antes, la última
  palabra del nombre),
  Hijos, Equipos, Contacto principal, Estado. Activar/desactivar
  (`alternarActivoFamilia`) alterna `familias.activo` **y en cascada**
  `usuarios.activo` de todos sus tutores en la misma transacción — no hay
  botón de restablecer contraseña en la fila (puede haber varios tutores,
  cada uno con su propio login; eso se hace desde la ficha, con la llave
  de cada tutor, feature #646). Desde la issue
  #387, desactivar una familia pide confirmación (`useConfirmacion`, mismo
  patrón que borrar equipo/pabellón) porque revoca el acceso de todos sus tutores
  de golpe

**Protección del admin (issue #387).** El email de una persona con rol
`admin` nunca puede quedar vinculado como tutor de una familia: el listado
`personasVinculables` que alimenta `SelectorPersonaExistente` (tanto en "+
Nueva familia" como en "+ Añadir tutor") lo excluye, y `POST
/api/familias`/`POST /api/familias/[id]/tutores` lo rechazan igual tanto por
`personaId` como por email libre (mensaje "email restringido"). Antes de
este fix era posible vincular al admin como tutor y, al desactivar esa
familia, `alternarActivoFamilia` desactivaba también su propio
`usuarios.activo`, bloqueándole el login sin ningún aviso previo.

### Ficha de entrenador

**Estado:** Implementado (issue #297, épica #24 F-005.2)

`/admin/personas/entrenadores/[id]` — navegable desde la fila de la pestaña
Entrenadores (fila completa o el lápiz de acciones rápidas). Sin cambios de
esquema, todo se lee en el `page.tsx` del propio `[id]` (mismo patrón que
`app/admin/temporadas/[id]/equipos/[equipoId]`, sin función dedicada en `lib/`):

- `PersonHeader` con los datos de contacto (el email mostrado ahí es el de
  login, `usuarios.email`); su botón "Editar" abre
  `ModalEditarDatosPersonales` — edita solo Datos personales, nunca toda la
  ficha, y es la única vía de edición para un entrenador: el lápiz de la
  lista ya no abre el modal, redirige aquí
- Tres `InfoBlock` apilados (sin pestañas, decisión del análisis #285):
  "Datos personales" (Nombre, DNI, Teléfono, "Email de login", "Email de
  contacto (opcional)" — fila propia además de en el header, con "—" si no
  tiene, issue #297 corrige el alcance de la #280 — y Dirección),
  "Información deportiva" (equipos actuales vía
  `entrenador_principal_id`/`entrenador_secundario_id` con enlace a su
  ficha de equipo, más historial de reasignaciones vía
  `historial_reasignaciones`) y "Administración" (Estado, Invitación —
  fecha del último token `tokens_credencial` tipo `invitacion` —, Acceso a
  la aplicación como alias de `usuarios.activo`, Última actividad)
- "Relación familiar" (`RelacionFamiliarDeTutor`, bugfix #1073), solo si
  la persona es tutora de alguna familia: cada familia enlazada a su ficha
  y sus hijos enlazados a su ficha de deportista. La ficha de árbitro lleva
  el mismo bloque
- Disponibilidad e "Información adicional" (especialidad/titulación/
  experiencia/observaciones) del mockup quedan fuera de alcance: no hay
  tabla que las respalde todavía

### Ficha de deportista

**Estado:** Implementado (issue #300, épica #24 F-005.3)

`/admin/personas/deportistas/[id]` — navegable desde la fila de la pestaña
Deportistas (fila completa o el lápiz de acciones rápidas). Sin cambios de
esquema, todo se lee en el `page.tsx` del propio `[id]` (mismo patrón que
la ficha de Entrenador). Desde la feature #579, `[id]` es `personas.id` (no
el id de usuario), para poder abrir la de un deportista sin cuenta; el
bloque "Administración" muestra "Sin cuenta" y, si ya tiene 14 años,
"Crear cuenta" (`ModalCrearCuentaDeportista`):

- `PersonHeader` (teléfono, email de login, dirección, equipo actual con
  enlace a su ficha, fecha de nacimiento, DNI, dorsal, posición); su botón
  "Editar" abre `ModalEditarDatosPersonales` sin cambios, única vía de
  edición para un deportista
- Navegación por pestañas (`SegmentTabs`, diverge deliberadamente del
  `InfoBlock` apilado de Entrenador — análisis #286): **Información**
  (Datos personales con un único campo "Email" —el de login, sin desdoblar
  login/contacto como sí hace Entrenador—, Información deportiva del
  equipo de la temporada activa, preview de Historial
  deportivo con "Ver todo", Relación familiar, Administración) /
  **Equipos** (todos los equipos con alta activa) / **Historial** (tabla
  completa temporada/equipo/categoría/dorsal vía `equipo_deportistas` +
  `equipos` + `temporadas`, orden descendente) / **Familia** (como hija:
  tutores vía `familia_tutores` + `familiares_deportista` con
  teléfono/email, y hermanos/familiares enlazados a su ficha; como tutora
  —bugfix #1073—, «Tutor de»: cada familia de `familia_tutores` enlazada a
  su ficha, con sus hijos enlazados a la suya; `BloqueFamilia`, el mismo
  que el bloque "Relación familiar" de Información)
- Licencia federativa, datos físicos (altura, diestro/zurdo), Rendimiento
  (sin sistema de estadísticas individuales) y la nota "Observaciones" del
  mockup quedan fuera de alcance: no hay tabla que los respalde; tampoco
  hay columna de parentesco (Madre/Padre) en `familiares_deportista`

**Equipo desde la ficha (feature #638).** Con `gestionarDeportivo` además
de `gestionarPersonas` (en la práctica, admin) y si el deportista no está de
baja en el club, "Información deportiva" permite gestionar su equipo de la
temporada activa sin pasar por Temporadas:

- Sin equipo: "Asignar equipo" en el `EmptyState` (también en la pestaña
  Equipos) abre `ModalEquipoDeportista` — equipo de la temporada activa,
  dorsal y posiciones (`asignarEquipoDeportista`).
- Con equipo: "Editar dorsal y posiciones" (`ModalDorsalPosiciones` de la
  ficha del equipo, tal cual), "Cambiar equipo" (`ModalEquipoDeportista` con
  el dorsal y las posiciones del alta anterior precargados;
  `cambiarEquipoDeportista` cierra el alta anterior —queda en Historial— y
  crea la nueva en la misma transacción) y "Quitar equipo" (confirmación en
  `Modal`, `darDeBajaDeportista` de la ficha del equipo).
- **Un solo equipo por temporada**: todas las vías de alta (esta ficha,
  "Añadir deportista" de la ficha del equipo —que ya solo ofrece a quien no
  tiene equipo en esa temporada—, "Fichar como deportista" de la ficha de
  familia y la importación CSV) pasan por `darDeAltaEnEquipo()`, que rechaza
  un segundo equipo en la misma temporada. La convocatoria puntual a un
  partido de otro equipo no es una segunda alta (feature #630).

### Ficha de familia

**Estado:** Implementado (issue #303, épica #24 F-005.4)

`/admin/personas/familias/[id]` — navegable desde la fila de la pestaña
Familias (fila completa o el lápiz de acciones rápidas). Familia ya no se
trata como una persona con un único nombre/email (issue #302: unidad
`familias` + `familia_tutores`, separada del rol `tutor` de cada persona
que la compone), así que no reutiliza `PersonHeader` tal cual: sus props
(`nombre`, `subtitulo`, `telefono`, `email`) se rellenan con el nombre
agregado, el recuento de tutores/hijos y los datos del tutor marcado como
contacto principal, en vez de los de una única persona.

- `InfoBlock` "Tutores" (`DataTable`: nombre, teléfono, email, contacto
  principal con botón "Marcar como principal" — `marcarContactoPrincipal()`
  desmarca al resto en la misma transacción, por el índice único parcial
  `familia_tutores_un_contacto_principal`) con acción "+ Añadir tutor"
  (`POST /api/familias/[id]/tutores`, mismo mecanismo de invitación que
  `POST /api/familias` pero sin crear familia nueva, `es_contacto_principal
  = false` siempre)
- `InfoBlock` "Hijos" (enlace a su ficha de deportista, igual que el bloque
  de hermanos de la ficha de Deportista)
- `InfoBlock` "Observaciones" (`familias.observaciones`, issue #302),
  editable in situ (`actualizarObservacionesFamilia()`)
- Tarjetas de totales, pestañas Historial/Incidencias/Documentación, DNI
  del responsable, dirección y teléfono adicional del mockup F054 quedan
  fuera de alcance: no hay tabla que los respalde
- `app/admin/personas/deportistas/[id]/FichaDeportista.tsx` (bloque
  "Relación familiar"/"Familia") ya leía tutores vía el modelo nuevo
  (`familia_tutores` + `familiares_deportista`) desde la propia issue #302, sin
  cambios adicionales en la #303

**Rol adicional a una persona existente (issue #304).** Tanto "+ Nueva
familia" (`FormularioFamilia`) como "+ Añadir tutor" (`FormularioAnadirTutor`,
ficha de familia) tienen un `SegmentTabs` "Nueva persona"/"Persona existente":
en modo "Persona existente", `SelectorPersonaExistente` busca (filtro en
cliente por nombre/email) entre las personas del club con usuario propio y,
al elegir una, `POST /api/familias`/`POST /api/familias/[id]/tutores` reciben
`personaId` en vez de `nombre`/`email` — no crean una segunda persona/usuario
ni envían invitación, solo añaden el rol `tutor` (si no lo tenía) y el
vínculo `familia_tutores`. En sentido inverso, cada tutor sin rol `deportista`
en el bloque "Tutores" de la ficha de familia tiene la acción "Fichar como
deportista": `FormularioFicharDeportista` pide un equipo y `ficharComoDeportista()`
añade el rol `deportista` y la alta en `equipo_deportistas` en la misma
transacción (vía `darDeAltaEnEquipo()`: un solo equipo por temporada, feature
#638) — a partir de ahí aparece en el selector "Añadir deportista" de las
fichas de equipo de otras temporadas
(`app/admin/temporadas/[id]/equipos/[equipoId]/DeportistasEquipo.tsx`), sin
duplicar ese mecanismo.

---

## Operaciones

**Estado:** Implementado (issues #333/#334/#335, épica #24/análisis #239 Fase 4; acciones masivas en la issue #567)

`/admin/operaciones` — bandeja central que unifica incidencia/tarea/alerta/
solicitud sobre la tabla `operaciones` (issue #331), sustituyendo por
completo a la antigua pantalla `/admin/incidencias` (retirada: un único
elemento de menú para toda la bandeja, no uno por tipo de operación):

- Listado (`DataTable`) filtrable por tipo (`SegmentTabs`: Todas/Incidencia/
  Tarea/Alerta/Solicitud), por estado/área responsable/prioridad
  (`FilterBar`, abiertas por defecto) y, solo dentro de Incidencia, por
  subtipo (red/poste/material/otra/conflicto de horario/cierre de
  instalación — antes el filtro "Tipo" de `/admin/incidencias`), más
  buscador libre por descripción/contexto (`AdminPageHeader`)
- Botón "+ Nueva tarea" (`AdminPageHeader`, visible en Todas/Tarea; issue
  #334) abre `ModalNuevaTarea` (descripción, área responsable, prioridad —
  `creador_id` fijado al admin que la crea, sin campo propio en el
  formulario) y crea directamente una fila `tipo = 'tarea'` en
  `operaciones` vía `crearTarea()`. Sin objeto relacionado (persona/equipo/
  sesión/partido/pabellón/cancha): el contexto que muestra la fila cae al
  creador ("Creada por …") cuando ninguno de esos aplica
- `ModalOperacion` (icono `Eye`, "Gestionar operación") reúne, por fila:
  - Detalle: descripción, contexto, y — solo para incidencias — foto
    adjunta (miniatura con vista ampliada) y subtipo. La foto vive en un
    bucket privado (techdebt #590): el modal pide una URL firmada de 5
    minutos al abrirse y, si Storage falla, avisa "No se ha podido cargar
    la foto." en vez de mostrar una miniatura rota
  - Marcar resuelta/reabrir, para incidencia y tarea:
    - Incidencia: `actualizarEstadoIncidencia` escribe `operaciones.estado`;
      `resuelta_en`/`resuelta_por` los pone el trigger
      `registrar_resolucion_incidencia()`
    - Tarea (issue #334), solicitud (issue #335) y alerta (issue #336):
      `actualizarEstadoOperacion` escribe directamente sobre
      `operaciones.estado`/`resuelta_en`/`resuelta_por` — el trigger solo
      se aplica a las incidencias
  - Reasignar responsable/área, con el historial de reasignaciones de esa
    operación (`historial_operaciones_responsable`, issue #331 — sin
    función que la usara hasta esta issue)
- Acciones masivas (issue #567): casilla por fila (tarjeta en móvil) y
  "Seleccionar todas" (todas las que cumplen tipo/filtros/búsqueda, también
  de otras páginas). Con selección aparece una barra con "N seleccionadas",
  "Quitar selección", "Marcar resueltas" (`CheckCheck`) y "Eliminar"
  (`Trash2`). Solo cuentan las seleccionadas que siguen visibles con los
  filtros actuales. Ambas, admin-only y en una única transacción:
  - `resolverOperacionesEnMasa()`: resuelve solo las abiertas (las ya
    resueltas conservan `resuelta_en`/`resuelta_por`), todas sobre
    `operaciones`
  - `eliminarOperacionesEnMasa()`: pide confirmación en un `Modal` (con
    aviso si hay alertas: las de entrenamiento insuficiente de la semana en
    curso se regeneran al recargar si la condición sigue cumpliéndose).
    Se borran de `operaciones`; el detalle de las incidencias y el
    historial de reasignaciones caen en cascada. Las fotos
    de las incidencias borradas se eliminan después del bucket
    `incidencias` de Storage (si falla, la eliminación no se deshace)
  - Fuera de alcance: reabrir y reasignar en masa
- Estado vacío con `EmptyState` (bandeja sin operaciones, o sin resultados
  para el tipo/filtros elegidos)
- `?tipo=<incidencia|tarea|alerta|solicitud>` en la URL preselecciona esa
  pestaña al cargar (issue #381: enlaces desde el bloque "Operaciones
  pendientes" del Resumen, integrado en la issue #385 — `SegmentTabs`
  seguía siendo solo estado de React hasta la #381); un valor desconocido
  cae a "Todas" sin romper
- Enlace en `AdminSidebar` (desktop/tablet) y en `/admin/mas` (móvil); el
  dashboard de Resumen (`/admin`, épica #377, integrado en la issue #385)
  vuelve a mostrar el contador de "Operaciones abiertas" (KPI, enlaza a
  `/admin/operaciones`) junto al resto de KPIs y bloques del mockup

Filas `tipo = 'incidencia'` llegan sincronizadas desde `incidencias` vía
trigger (issue #332); filas `tipo = 'tarea'` (issue #334) se insertan ya
directamente en `operaciones`, con `prioridad` ∈ {Alta, Media, Baja} o
`NULL` (catálogo cerrado por `operaciones_prioridad_check`, migración
1789749333249). `responsable_id` sigue siempre `NULL` al crearla (se asigna
después, vía Reasignar) y `area_responsable` la elige quien la crea — salvo
en tarea/solicitud/alerta (ver más abajo). El filtro de área ya está
preparado para restringir por rol cuando existan más roles con acceso
operativo real (decisión del análisis #290: hoy todo cae en Admin).

Alerta (issue #336) es el cuarto y último tipo previsto para el MVP, y el
único que no crea ninguna persona: `detectarAlertasEntrenamientoInsuficiente()`
(`lib/operaciones/`) se ejecuta bajo demanda al cargar `/admin/operaciones`
(sin tarea programada propia),
dentro de la misma transacción admin y antes de leer las operaciones. Por
cada equipo compara, de lunes a ayer de la semana en curso, cuántas
sesiones de `horarios_planificados` vigentes debían haber ocurrido (una
sola por par fusionado, issue #259/#261, descontando las ya canceladas en
`horarios_ocurrencias_canceladas`) contra los `eventos` de tipo
`entrenamiento` no cancelados realmente ocurridos en esa ventana; si van
por detrás, genera una alerta (`area_responsable = 'Dirección Técnica'`,
`creador_id = NULL`, `equipo_id` del equipo afectado) — idempotente: no
duplica si ya existe una para ese equipo esta semana (marcador fijo al
inicio de `descripcion`). Se resuelve igual que tarea/solicitud, vía
`actualizarEstadoOperacion()`. Policy de INSERT propia (`"El sistema genera
alertas"`, migración 1789983936135) exige `creador_id IS NULL` en vez de
comprobar un rol (`docs/DATABASE.md`).

Desde la issue #310, `registrarPaginaHuerfana()` (`lib/operaciones/`) es una
segunda fuente de `tipo = 'alerta'`: se dispara al vuelo al visitar con
sesión una ruta inexistente (ver "Página 404" más arriba), no por barrido
bajo demanda — una alerta abierta por ruta y como mucho 5 abiertas a la vez.

Dentro de la pestaña Alerta, un enlace "Criterios de alerta" (icono `Info`,
`app/admin/operaciones/OperacionesExplorer.tsx`) abre un `Modal` con el
detalle en lenguaje llano de cuándo salta y cuándo no
(`ModalCriteriosAlerta.tsx`, sin lógica propia) — para que el admin pueda
decidir si el criterio (comparar contra el propio horario del equipo, sin
ningún mínimo configurable aparte) le sirve o hace falta pedir un cambio.

Al lado, desde la feature #570, un enlace "Configurar alertas" (icono
`Settings`) abre otro `Modal` (`ModalConfigurarAlertas.tsx`) con una casilla
por alerta automática (Entrenamiento insuficiente / Página no encontrada /
Invitación no aceptada — feature #585 — / Intentos de acceso repetidos — techdebt #654 — / Acta
irregular — feature #769 —, catálogo en `lib/operaciones/configuracionAlertas.ts`). Guardar
(`guardarConfiguracionAlertas()`, solo admin) persiste el estado en
`configuracion_alertas`; cancelar o cerrar descarta los cambios. Una alerta
desactivada deja de generarse: `detectarAlertasEntrenamientoInsuficiente()`,
`registrarPaginaHuerfana()` y `detectarAlertasInvitacionNoAceptada()` comprueban `alertaActiva()` antes de
insertar (la pantalla 404 se sigue mostrando igual). Las alertas ya
generadas no se tocan y se siguen resolviendo o eliminando como el resto.
Por defecto todas están activas.

Desde la feature #585, `detectarAlertasInvitacionNoAceptada()` es una
tercera fuente de `tipo = 'alerta'`, bajo demanda al cargar la bandeja como
la de entrenamiento insuficiente: una por persona (`persona_id`, área
Administración) con cuenta activa creada hace 30 días o más, que nunca ha
iniciado sesión y no está de baja — idempotente por persona, también si ya
está resuelta.

Desde la feature #769, `crearAlertasActaIrregular()`
(`lib/competiciones/actaIrregular.ts`) genera otra alerta al sincronizar
una competición (cron, «Actualizar resultado» o sincronización manual):
una por partido (`partido_id` y `equipo_id`, área Administración) que el
organizador da por terminado sin que ningún equipo haya ganado 3 sets —
"Partido informado como terminado, pero con situación de acta irregular:
local - visitante, fecha". Idempotente por partido, también si ya está
resuelta. Se explica en "Criterios de alerta".

Desde la feature #601, la actualización automática del resultado
(`lib/competiciones/actualizarPartidosJugados.ts`) genera la alerta
"Partido sin resultado" (`partido_sin_resultado`): una por partido
sincronizado (`partido_id` y `equipo_id`, área Administración) que sigue
sin finalizar tras el último intento, a los 180 minutos de empezar —
"Partido sin resultado tras la actualización automática: local -
visitante, fecha". Idempotente por partido, también si ya está resuelta, y
no se resuelve sola si el resultado llega después. Se explica en
"Criterios de alerta".

Solicitud (issue #335) es el primer tipo que no crea un admin: solo
entrenador o tutor puede enviarla (confirmado con el usuario — el análisis
#239 no lo definía), desde una pantalla propia fuera de `/admin`
(`app/entrenador/solicitud/nueva`, `app/familia/solicitud/nueva`, mismo
componente `FormularioSolicitud` reimportado, patrón `BotonCerrarSesion`),
vía `lib/operaciones/crearSolicitud.ts` — fire-and-forget, sin pantalla de
seguimiento propia (igual que "Reportar incidencia" hoy). `area_responsable`
es fija (`'Dirección Técnica'`, sin selector para quien solicita) y
`prioridad` queda siempre `NULL`; el admin reasigna área/responsable después
si hace falta, igual que con cualquier otra operación, y la resuelve desde
`ModalOperacion` reutilizando `actualizarEstadoOperacion()` tal cual. Policy
de INSERT propia (`"Entrenador o tutor crea solicitudes"`, migración
1789980185769) con el rol comprobado inline, sin función SQL nueva
(`docs/DATABASE.md`).

En Entrenador, Incidencia general y Solicitud viven ya en la pantalla
"Más" de móvil (`app/entrenador/mas`, mismo patrón que la de Admin —
issue #321): con 5 rutas ya no caben las 4 columnas de `BottomNav`, así
que Inicio/Cuadrante/Entreno extra quedan directas y el resto se agrupa
ahí — en desktop, `TopTabs` sigue mostrando las 5 sin necesidad de "Más".
En tutor (`/familia`), Solicitud entra como tab directa (solo 3-4 rutas en
total, sin necesitar agrupación).

### Archivos principales

- `app/admin/operaciones`
- `app/entrenador/solicitud/nueva`, `app/entrenador/mas` (issue #335)
- `app/familia/solicitud/nueva` (issue #335)
- `lib/operaciones/crearSolicitud.ts`
- `lib/operaciones/registrarPaginaHuerfana.ts`, `app/not-found.tsx`,
  `app/PaginaNoEncontrada.tsx` (issue #310)

---

## Pabellones y canchas

**Estado:** Implementado

- CRUD completo
- Tipo de balón asociado a cada cancha
- Disponibilidad a dos niveles independientes (pabellón y cancha, issue
  #258): marcar un cierre (planificado con fecha de fin, o
  indefinido/repentino sin ella) genera automáticamente una incidencia con
  los equipos y sesiones futuras afectados; reabrir es una acción explícita
  del admin y no toca esa incidencia
- Mientras un pabellón/cancha no está disponible, bloquea crear o editar
  cualquier horario planificado, entrenamiento puntual, o fila de
  importación CSV sobre él (issue #260)
- Un pabellón se puede marcar como sede de partidos; en ese caso la
  dirección postal es obligatoria (si no, sigue siendo opcional) — necesaria
  para el botón "Cómo llegar" que ya usan Próximo entrenamiento/Próximo
  partido del deportista y el detalle de partido como local (issue #509).
  La dirección se puede escribir a mano o importar desde cualquiera de los
  proveedores de competiciones activos del club (FMVB, RFEVB), eligiendo de
  la lista de pabellones que ese proveedor tiene asociados al club.
- Validación del alta y la edición (feature #844): los errores salen junto a su
  campo (nombre vacío; dirección vacía en una sede de partidos), se limpian al
  corregirlos y evitan guardar. Las Server Actions `crearPabellon` y
  `actualizarPabellon` revalidan el nombre (`validarNombrePabellon`,
  `lib/pabellones/tipos.ts`). Sin migración ni componentes nuevos.
- Pruebas de la gestión de pabellones (feature #847): cantidades de balones
  (0, vacío, negativo, decimal), catálogo de tipos extensible
  (`CamposBalones`), faltantes frente a lo perdido, pabellones con 0, 1 y
  varias canchas, `soloBalones` y accesibilidad básica del panel. Las canchas
  iniciales del alta se llaman «Cancha única» / «Cancha 1» / «Cancha 2» (antes
  «Pista»). Sin migración ni componentes nuevos.

---

- **Pabellones y canchas — listado y panel lateral (feature #843).** `/admin/pabellones` reproduce el mockup `docs/mockups/venues/gestionPabellones_Desktop.png`: cabecera con icono, buscador (nombre, dirección o localidad, sin distinguir acentos), filtros Estado (Todos/Activos/Inactivos/Requieren atención) y Tipo (Todos/Pabellón/Exterior) y «Nuevo pabellón» en una sola barra; franja de cuatro indicadores (Total, Activos, Inactivos, Requieren atención, siempre sobre todos los pabellones); y tabla con miniatura + nombre, Tipo, Dirección, Estado (Activo/Inactivo y, si procede, «N cancha(s)» de faltantes de balones) y Acciones (lápiz y menú ⋮: abrir, marcar no disponible/reabrir, eliminar); pie «Mostrando 1 - n de n pabellones». En móvil, tarjetas (las de atención en rojo, con la cancha y los balones). El lápiz, una tarjeta o «Nuevo pabellón» abren un **panel lateral derecho** (`Modal posicion="lateral"`, el listado sigue visible) con alerta de atención y «Ver detalles» (cancha y tipo de balón afectados), imagen con «Cambiar imagen», Nombre, Tipo, Dirección (con «Importar de federación»), Estado, Descripción (máx. 500), Sede de partidos, «Canchas del pabellón (n)» con estado de cada una (Correcto / Necesita revisión / Cerrada / Sin comprobar) y «Añadir cancha», y «Eliminar» / «Guardar cambios» fijos al pie. Una cancha abre su detalle (balones, cerrar, borrar). Nuevos datos de `pabellones`: `tipo`, `descripcion` e `imagen_url` (migración `1792220000000`); la imagen se sube al bucket `club` y se aplica al guardar. Un pabellón *requiere atención* si alguna cancha tiene menos balones disponibles que asignados (`lib/pabellones/faltantes.ts`); sin datos de balones no se muestra ningún aviso (las canchas salen «Sin comprobar»). Director técnico y responsable de material siguen en solo lectura (el de material edita los balones de cada cancha).

- **Incidencia de material cuando faltan balones y mejoras de Pabellones (feature #267).** Se abre una incidencia de tipo `material` (visible en Operaciones para el administrador y el responsable de material, con aviso por email) en tres momentos: por lo que faltaba **al iniciar** un entrenamiento, si el entrenador contó menos balones que los debidos (los disponibles de la cancha y tipo, `balones_debidos_sesion()`) — se abre al cerrar el entrenamiento (a mano, con la checklist de cierre o por el cierre automático) con el recuento final, no en cada pulsación del contador, así corregirlo mientras se cuenta no crea ni avisa de nada (bugfix #887); **al finalizar** un entrenamiento (con o sin checklist de cierre), si hay balones perdidos; y **al cerrar el material de un partido local** («Finalizar partido»), si hay balones no devueltos (una corrección posterior la actualiza). Una incidencia por sesión y momento y por partido; en un entrenamiento fusionado se suman las dos pistas y cuelga de la principal. Los 12–14 balones de un partido (≈16 en Nacional) no son umbral. El cierre automático (#32) solo abre la de inicio, y solo si el entrenador llegó a contar (a nombre de quien llevaba la sesión); la de perdidos no: no los verifica. **Inventario:** lo que faltaba al iniciar resta de los disponibles de la cancha mientras la incidencia está abierta; lo perdido al terminar o en un partido ya se restaba y se devuelve al **resolver** la incidencia (reabrirla lo vuelve a restar). **Pabellones:** el triángulo de advertencia del listado es un botón que abre el pabellón con el aviso desplegado, las incidencias abiertas (con la cancha) y un enlace «Resolver en Operaciones» si se puede entrar ahí; pulsar la fila entera abre el detalle; «Editar pabellón» es ahora un modal centrado, ancho, con solo scroll vertical (y acciones fijas abajo); el interruptor «Sede de partidos» va en la misma fila que «Importar de federación», justo a su izquierda; y en «Ver cierres» la foto de un elemento se abre en una modal pequeña (no en otra pestaña). Migración `1793000000000_267-incidencia-balones-faltantes` (columnas en `incidencias`, `balones_disponibles_cancha()` y tres funciones nuevas). Limitaciones: en un entrenamiento fusionado los balones se atribuyen a la cancha de la pista principal; el contador de recibidos de la pista secundaria no se edita por separado.

---

## Estadísticas

**Estado:** Implementado

Incluye:

- Cumplimiento de entrenamientos
- Balones perdidos
- Comparativas por equipo
- Comparativas por entrenador

## Torneos y Ligas (feature #828)

**Estado:** Implementado el alta de la liga como organizador y su edición por
temporada (sub-issue 2/8 de la analysis #826) y, desde la #829, los
participantes y pabellones de cada edición. Jornadas, clasificación y la
integración con el resto de la app llegan en #830-#833.

Ruta `/admin/ligas` («Torneos y Ligas» en `AdminSidebar` y en «Más» de móvil),
con permiso `gestionarDeportivo` (admin y director técnico; el entrenador no).

* **Liga:** nombre, logotipo (obligatorio al crear; PNG en el bucket `club`,
  tipo de imagen `liga`, mismo tratamiento que el escudo y los patrocinadores)
  y, opcionales, color primario y secundario (feature #1026: los de su acta
  pública).
  Al crearla se da de alta su fila en `proveedores_competicion` (`tipo` y
  `adaptador` `liga`, sin datos de configuración del club): es un organizador
  más y aparece en el bloque «Organizadores» de la temporada (`SelectorOrganizadores`)
  **con su logotipo**, que sale de `logo_url` y no del adaptador. Habilitarla
  en una temporada sigue siendo un paso manual de ese bloque.
* **Edición por temporada** (`liga_ediciones`): sets por partido (1, 3 o 5;
  3), puntos para ganar un set (25), puntos del set de desempate (15; no más
  que un set normal), diferencia mínima (2) y duración del partido en minutos
  (60). Formato solo ida. Se crea desde la liga eligiendo una temporada abierta
  sin edición de esa liga; en una temporada cerrada es de solo consulta.
* **Pantalla de la edición** (feature #829, `/admin/ligas/<liga>/<temporada>`):
  cada fila de edición del listado la abre. Pestañas `SegmentTabs` con `href`
  (`?pestana=pabellones|jornadas`): **Participantes**, **Pabellones** y, desde la
  #830, **Jornadas**; la de clasificación la añade una issue siguiente.
  * **Participantes** (`liga_participantes`; suelen ser 10-12 y se pueden añadir
    durante la edición): *propio* = un equipo de la temporada de la edición (solo
    esos; nombre y club se leen en vivo de `equipos` y `clubes`) o *externo* =
    nombre del equipo y **club**, los dos obligatorios (el club servirá al
    generador de jornadas de la #830 para preferir cruces entre clubes distintos;
    los equipos propios cuentan como del mismo club). No se repite un equipo ni
    un nombre (sin distinguir mayúsculas) en la edición, sea propio o externo.
    Un externo se edita; un propio se gestiona en Equipos y aquí solo se quita.
    «Quitar» pide confirmación y no borra el equipo.
  * **No se quita un participante con partidos** (de cualquier estado):
    `participanteTienePartidos` (`lib/ligas/edicionLiga.ts`), gancho de la #829
    completado por la #830, y `quitarParticipante` lo respeta.
  * **Pabellones** (`liga_pabellones`): *del club* = uno de Administración ›
    Pabellones con sus canchas reales (la segunda es opcional: hay pabellones de
    pista única; nombre, dirección y canchas se leen en vivo, así que un
    renombrado se ve en la liga) o *externo* = nombre, dirección y el nombre de
    sus dos canchas (por defecto «Cancha 1» y «Cancha 2»). El externo existe
    **solo dentro de la liga**: no es una fila de `pabellones`, así que no aparece
    en Administración › Pabellones ni en el cuadrante. Un pabellón del club en
    una liga no se puede borrar de Pabellones mientras siga en ella (FK `RESTRICT`).
  * **No se quita un pabellón con jornadas** (`quitarPabellonLiga`).
  * **Jornadas** (feature #830, sub-issue 4/8 de la analysis #826;
    `liga_jornadas`, `liga_jornada_equipos`, `liga_partidos`). La liga no sigue
    un calendario cerrado: el objetivo es que todos jueguen contra todos (solo
    ida), pero como no todos acuden a todas las jornadas algunos cruces pueden
    quedarse sin jugar; la edición termina cuando el organizador decide que no
    hay más jornadas. «+ Añadir jornada» abre un `Modal` en dos pasos:
    1. **Datos** (los fija el organizador): fecha, pabellón de la liga (#829),
       hora del primer partido, duración de cada partido (por defecto la de la
       edición, 60 min), **partidos por equipo** (1-6, normalmente 2) y los
       equipos que juegan esa jornada (todos marcados por defecto).
    2. **Propuesta**, generada en el servidor (`proponerJornadaLiga`, sin
       escribir nada): lista editable de enfrentamientos con hora, cancha, local
       y visitante. «Otra propuesta» regenera con otra semilla; se pueden
       cambiar, quitar y añadir cruces y horas a mano, con la misma validación
       que el servidor (`validarPartidosJornada`: cruce ya jugado o programado en
       otra jornada, cruce repetido, equipo en las dos canchas a la vez, misma
       cancha y hora, fuera del día). Nada se guarda hasta «Confirmar jornada».
    * **Generador** (`lib/ligas/generadorJornada.ts`, función pura sin BD,
      determinista dada una semilla): nunca repite un cruce ya jugado o
      programado; prefiere cruces entre **clubes distintos** (el club de un
      externo es el que se escribió; los equipos propios cuentan como del mismo
      club); coloca los partidos en franjas sucesivas de dos canchas sin que un
      equipo juegue en las dos a la vez (con una sola cancha, un partido por
      franja); minimiza la espera de cada equipo entre su primer y su último
      partido (búsqueda local con semilla); y, si no se puede dar a todos el
      número pedido (cruces agotados, número impar de equipos), propone lo mejor
      posible e indica a quién le faltan partidos.
    * **Cuadrante:** la liga **no escribe en `eventos` ni `partidos`** (feature
      #833): es dueña de sus partidos (`liga_partidos`) y el club los recibe por
      sincronización con `LigaAdapter`, como los de una federación (más abajo).
      Antes de guardar se comprueba `comprobar_conflicto_horario` y, si la
      jornada es en un **pabellón del club**, los choques con entrenamientos y
      partidos del club se **avisan sin bloquear**.
    * **Eliminar jornada** (`Trash2`, con confirmación) borra sus partidos,
      salvo que alguno esté ya `en_curso` o `finalizado`. El resultado (sets) y su
      gestión llegan con la #831 (más abajo).
  * **Rol árbitro y resultados** (feature #831, sub-issue 5/8 de la analysis
    #826; migración `1792180000000_831-arbitro`). Rol nuevo `arbitro` en
    `persona_roles`: persona con cuenta, a veces de fuera del club, que se da
    de alta desde Personas (opción «Árbitro» de `FormularioEntrenador`, la ve
    también la secretaría) y cuya área propia es **`/arbitro`** (permiso
    `accederArbitro`; aterriza ahí tras el login). Sin acceso a Administración
    ni a datos de personas: ve los partidos de las ligas en temporadas
    abiertas con solo nombres de equipo — desde la #875, **solo los que tiene
    asignados** (más abajo); antes veía todas las ligas. El permiso
    `introducirResultadosLiga` lo tienen el árbitro, el administrador y el
    director técnico; estos dos lo hacen desde la columna «Resultado» de la
    pestaña Jornadas de la edición.
    * **Ventana** (`PartidosLigaExplorer`, la del módulo Partidos): filtros
      Liga, Jornada y Estado («Por jugar» al entrar; en móvil, panel
      «Filtros (n)»), filas con la anatomía de `FilaPartidoModulo`
      (`FilaPartidoLiga`, sin escudos) y, al abrir una, `ModalResultadoPartidoLiga`.
    * **Estados** de `liga_partidos`: `pendiente` → `en_curso` → `finalizado`,
      y `no_jugado` (antes `cancelado`). El árbitro empieza el partido, anota
      los sets (marcador provisional, «Guardar marcador») y lo finaliza; un
      finalizado **no se edita** ni cambia al abrirlo: «Corregir resultado» lo devuelve a `en_curso`
      (conserva los sets). Transiciones en `puedeCambiarEstado`
      (`lib/ligas/resultadoPartidoLiga.ts`).
    * **Cambio de lado** (feature #1019): en el set en curso, ⇄ (`ArrowLeftRight`)
      pasa al visitante a la izquierda y al local a la derecha (escudo, nombre,
      sets y −/puntos/+), para que el marcador quede como el árbitro ve la
      pista. Solo es interfaz: los sets se siguen guardando desde el local y no
      cambia quién es local. Se recuerda por partido en ese navegador
      (`localStorage`, `lib/ligas/ladoMarcador.ts`); sin almacenamiento se
      aplica igual mientras el partido está abierto.
    * **Un finalizado no cambia** (feature #1019): corregirlo es solo del
      admin (permiso `corregirPartidoFinalizadoLiga`, actor `administrador`);
      ni el árbitro ni el director técnico ven «Corregir resultado», y el
      servidor rechaza el cambio («solo el administrador puede corregirlo»).
      El admin lo confirma antes en un `ModalConfirmacion`; si cancela, nada
      cambia. Antes un árbitro podía reabrirlo con un solo toque al abrir el
      partido solo para verlo.
    * **Marcador por sets**, validado con las reglas de la edición (#828)
      aquí y en el servidor (`validarMarcadorFinal`): cada set llega a 25 (15 el
      de desempate) con 2 de diferencia — pasado el objetivo se gana por
      exactamente 2 (26-24, no 27-24) —, gana quien llega a 2 sets (2-0 o 2-1) y
      no puede haber sets después. Se guarda en `sets_local`/`sets_visitante` y
      `set1..5_local/visitante` (desde el local).
    * **No presentado** (solo el organizador, `gestionarDeportivo`): «Anular el
      partido» lo deja `no_jugado` (no puntúa; su cruce y su franja quedan
      libres, los índices únicos solo cuentan los no `no_jugado`) o «0-2 al
      ausente» lo finaliza con 25-0, 25-0 (`setsDeIncomparecencia`);
      `ausente_id` guarda quién faltó. Reabrir un anulado («Reabrir partido»)
      falla si otro partido ya ocupa su cruce.
  * **Flujo del partido y acta** (feature #876, sub-issue 2/3 de la épica #871; migración
    `1792600000000_876-acta-partido-liga`). `ModalResultadoPartidoLiga` pasa a un flujo guiado
    (mockup `Referee_Match_Detail_Mobile.png`, solo como referencia funcional): **detalle** (equipos, puntos
    del último set, sets ganados, tabla de sets, «Iniciar partido», «Ver detalles»), **set en curso** (banner
    «En juego · Inicio: hh:mm», puntos de cada equipo con − y + y editables a mano, que se guardan en cada toque,
    selector de set 1-5, «Finalizar set» y «Finalizar partido») y **resumen**
    («¿Finalizar partido?» con hora de inicio y fin y sets de cada equipo, «Confirmar»/«Cancelar»).
    * **Iniciar partido** abre el set 1 a 0-0 con su hora de inicio y guarda quién lo inicia.
    **Finalizar set** (`finalizarSet`, `validarFinalizarSet`) valida los sets con las reglas de la edición
    y abre el siguiente a 0-0; si ya hay ganador (2 sets en un partido a 3) no abre otro y se ofrece «Terminar
    partido». Reabrir un 0-2 por incomparecencia abre el set 1 a 0-0, como empezar.
    * **Acta** (`liga_partidos`: `inicio_en`, `fin_en`, `arbitro_inicia_id`, `arbitro_finaliza_id` y la hora de
    inicio y fin de cada set; `liga_partidos_correcciones`). Las horas las pone el servidor (`now()`). El árbitro
    que finaliza solo se guarda si es otra persona que quien inició (un admin o director técnico queda
    registrado como tal). «Corregir resultado» (finalizado → en curso) conserva los sets y la hora de
    inicio, quita la hora de fin hasta volver a finalizar y **anota la corrección** (quién y cuándo). Volver a
    pendiente, anular o dar un 0-2 al ausente borran horas y árbitros. «Ver acta» (`ModalActaPartidoLiga`,
    desde el detalle de un partido empezado, en `/arbitro` y en Jornadas) lee el acta con la Server Action
    `obtenerActaLiga` (mismos permisos que llevar el partido: el nombre de los árbitros no viaja en la lista).
    * **Evolución de los puntos** (`liga_partidos_puntos`, migración `1792700000000_876-puntos-partido-liga`):
    cada toque del + o el − de un set guarda el marcador resultante y su hora (`punto`, o `correccion` si resta); lo
    escrito a mano queda como `manual` (varios seguidos, en uno) y un salto de más de un punto aunque venga del +
    cuenta como `manual` (lo decide el servidor, no el cliente). En el acta, cada set anotado punto a punto se
    despliega y muestra cómo se fueron sumando (`SetDelActa`); un set sin anotaciones, o solo escrito a mano,
    refleja únicamente su contaje final. Volver a pendiente, anular o reabrir sin marcador borran la evolución;
    corregir un finalizado la conserva.
    * **Tiempos muertos** (feature #1019, `liga_partidos_tiempos_muertos`, migración
    `1795000000000_1019-tiempos-muertos-liga`): cada edición fija cuántos puede pedir cada equipo en un set
    («Tiempos muertos por set», 0-5, 2 por defecto, en las reglas de la edición). En el set en curso, debajo de
    los puntos de cada equipo, «T. muerto n/máx.» lo anota en el set elegido y − quita el último (marcado por
    error: no queda en el acta); al llegar al máximo el botón se deshabilita y el servidor lo exige igual
    (`marcarTiempoMuertoLiga`/`quitarTiempoMuertoLiga`, sin recargar la pantalla, como los puntos). Con
    máximo 0 no se ofrecen. Se guarda solo el equipo que lo pide y la hora, ninguna persona, así que el acta
    del club y la de la web pública muestran lo mismo: «Tiempos muertos: equipo (hora), …» bajo cada set
    (`SetDelActa`). Volver a pendiente o anular los borra, y cerrar un set no los toca. La API pública de
    liga (#834) no cambia: sus reglas no incluyen los tiempos muertos.
    * **Puntos irregulares**: el marcador se controla con las reglas de la edición (sets del partido, puntos del
    set, puntos del set decisivo y diferencia mínima, no números fijos: p. ej. a 5 sets los 4 primeros a 25 y el
    quinto a 15, con diferencia de 2). Es irregular un marcador que no se puede dar jugando (27-20) y sumar con el +
    a un set ya terminado; también terminar un set o el partido sin cumplir las reglas (22-20). El árbitro no puede
    anotarlos sin aceptar el aviso `AvisoPuntosIrregulares` («Los puntos que vas a introducir si sigues adelante son
    irregulares, y se reflejará así en el acta»), y el servidor lo exige (`aceptaIrregular`; los empates nunca se
    admiten). No hay columna nueva: el acta deduce la irregularidad de la evolución de los puntos y del marcador
    final con las reglas de la edición (etiqueta «Irregular» en el set y anotaciones en amarillo).
  * **Acta visible en el club y en la web pública** (feature #877, sub-issue 3/3 de la épica #871;
    migración `1792800000000_877-acta-liga-visible`). El acta de un partido de liga se ve fuera del
    área del árbitro. `LigaAdapter.getResults` añade `acta` (`ActaLigaClub`, `lib/partidos/actaLiga.ts`:
    el acta del árbitro más los nombres de ambos equipos y quién no se presentó) a cada resultado
    finalizado, y `CompetitionService` la guarda al sincronizar en `partidos.acta_liga` (jsonb); un
    partido que deja de estar finalizado, o sin acta, la pierde. **No se guarda al anotar el resultado:
    llega con la sincronización.** `obtenerCalendarioPartidosDeportista` la devuelve como `actaLiga` solo
    con el partido `finalizado`. «Acta» / «Ver acta» (`EnlaceActa`, prop `actaLiga`) pasa a ser un
    botón que abre el acta en un `Modal` (`ContenidoActaPartidoLiga`, extraído de `ModalActaPartidoLiga`
    y compartido con él): horas, sets y cada set desplegable con **todos los puntos uno a uno**
    (`SetDelActa`). En el club lleva el nombre del árbitro (dato de la app); en la web pública, la vista
    `web_publica_partidos` (`acta_liga`) quita `arbitroInicia`, `arbitroFinaliza` y `correcciones`, así
    que `datos.json` no lleva ningún dato de personas (prueba explícita). La API pública de liga (#834)
    no se tocó entonces; desde la feature #966 enlaza el acta en una página pública (más abajo), y los
    árbitros siguen sin exponerse. `LigaAdapter` implementa además `getCompetitionMatches`
    (todos los partidos de la edición): sin él, «Resultados de la jornada» de una liga del club decía que no había
    resultados porque `partidos_competicion` quedaba vacía; se rellena en la siguiente sincronización.
  * **Asignaciones de árbitros** (feature #875, sub-issue 1/3 de la épica
    #871; migración `1792500000000_875-arbitros-asignaciones`). Un árbitro
    (persona con rol `arbitro`) arbitra una **edición de liga completa**
    (cubre también las jornadas y partidos que se creen después), una
    **jornada** o **partidos concretos** (`liga_arbitros_asignaciones`); un
    partido puede tener varios árbitros y una edición uno solo. Cubre un
    partido cualquier asignación de su edición, de su jornada o suya
    (`cubrePartido`, `lib/ligas/arbitrosLiga.ts`).
    * **Visibilidad:** `/arbitro` y sus Server Actions
      (`app/arbitro/actions.ts`) solo ven y modifican partidos cubiertos por
      una asignación del usuario (`SQL_PARTIDO_ASIGNADO_AL_USUARIO`, también
      en servidor: un partido no asignado se rechaza). Sin asignaciones,
      `EmptyState` «Sin partidos asignados». El administrador y el director
      técnico (`gestionarDeportivo`) siguen sin restricción.
    * **Quién asigna:** `gestionarDeportivo` (administrador y director
      técnico), con las Server Actions de `app/admin/ligas/arbitrosActions.ts`.
      Una temporada cerrada no admite cambios (se ven, no se tocan). Solo se
      asigna a personas con rol `arbitro` y sin baja.
    * **Escudos y lugar:** las filas de `/arbitro` y el detalle del partido
      muestran el escudo del club de cada equipo (`localEscudoUrl`/
      `visitanteEscudoUrl`: Identidad en un equipo propio, el del club de la
      liga en uno externo; `Shield` sin él) y, en el detalle, el pabellón y la
      cancha en líneas propias.
    * **Desde Personas:** nueva pestaña **«Árbitros»** (`Whistle`, junto a
      Entrenadores) con búsqueda, filtros Competición y Estado, columna de
      asignaciones, «Nuevo árbitro» (`FormularioEntrenador` con `rolFijo`) y
      ficha propia `/admin/personas/arbitros/[id]` (`FichaArbitro`: datos como
      los del entrenador y «Competiciones que arbitra», con «Asignar» —
      `ModalAsignarArbitro`: edición, jornada o partidos concretos — y quitar
      cada asignación). La secretaría ve la ficha pero no asigna.
    * **Desde la competición:** pestaña Jornadas de la edición — línea «Árbitros
      de la edición», «Árbitros» en cada jornada y `Whistle` en cada partido,
      con `ModalArbitrosLiga` (marca los directos y lista aparte, solo como
      información, los que ya cubren por un nivel superior).
    * Las asignaciones guardan datos de personas solo en el área de
      administración: nunca salen en la API pública ni en la web pública.
  * **Clasificación** (feature #832, sub-issue 6/8 de la analysis #826;
    migración `1792190000000_832-liga-sorteos`). Cuarta pestaña de la edición,
    «Clasificación» (`BarChart3`, `?pestana=clasificacion`): la clasificación
    **provisional** tras cada jornada, calculada solo con los partidos
    `finalizado` (los `no_jugado` y los que siguen por jugar no cuentan; un 0-2
    por incomparecencia, 25-0 y 25-0, cuenta como un 2-0). Tabla
    `TablaClasificacionCompacta` con `expandida` (mismas columnas que la
    clasificación completa de la #742: Pos, Pts, PJ, PG, G3, G2, PP, P1, P0, SF,
    SC, PF, PC), con la leyenda de la liga (`significadosColumnasLiga`:
    2-0 / 2-1 / 1-2 / 0-2 a 3 sets). Sin partidos finalizados, `EmptyState`.
    * **Puntuación:** ganador 2-0 → 3, ganador 2-1 → 2, perdedor 1-2 → 1,
      perdedor 0-2 → 0 (a 5 sets, 3-0 y 3-1 dan 3/0 y 3-2 da 2/1; a 1 set,
      3/0).
    * **Orden:** puntos y, en empate, en este orden: victorias − derrotas, sets
      a favor − en contra, puntos a favor − en contra, victorias de 3 puntos −
      victorias de 2, enfrentamiento directo (**solo si el empate es entre 2** y
      se han enfrentado; con 3 o más, o sin partido entre ellos, pasa al
      sorteo) y sorteo. Cada criterio solo parte los grupos que siguen
      empatados.
    * **Sorteo manual:** lo fija el organizador (`gestionarDeportivo`) con
      «Fijar sorteo» en `ModalSorteoLiga` (ordena a mano los empatados con
      subir/bajar) y se guarda en `liga_sorteos` (`orden uuid[]`, de primero a
      último). Se aplica **solo mientras persista exactamente ese mismo empate**
      (mismo conjunto de participantes tras los criterios): si el empate cambia
      o lo resuelve un criterio, se ignora sin borrarse. El servidor
      (`fijarSorteo`) comprueba que el empate sigue pendiente. Sin sorteo, los
      empatados **comparten posición** («2.º, 2.º») y la pestaña avisa
      («Empate sin resolver en la posición N: …»); al inicio, sin partidos
      jugados, no hay aviso. En una temporada cerrada se avisa pero no se
      sortea.
    * **Cálculo puro** en `lib/ligas/clasificacion.ts` (`calcularClasificacion`,
      `empatesPendientes`, `aFilaClasificacion`), pensado para que lo reutilicen
      el adaptador (#833) y la API (#834); lecturas y escritura en
      `lib/ligas/clasificacionDb.ts`.
  * Una temporada cerrada no admite altas, cambios ni bajas (pantalla de solo
    consulta; el servidor también lo rechaza). Mismos permisos que el resto de
    Torneos y Ligas (`gestionarDeportivo`).
  * **Clubs participantes y borrado** (feature #851; migración
    `1792210000000_851-liga-clubes-datos`). La pestaña «Participantes» pasa a
    **«Clubs participantes»** (`?pestana=` sin valor): una caja por club de la
    liga (escudo, nombre, «Id del club», contacto) con la tabla de sus equipos
    en la edición. El club es de la **liga** (`liga_clubes`, vale para todas
    sus ediciones): escudo (opcional, `BloqueImagenClub` tipo `escudo`, común a
    todos sus equipos) y contacto opcional (persona, email validado, notas o
    web). El equipo se crea ya dentro de su club (no se teclea el club);
    renombrar el club actualiza el de sus equipos externos. El club propio
    aparece el primero y es de solo lectura (escudo de Identidad; sus equipos
    se añaden de los de la temporada). Un club solo se borra sin equipos en
    ninguna edición; un equipo, sin partidos (hay que borrar antes sus
    partidos **pendientes** con el icono de papelera de Jornadas; no se borra
    uno en curso, finalizado ni no jugado). Las pestañas de la edición usan
    `SegmentTabs variante="bloque"`, como Ajustes. En «Torneos y ligas», una
    liga se **borra** si ninguna de sus ediciones tiene partidos finalizados
    y no es organizador de una temporada (se borran ediciones, clubs,
    participantes, pabellones, jornadas, logotipo y escudos).
    **Fin del alta de un deportista** (seguimiento): el modal «Nuevo
    deportista» ya no se queda abierto con el formulario vacío; al terminar se
    cierra y sale «Alta completada» (`ModalAltaCompletada`) con el usuario y/o
    el email de la cuenta y, sin email, la contraseña temporal (una vez, con
    «Copiar»). Un deportista sin cuenta (menor de 14) solo recibe la
    confirmación del alta; «Es la misma persona» también termina con ella.
    **Escudos en las competiciones del club:** al sincronizar, el escudo del
    club de cada equipo de la liga (el de `liga_clubes`, o el de Identidad en
    un equipo propio) se guarda en el bucket `escudos` y en `escudos_clubes`
    como los de FMVB/RFEVB (`esProveedorLiga`, `obtenerEscudoParticipanteLiga`),
    así que lo pintan igual las filas de partido, la clasificación y la web
    pública. A diferencia de las federaciones, se revisa en cada
    sincronización y el fichero lleva una huella del contenido, de modo que un
    escudo cambiado se actualiza en la siguiente.
* **Sin adaptador todavía:** `construirAdaptador('liga')` rechaza el adaptador
  hasta `LigaAdapter` (#833), así que no se pueden enlazar competiciones de la
  liga a equipos.
* Fuera de este alcance (issue #925): la liga no viaja en
  «Exportar/Importar configuración» ni en la web pública.

  * **Liga integrada en competiciones** (feature #833, sub-issue 7/8 de la
    analysis #826; migración `1792200000000_833-liga-clubes`). La app tiene dos
    «personalidades»: la **liga** (organizador: crea los partidos, anota los
    resultados y calcula la clasificación, y en la #834 los expondrá por API) y
    el **club** que se conecta a ella como a cualquier otro organizador.
    `LigaAdapter` (`lib/competiciones/proveedores/`) lee las tablas `liga_*` con
    la forma que tendrá esa API, así que la #834 podrá cambiarlo a HTTP sin tocar
    el resto. Cada club tiene un **id dentro de la liga** (`liga_clubes.id`, que
    se crea por nombre al añadir un participante y se ve en la columna «Id del
    club» de Participantes); el club lo configura en Temporadas › Organizadores
    («Id del club en la liga», `camposConfiguracion`). El catálogo ofrece los
    equipos de ese club que participan en las ediciones de la temporada
    (`external_id` = participante); enlazar uno crea la `competiciones` del
    equipo, y `CompetitionService` vuelca a `partidos` (`origen =
    'sincronizado'`, `external_id` = id del `liga_partido`: repetir no duplica),
    resultados con sets y la clasificación, igual que FMVB. Un partido
    `no_jugado` deja de ser un partido del equipo (se retira al sincronizar). El
    **derbi** (dos equipos del club) es una fila por equipo —calendario,
    convocatoria y asistencia de cada uno— y una sola vez en las listas
    generales (ver «Derbi: dos equipos del club» en Partidos). Se
    **retira la huella** de la #830/#831 (`partidos.origen = 'liga'`,
    `eventos.liga_partido_id`): un partido de liga ocupa cancha como uno de
    federación, cuando se juega en un pabellón del club (ver «Los partidos en
    pabellones del club ocupan cancha»). Los resultados
    llegan al club en la siguiente sincronización (cron, «Sincronizar ahora» o
    «Actualizar resultado»), no al guardarse.
  * **API pública de liga** (feature #834, sub-issue 8/8 de la analysis #826,
    que cierra). Tres `GET` de solo lectura y sin sesión,
    `/api/ligas/<liga>/<temporada>/{jornadas,resultados,clasificacion}`
    (`<liga>` = id del proveedor, `<temporada>` = id de la temporada de la
    edición): jornadas con fecha, pabellón (nombre y dirección) y partidos con
    su estado (también los anulados); resultados de los finalizados con el
    marcador en sets y los puntos de cada set; y la clasificación de la #832
    (los empatados comparten posición y el siguiente salta: 1, 1, 3). Solo
    datos deportivos, nunca personas ni árbitros; `404` si no existe,
    listas vacías si aún no hay datos y caché HTTP de un minuto. Ejemplos en
    `docs/API_LIGA_EJEMPLOS.md`.
    * **Acta, escudos y más datos** (feature #966, pedida por la web de la liga
      Super Senior; solo campos nuevos, lo de antes no cambia):
      * Cada partido de «resultados» lleva `acta`: la URL absoluta y permanente de
        la página pública `/liga/acta/<id>` (HTML, sin sesión). Muestra el acta
        como la web pública: equipos, horas, sets con los puntos uno a uno,
        tiempos muertos y quién no se presentó, sin árbitros ni correcciones.
        Solo existe con el partido finalizado; si no, 404.
      * La página del acta lleva el marco de la **liga**, no el del club
        organizador (feature #1026): logotipo y nombre de la liga en la cabecera
        y sus colores primario y secundario (opcionales, editables en «Editar
        liga»; sin ellos, la paleta de serie, nunca la del club). El acta
        dentro de la aplicación y la web pública del club no cambian.
      * Cada equipo, en los tres endpoints, lleva `escudo`: la URL pública del PNG
        de su club. Cambia si cambia el escudo.
      * «Jornadas» añade el `estado` de cada jornada (`programada`, `en_juego`
        o `finalizada`) y `calendario` (cruces totales de la liga solo ida y
        cuántos están ya programados).
      * «Resultados» añade `incomparecencia: { ausente }` en un 0-2 por no
        presentado.

### Archivos principales

* `app/admin/ligas/` — `page.tsx`, `LigasExplorer`, `ModalLiga`, `ModalEdicionLiga`, `actions.ts`; y, desde la #829, `[ligaId]/[temporadaId]/page.tsx`, `EdicionLigaExplorer`, `ModalParticipanteLiga`, `ModalPabellonLiga`, `ModalQuitarLiga`; y, desde la #830, `ModalJornadaLiga` y `ListaJornadasLiga`.
* `lib/ligas/generadorJornada.ts` y `jornadasLiga.ts` (generador y validación puros, #830) y `jornadasLigaDb.ts` (lecturas, propuesta, confirmación y borrado).
* `app/arbitro/` (`layout.tsx`, `page.tsx`, `actions.ts`, `cuenta/`) y `components/ligas/` (`PartidosLigaExplorer`, `FilaPartidoLiga`, `ModalResultadoPartidoLiga` con `MarcadorSetEnCurso`, `ResumenFinalizarPartidoLiga`, `TablaSetsLiga` y `ModalActaPartidoLiga`, #876) — área del árbitro y resultados (#831); `lib/ligas/resultadoPartidoLiga.ts` (estados y marcador, puro) y `resultadosLigaDb.ts` (lecturas y escrituras).
* `lib/ligas/arbitrosLiga.ts` (niveles y cobertura de una asignación, puro), `arbitrosLigaDb.ts` (lecturas, escrituras y el filtro SQL del árbitro), `app/admin/ligas/arbitrosActions.ts` y `ModalArbitrosLiga.tsx`, `app/admin/personas/arbitros/[id]/` (`FichaArbitro`, `ModalAsignarArbitro`) y la pestaña Árbitros de `PersonasExplorer` — asignaciones de árbitros (#875).
* `app/admin/ligas/ClasificacionLiga.tsx` y `ModalSorteoLiga.tsx`, `lib/ligas/clasificacion.ts` (cálculo puro) y `clasificacionDb.ts` (lecturas y sorteo) — clasificación de la edición (#832).
* `lib/ligas/apiPublica.ts`, `apiPublicaDb.ts` y `respuestaApiLiga.ts`, y `app/api/ligas/[liga]/[edicion]/` — API pública de la edición (#834).
* `lib/ligas/reglasLiga.ts`, `participantesLiga.ts` y `pabellonesLiga.ts` (validación pura) y `lib/ligas/ligasDeClub.ts` y `edicionLiga.ts` (consultas y escrituras).
* `lib/temporadas/organizadoresDeTemporada.ts` — el logo por organizador.

## Ajustes

**Estado:** Estructura y navegación implementadas (feature #670, épica
#669); Identidad (feature #672), Apariencia (feature #673), General
(feature #674), Administrador (feature #675), Patrocinadores (feature
#812) y KPI (feature #774) implementadas.

- `/admin/ajustes/{identidad,apariencia,general,administrador,patrocinadores,kpi}` (sin
  Información, que el mockup no tiene — retirada en la feature #672),
  una ruta por pestaña (enlaces directos y "atrás" del navegador);
  `/admin/ajustes` abre Identidad.
- Solo el admin (`gestionarClub`), comprobado en el layout y en cada
  pestaña. Entrada en el bloque "Administración" del sidebar y en
  `/admin/mas`.
- Sin pestañas de Temporadas ni Pabellones/Canchas (tienen su módulo).
- **Identidad (feature #672):** escudo e imagen del login (subir,
  sustituir, eliminar; PNG/JPG/WEBP de hasta 10 MB, reducidos en el
  navegador y revalidados por contenido real en el servidor con `sharp`;
  bucket público `club` de Storage), nombre oficial y nombre corto
  (obligatorios), subtítulo, ciudad, email, teléfono, web, descripción,
  datos de registro (CIF —el mismo del responsable del tratamiento—, nº de
  registro, fecha de constitución) y redes (Instagram, X, Facebook,
  YouTube). Datos en solo lectura con "Editar" en un `Modal`; todo queda
  pendiente hasta "Guardar cambios" (pestaña completa), con "Descartar
  cambios" y aviso al salir con cambios sin guardar. Se reflejan en la
  cabecera y el login (nombre corto en grande, lo que lo precede en el
  oficial encima; escudo o `Shield` sin él; foto del login o verde sólido
  sin ella), en el título del navegador y en el favicon
  (`/api/club/icono`, generado del escudo). Bloque "Versión de la
  aplicación": el número de versión de `package.json` y, a su derecha en la misma
  línea, la fecha del despliegue (sin hora), sin entorno ni migración (feature #1075). "Información del
  sistema" del mockup no se implementa (#676 cerrada como no planificada).
- **Aplicación instalable (feature #1015):** cada club se puede instalar en
  el móvil como aplicación (Android: «Instalar aplicación»; iPhone: «Añadir a
  pantalla de inicio»), con su nombre, su escudo y los colores de su paleta.
  `app/manifest.ts` genera `/manifest.webmanifest` (pública) con iconos de
  192 y 512 px de `/api/club/icono`, y `appleWebApp` en la metadata abre en
  iOS a pantalla completa. Sin escudo no hay iconos y no se ofrece instalarla.
  Sin service worker: no hay modo sin conexión ni notificaciones push.
- **Aviso para instalar la app y nombre de la app (feature #1020):** en el
  móvil (`md:hidden`), `AvisoInstalarApp` (login y pantallas con sesión)
  invita a instalarla: en Android/Chrome, botón «Instalar» que lanza el aviso
  nativo (`beforeinstallprompt`); en Safari de iOS, la guía «Compartir ›
  Añadir a pantalla de inicio». No sale si ya está instalada
  (`display-mode: standalone`), y «Ahora no» lo oculta 30 días
  (localStorage). El nombre con el que queda instalada es el campo
  «Nombre de la aplicación» de Ajustes › Identidad (opcional, máx. 30
  caracteres; vacío = nombre corto): `short_name` del manifiesto y título de
  iOS. Entra en la exportación e importación de configuración.
- **Exportar configuración (feature #677):** botón "Exportar
  configuración" en el pie de Identidad (franja sobre "Guardar cambios",
  como en el mockup). Descarga
  `configuracion-<nombre-corto>-<fecha>.json` con los valores **guardados**
  (nunca los pendientes; con cambios sin guardar se avisa) de Identidad,
  Apariencia (paleta, `null` = por defecto) y General (duración por
  defecto de entrenamiento), con formato y versión del esquema. El escudo y
  la imagen del login van incrustados (`data:` URI, recodificados con
  `sharp`); si una no se puede leer, el fichero lo indica para cargarla a
  mano. Sin personas, cuentas, credenciales, datos operativos ni datos del
  responsable del tratamiento. Solo `gestionarClub` (comprobado en
  servidor). Formato en `docs/ARCHITECTURE.md` §"Exportación de
  configuración portable".
- **Importar configuración (issue #725):** botón "Importar configuración"
  junto a "Exportar" (deshabilitado con cambios sin guardar). Carga un
  fichero exportado por otra instalación: valida formato y versión del
  esquema, y cada valor con las mismas reglas que el guardado manual de
  Identidad, Apariencia y General; muestra en un modal lo que cambiaría
  (antes → después) y solo aplica tras confirmar, todo o nada. Las imágenes
  incrustadas se recodifican con `sharp` antes de subirse; una que no venga
  (`null` o `incluida: false`) conserva la actual (con aviso en el segundo
  caso). Si el nombre oficial no termina en el nombre corto, avisa de que
  la cabecera mostrará solo el nombre corto (también en vivo al editar los
  datos del club). Nunca crea usuarios, personas ni datos operativos. Solo
  `gestionarClub` (comprobado en servidor, `POST
  /api/club/importar-configuracion`).
- **Apariencia (feature #673):** siete colores editables — primario
  (`club`), secundario (`competicion`), acento (`ink`, texto principal),
  fondo (`marfil`), tarjetas (`surface`), texto secundario y bordes
  (`line`) —, cada uno con muestra (selector nativo), campo hexadecimal y
  cuentagotas (EyeDropper donde exista). `lima` no se ofrece (sin usos) y
  los semánticos (éxito, error, advertencia, información) no son
  editables. Vista previa con componentes reales (cabecera, sidebar, KPIs,
  "Hoy en el club") y ejemplos de uso con los colores pendientes; "Paleta
  actual" muestra la guardada. Contraste WCAG: un texto por debajo de
  4,5:1 impide guardar; foco/controles y bordes por debajo de 3:1 solo
  avisan (el gris de bordes por defecto ya avisa). "Restaurar paleta de
  colores" carga la de por defecto como pendiente; "Descartar" y
  "Guardar" como en Identidad (aviso al salir incluido). Se guarda en
  `clubes.paleta` (NULL = por defecto) y `app/layout.tsx` la aplica a toda
  la app (login incluido) redefiniendo las variables de `@theme` — desde
  la techdebt #716 ya sin clases de color sueltas que la ignoren. Los
  emails HTML (invitación, recuperación y los cinco de
  `lib/notificarIncidencia.ts`) también la siguen desde la feature #715:
  títulos y enlaces en primario, texto en acento, notas en texto
  secundario, y los avisos con el criterio de la app (secundario al 20 %
  sobre tarjetas, texto en acento).
- **General (feature #674):** zona horaria editable (feature #720): un
  selector con todas las zonas IANA y su desfase actual («Europe/Madrid
  (GMT+02:00)»). Antes de guardar un cambio de zona se confirma en un
  `Modal` que dice cuántos entrenamientos y partidos ya creados a partir de
  hoy conservan su momento real (se verán con la diferencia horaria) y que
  los horarios planificados mantienen su hora en la zona nueva. La zona
  rige todas las fechas y horas de la app, los emails, la web pública y la
  exportación de configuración. Idioma en solo lectura (solo "Español", el
  único implementado). Editable también: duración por defecto de un
  entrenamiento (15–180 minutos, enteros; error explicado
  bajo el campo), que precarga la hora de fin al crear un horario
  planificado de equipo y un entrenamiento puntual — no cambia los
  entrenamientos ya creados. "Cambios sin guardar" y "Guardar
  cambios" con resultado; aviso al salir. Sin "Antelación máxima de
  cancelación" (esa regla no existe: solo se bloquea cancelar lo ya
  terminado, bugfix #146) ni "Organizaciones de competición" (son de
  Temporadas).
- **Marcador en directo, activación por club (feature #1108):** interruptor
  en Ajustes › General, desactivado de entrada y solo para `gestionarClub`.
  Sin las variables `MARCADOR_URL` y `MARCADOR_TOKEN` sale deshabilitado.
- **Anotar y seguir un partido en directo (feature #1109):** con el marcador
  activado, las familias y los entrenadores del equipo tienen «Anotar» desde 60
  minutos antes del partido hasta 4 horas después; una vez empezado, «Seguir en
  directo» (también los deportistas) y «Anotar yo», hasta que termina o pasan
  24 horas. También anotan la familia de un deportista de otro equipo convocado
  y quien lleva el partido por reasignación. Con el partido finalizado no se
  empieza a anotar, pero se puede seguir a quien ya lo hacía. Nada si está
  cancelado, aplazado, por confirmar o es «DESCANSA». Salen en el detalle del
  partido, en «Hoy» de Familia y en `/entrenador/partido/[id]`; abren el
  marcador en otra pestaña con los equipos ya puestos. Un derbi tiene un solo
  marcador. Una competición «sin número fijo» de sets va como amistoso, y un
  partido sin competición, a 5 sets.
- **Escudos en el marcador (feature #1122):** al anotar, cada equipo lleva su
  escudo: el propio, el de Ajustes › Identidad (en un derbi, los dos); el rival
  de federación o de una liga del club, el que ya esté guardado. Sin escudo para
  un rival escrito a mano, de un organizador sin escudos o aún no descargado, ni
  para el club si tiene el escudo inicial. Un partido ya creado en el marcador
  conserva los de la primera vez.
- **Resultado provisional y cronología (feature #1110):** al terminar un partido
  anotado en el marcador, su resultado sale solo entre los jugados con la
  etiqueta «Provisional» (Inicio, Partidos, calendario y «Hoy»), hasta que llega
  el de la federación o se pone uno a mano. No cambia el estado del partido, la
  clasificación, la pestaña Resultados ni los avisos de partidos sin resultado, y
  no sale en la web pública. «Ver cronología», en el detalle, enseña los puntos,
  los tiempos muertos y las horas de cada set a las familias, deportistas y
  entrenadores del equipo y a Administración, también con el resultado oficial
  (avisa si es otro) y con el marcador desactivado. Un partido dejado a medias
  guarda su cronología a las 24 horas, sin resultado. En los partidos sin
  federación, «Gestionar partido» propone el resultado del marcador y se guarda
  solo si alguien lo confirma.
- **Administración (feature #675; pestaña renombrada de «Administrador» en
  la #879, misma ruta `/admin/ajustes/administrador`):** la cuenta de quien está en la
  sesión. Nombre y apellidos editables (el usuario de acceso se recalcula
  y se avisa de ello). El correo solo cambia en dos pasos (feature #1084),
  para que una sesión abierta ajena no baste: al guardar uno nuevo se envía
  al correo actual un enlace (24 h) para aprobarlo — «Aprobar el cambio» en
  `/aprobar-cambio-email` —, y después otro (24 h) a la dirección nueva —
  «Confirmar correo» en `/confirmar-email` —; al confirmarlo se avisa a la
  anterior. Entretanto queda «pendiente de aprobar» o «Pendiente de
  confirmar» (rutas públicas; un enlace nuevo anula los anteriores; la cuenta
  de Google vinculada se mantiene). Una cuenta sin correo no puede pedirlo:
  lo cambia el club desde su ficha. Techdebt #1039: como mucho 3 cambios por
  hora por cuenta y 3 por dirección de destino («Se han pedido demasiados
  cambios de correo…»), y si el correo ya tiene otra cuenta la respuesta es
  la misma que con uno libre (al aprobarlo no se le envía nada), para que no
  se pueda averiguar qué correos están registrados. Métodos de acceso
  reales (Google y/o contraseña) solo informativos; "Cambiar contraseña"
  solo con contraseña local, y envía el enlace de recuperación de siempre
  — con solo Google no hay formulario de contraseña. Nunca se muestran
  contraseñas, hashes ni tokens. "Descartar"/"Guardar cambios" y aviso al
  salir, como en las demás pestañas. **Protección de datos (feature #879):**
  bloque con el email de contacto de protección de datos del club
  (`clubes.email_proteccion_datos`, el que muestra la política de privacidad)
  y un lápiz que abre un `Modal` para cambiarlo. Guardar actualiza la columna
  y, en la misma transacción, publica una versión nueva de la política
  (`textos_legales`: la vigente con el email antiguo sustituido, `version`
  siguiente), así que todas las personas tienen que volver a acusarla; el
  modal lo avisa. Sin cambios no publica nada. Solo `gestionarClub`.
  **Uso del almacenamiento (techdebt #914):** bloque de solo lectura con
  lo que ocupan la base de datos y los archivos (Storage) frente al plan
  gratuito (500 MB y 1 GB; desde el 80 %, en rojo y «Cerca del límite») y
  lo que más ocupa: las tablas más grandes con sus filas y cada bucket con
  sus archivos (`uso_almacenamiento()`). Sin Storage, «No disponible».
  **Equipo de administración:** el
  resto de personas de alta con rol admin, secretaría, dirección técnica,
  material o tesorería — no tenían ninguna pantalla en la que editarse —,
  con el lápiz (`ModalEditarDatosPersonales`) y la llave de restablecer
  contraseña de Personas. Pulsar una muestra su resumen en la columna
  derecha, con lo que puede y no puede hacer (de `PERMISOS_POR_ROL`). Sin
  cambiar roles, altas ni bajas (siguen en Personas). La cuenta propia
  usa las mismas piezas y acciones que "Mi cuenta" (feature #723).
- **KPI (feature #774):** visitas de la web pública
  (`rotamos.github.io/<slug>/`) de los últimos 7 y 30 días: una franja con
  el total de cada periodo (`KpiCard compacta`) y una tabla con Partidos,
  Clasificación y Total (`DataTable`). Sin ninguna visita registrada,
  `EmptyState` «Todavía no hay visitas». Es un recuento agregado y
  orientativo, sin cookies ni datos de quien visita (ver «Web pública de
  partidos»). Solo lo ve quien gestiona el club.
- **Patrocinadores (feature #812):** lista de los patrocinadores del club
  en su orden — logotipo, nombre, descripción, dirección, persona de
  contacto, teléfono, email y web —, con «Activo» (interruptor que actúa al
  momento: desactivado se conserva pero no se muestra), lápiz y `⋮`
  («Subir», «Bajar» y «Eliminar», este con confirmación; borra también el
  logotipo). «Añadir patrocinador» y el lápiz abren un `Modal`: logotipo,
  nombre y web obligatorios (marcados con `*`); descripción, dirección,
  persona de contacto, email y teléfono opcionales; «Al pulsar el
  logotipo» (abrir la web o nada) y «Acción de contacto» (web, email,
  teléfono o ninguna, solo hacia un dato rellenado). Se valida nombre,
  web, email y teléfono en el formulario y otra vez en el servidor; cada
  acción guarda al momento y muestra su mensaje de guardado o error. El
  logotipo usa el mismo mecanismo que el escudo (PNG/JPG/WEBP reducido en
  el navegador, revalidado con `sharp`, PNG de 512 px en el bucket `club`).
  Los activos se muestran en el login (feature #813, ver Autenticación) y
  en la cabecera (feature #814, ver «Patrocinadores en la cabecera» en Mi cuenta)
  y en el pie (feature #815, ver «Patrocinadores en el pie» en Mi cuenta).
  Sobre la lista, el interruptor «Orden aleatorio» (feature #819, solo con
  patrocinadores; actúa al momento): desactivado (por defecto), login,
  cabecera y pie los muestran en el orden de la lista; activado, en un
  orden distinto en cada carga de página (al navegar dentro de una misma
  área, la cabecera y el pie conservan el suyo hasta recargar). La lista de
  Ajustes y «Subir»/«Bajar» no cambian. No entran en
  «Exportar/Importar configuración» (ni los patrocinadores ni esta opción).
  Si el archivo de un logotipo no carga (feature #816), en su lugar se lee
  el nombre del patrocinador en el login, la cabecera y el pie, y «Logotipo
  no disponible» en esta lista, en vez del icono de imagen rota.
- Código en `app/admin/ajustes/`.

## Mi cuenta (feature #723)

- **Cabecera:** en las cuatro áreas (Admin, Entrenador, Deportista,
  Familia), desktop y móvil, a la derecha un avatar con las iniciales, el
  nombre y el rol principal de la sesión y un `⌄` (en lugar de "Hola,
  {nombre}" y del botón "Cerrar sesión"); en móvil, solo el avatar con las
  iniciales (feature #814). Abre un menú con "Mi cuenta" y
  "Cerrar sesión", que se cierra con Escape, con un clic fuera y al elegir,
  y se maneja con teclado. "Privacidad" sigue en sidebar, "Más" y pie.
- **Patrocinadores en la cabecera** (feature #814): en las cuatro áreas,
  desktop y móvil, «Patrocinadores» (icono de apretón de manos con el
  rótulo debajo; en móvil solo el icono) justo a la izquierda del perfil. Abre una modal con los
  patrocinadores activos en su orden (en escritorio, hasta 3 en lista; de 4
  a 6 en dos columnas y desde 7 en tres, con la modal más ancha):
  logotipo (enlazado a la web salvo
  «Al pulsar el logotipo: Nada»), nombre, descripción y contacto
  (dirección, persona de contacto, teléfono, email y web), con el dato de
  la «Acción de contacto» como enlace (web en pestaña nueva, `mailto:` o
  `tel:`; ninguno con «Ninguna»). Se cierra con la X, «Cerrar», Escape o
  pulsando fuera, y el foco vuelve al botón. Sin patrocinadores activos, o
  si fallan al cargarse, el botón no aparece (se carga aparte, sin retrasar
  la cabecera); los cambios de Ajustes › Patrocinadores se ven al navegar.
  Código en `components/patrocinadores/` (`PatrocinadoresCabecera`,
  `BotonPatrocinadores`, `LineasContactoPatrocinador`).
- **Patrocinadores en el pie** (feature #815): en las cuatro áreas, al
  final del contenido de todas las pantallas (antes del enlace de
  privacidad, donde lo hay) y separada por una línea, una franja con los
  logotipos de los patrocinadores activos en su orden, enlazados a su web
  en una pestaña nueva salvo «Al pulsar el logotipo: Nada». Logotipos más
  pequeños que en el login (40 px de alto en móvil, 48 px en escritorio y
  32 px con poca altura de pantalla); hasta 8 a la vez en escritorio y 3 en
  móvil, menos si el ancho no da; si no caben todos, el mismo carrusel por
  grupos del login (5 s, puntos, pausa con ratón/foco, deslizar con el dedo,
  quieto con «reducir animaciones»). Va en el flujo de la página, no flota:
  en móvil queda por encima de la barra de navegación inferior. Sin
  patrocinadores activos, o si fallan al cargarse, no aparece ni la línea
  (se carga aparte, sin retrasar el contenido). Código en
  `components/patrocinadores/PatrocinadoresPie.tsx` y
  `FranjaPatrocinadores.tsx` (la franja, reutilizada tal cual en la web
  pública, bugfix #823).
- **"Más"** de Admin y Entrenador: fila "Mi cuenta".
- **Pantalla** (`/admin/cuenta`, `/entrenador/cuenta`, `/deportista/cuenta`,
  `/familia/cuenta`, cada una en el layout de su área): lo mismo que la
  cuenta propia de Ajustes › Administrador, para cualquier rol y siempre la
  cuenta de la sesión — nombre y apellidos (el usuario de acceso se
  recalcula), correo con cambio aprobado desde el actual y confirmado desde
  el nuevo (`/aprobar-cambio-email` y `/confirmar-email`), métodos de acceso reales (informativos), "Cambiar
  contraseña" (enlace de recuperación) solo con contraseña local —
  deshabilitado con el motivo si no hay correo —, «Verificación en dos
  pasos» (estado; sin activar, el alta con QR, clave, primer código y
  códigos de recuperación; activada, códigos nuevos y «Desactivar», ambos con
  un código de la app o de recuperación, y sin «Desactivar» para los roles
  que la tienen obligatoria), «Sesiones en otros dispositivos» («Cerrar las
  demás sesiones», con confirmación y para cualquier cuenta) y la columna Resumen con
  lo que puede hacer (lo que no puede hacer, solo el administrador). "Descartar"/"Guardar cambios" y aviso al
  salir. Sin teléfono, contacto, dirección, DNI ni nacimiento, ni cambiar
  roles o darse de baja.
- El nombre se escribe con la función SQL `actualizar_nombre_cuenta_propia`
  (la RLS de `personas` solo deja actualizar a quien gestiona personas).
  Las acciones rechazan una cuenta inactiva o que aún debe cambiar su
  contraseña inicial; `proxy.ts` sigue bloqueando la pantalla en ese caso
  y con el acuse de privacidad pendiente.
- Código en `components/cuenta/`, `components/ui/MenuUsuario.tsx`,
  `lib/cuentaPropia.ts` y `lib/actions/cuentaPropia.ts`.

---

# Arquitectura técnica

## Stack

- Next.js
- React
- TypeScript
- PostgreSQL
- Supabase
- Tailwind CSS

---

## Persistencia

**Estado:** Híbrido

| Módulo | Tecnología |
|---|---|
| Acceso a datos (tablas, todas las lecturas y escrituras) | Driver `pg` |
| Autenticación: login (email/usuario y Google), cierre de sesión, recuperación, restablecimiento e invitación | Identidad propia (`usuarios.username`, `credenciales_usuario` con la contraseña y el `google_id`, `sesiones_autenticacion`, `tokens_credencial`) — Google vía OAuth 2.0 propio (`lib/auth/google.ts`), sin Supabase Auth |
| Fotos de incidencias | Supabase Storage, bucket privado, solo desde el servidor (service role): subida, URL firmada para verla, descarga para adjuntarla al email (techdebt #590). Se reducen en el navegador y el servidor las recodifica con `sharp` a JPEG de 1600 px como máximo y sin metadatos EXIF (techdebt #906) |

La estrategia de migración completa se documenta en `docs/DATABASE.md`.

---

# Integración continua

**Estado:** Operativa

### Incluye

- Vitest
- Tests de integración
- Tests de componentes
- GitHub Actions
- Supabase local para pruebas

La estrategia completa está documentada en `docs/TESTING.md`.

---

# Funcionalidades pendientes

Este documento **no mantiene backlog**: el trabajo pendiente son las issues de GitHub (proyecto «Voleibol App»). Ver `docs/TODO.md` para orientarse.

---

# Criterio editorial

Cada sección debe responder únicamente a tres preguntas:

1. ¿Existe la funcionalidad?
2. ¿Qué hace?
3. ¿Dónde está implementada?

No añadir aquí:

- Bugs corregidos
- Decisiones descartadas
- Cronología de desarrollo
- Explicaciones de migraciones
- Narrativa de issues
