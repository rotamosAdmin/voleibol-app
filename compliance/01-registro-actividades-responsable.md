# Registro de actividades de tratamiento del responsable (art. 30.1 RGPD)

> Plantilla orientativa, una por club. Revisar con un profesional de
> protección de datos antes de usarla con datos reales.

## Responsable del tratamiento

| Campo | Valor |
|-------|-------|
| Nombre del club | `{{nombre}}` |
| Razón social | `{{razon_social}}` |
| CIF | `{{cif}}` |
| Domicilio | `{{domicilio}}` |
| Contacto de protección de datos | `{{email_proteccion_datos}}` |
| Delegado de protección de datos (DPD) | `{{dpd_contacto}}` (si no hay, "No designado": un club deportivo aficionado no está obligado por el art. 34 LOPDGDD) |
| Encargada del tratamiento | `{{encargada_nombre}}`, desarrolladora de la aplicación Rotamos (ver [02](02-registro-actividades-encargado.md) y [04](04-plantilla-contrato-encargo.md)) |

Versión del registro: `{{fecha}}`.

## Criterios comunes a todas las actividades

- **Bases legales decididas** (épica #572):
  - La gestión deportiva se basa en la **relación con el club**
    (inscripción como socio o deportista; art. 6.1.b RGPD) y, para lo que
    exige la federación, en una **obligación legal** (art. 6.1.c RGPD, Ley
    39/2022 del Deporte y normativa federativa). **No** se basa en el
    consentimiento.
  - No hay comunicaciones no esenciales, publicación de fotos ni datos de
    salud. Por eso hoy no se pide ningún consentimiento opcional.
  - Al darse de alta se pide un **acuse de información**, no una
    aceptación. **Implementado** en #578 (`aceptaciones_textos_legales`).
- **Menores (art. 7 LOPDGDD).**
  - Los menores de 14 años **no tienen cuenta**: actúa por ellos su tutor.
    **Implementado** en #579 (alta sin cuenta y cuenta imposible antes de
    los 14). Desde #622 la fecha de nacimiento es opcional: sin ella solo
    tiene cuenta si el club declara que ya ha cumplido 14; si no, cuenta
    como menor. El tutor responde la
    asistencia por ellos (y por los hijos de 14 o más): **implementado** en
    #580, queda registrado quién respondió (`respondido_por`).
  - Desde los 14 años pueden tener cuenta propia.
- **Transferencias internacionales**: ver
  [05-proveedores-subencargados.md](05-proveedores-subencargados.md).
- **Plazos de conservación**: ver
  [09-politica-conservacion.md](09-politica-conservacion.md).
- **Medidas de seguridad**: ver
  [06-analisis-riesgos-eipd.md](06-analisis-riesgos-eipd.md), apartado
  "Medidas".
- **Destinatarios comunes**: la encargada y sus subencargados (Supabase,
  Vercel, proveedor de email), solo para prestar el servicio.
- **Publicación sin datos personales (#834)**: la API pública de las ligas del
  club (`/api/ligas/…`, sin autenticación) expone jornadas, resultados y
  clasificación con nombres de equipos y clubes; nunca personas (ni árbitros
  ni deportistas). Un test (`tests/api/ligasPublica.test.ts`) comprueba que
  no sale ningún dato personal. Si algún día un nombre de equipo identificara
  a una persona, revisar este punto.

---

## A1 · Deportistas y equipos

| Campo | Contenido |
|-------|-----------|
| Finalidad | Organizar la actividad deportiva del club: equipos, plantillas, posiciones, entrenamientos, partidos, convocatorias y asistencia. |
| Interesados | Deportistas, incluidos menores de edad. |
| Categorías de datos | Identificativos (nombre); fecha de nacimiento, de la que se derivan la categoría y la edad; contacto (teléfono, email, dirección); equipo y posición; asistencia a entrenamientos y partidos, con el motivo de la ausencia si se indica; lecturas de los mensajes del entrenador. |
| Tablas | `personas`, `persona_roles`, `usuarios`, `equipo_deportistas`, `equipo_deportista_posiciones`, `asistencias_evento`, `convocatorias_partido`, `mensajes_equipo_lecturas`. |
| Base legal | Art. 6.1.b RGPD: relación del deportista con el club. |
| Quién accede | Administración y secretaría del club (matriz de permisos, #581); el propio deportista con cuenta; su tutor. El director técnico (#603) ve el nombre de los deportistas en las plantillas de equipo, como dato deportivo, pero no su contacto, fecha de nacimiento ni DNI (no entra en Personas). Los entrenadores (#605) ven, de los deportistas de sus equipos, la categoría del equipo, la edad (nunca la fecha de nacimiento) y el teléfono de sus tutores; ni DNI, ni dirección, ni email. |
| Datos especiales | Ninguno. El campo libre `asistencias_evento.motivo` podría recibir datos de salud ("lesión", "enfermo"): ver el riesgo R4 en [06](06-analisis-riesgos-eipd.md). |
| Conservación | Ver [09](09-politica-conservacion.md), actividad A1. |

## A2 · Tutores y familias

| Campo | Contenido |
|-------|-----------|
| Finalidad | Relacionar a cada deportista con sus tutores para contactar con ellos, permitirles seguir la actividad de sus hijos y, para los menores de 14, actuar en su nombre. |
| Interesados | Padres, madres y tutores legales. |
| Categorías de datos | Identificativos y de contacto (nombre, teléfono, email, dirección); vínculo familiar y contacto principal; observaciones de la familia. |
| Tablas | `personas`, `persona_roles` (rol `tutor`), `familias`, `familia_tutores`, `familiares_deportista`, `usuarios`. |
| Base legal | Art. 6.1.b RGPD: relación con el club derivada de la inscripción del menor; art. 7 LOPDGDD para la representación del menor de 14. |
| Quién accede | Administración y secretaría del club; el propio tutor; los entrenadores, solo el teléfono del tutor de sus deportistas (#605), sin su nombre ni ningún otro dato. |
| Conservación | Ver [09](09-politica-conservacion.md), actividad A2. |

## A3 · Licencias y competición

| Campo | Contenido |
|-------|-----------|
| Finalidad | Tramitar las licencias federativas e inscribir a los equipos en las competiciones; consultar los calendarios, resultados y clasificaciones de la federación y de otros organizadores (ADS Sierra, en su web de Clupik). |
| Interesados | Deportistas, entrenadores y delegados con licencia. |
| Categorías de datos | DNI/NIE y fecha de nacimiento (datos federativos). Los calendarios, resultados y clasificaciones que se sincronizan de la federación o de otro organizador son datos de **equipos**, no de personas. |
| Tablas | `datos_federativos_persona` (DNI, separado de `personas` en #582); `competiciones`, `partidos`, `clasificaciones`, `catalogo_competiciones_proveedor`, `historial_sincronizaciones_competicion`. |
| Base legal | Art. 6.1.c RGPD: obligación legal derivada de la normativa deportiva y federativa; art. 6.1.b RGPD para la inscripción. |
| Destinatarios | La federación correspondiente, al tramitar la licencia, **fuera de la app** (la app no envía datos personales a la federación, solo los lee). |
| Quién accede | Administración y secretaría (rol `secretaria`, #581). El DNI se muestra enmascarado a todos salvo al editar (#581). |
| Conservación | Ver [09](09-politica-conservacion.md), actividad A3. |

## A4 · Personal técnico y junta

| Campo | Contenido |
|-------|-----------|
| Finalidad | Gestionar a entrenadores, director técnico, responsable de material, árbitros de las ligas del club y administración: asignación de equipos, cuadrante de entrenamientos, reasignaciones, cancelaciones y operaciones (incidencias, tareas, solicitudes). |
| Interesados | Entrenadores, miembros de la junta y voluntarios con rol en la app. |
| Categorías de datos | Identificativos y de contacto; rol; equipos asignados; historial de reasignaciones y cancelaciones; operaciones creadas, asignadas o resueltas por cada persona; fotos de incidencias de material y de la checklist de cierre del pabellón (se guardan recodificadas y sin metadatos EXIF: no llevan ubicación GPS, fecha exacta ni modelo del teléfono, #906). |
| Tablas | `personas`, `persona_roles`, `usuarios`, `equipos`, `sesiones`, `historial_reasignaciones`, `historial_cancelaciones`, `operaciones`, `historial_operaciones_responsable`, `incidencias` (y el bucket `incidencias` de Supabase Storage), `liga_arbitros_asignaciones` (qué liga, jornada o partidos arbitra cada árbitro, #875), `liga_partidos` (acta del partido, #876: árbitro que lo inicia y que lo finaliza, y hora de inicio y fin del partido y de cada set) `liga_partidos_correcciones` (quién corrigió un resultado ya finalizado y cuándo, #876) y `liga_partidos_puntos` (marcador tras cada punto anotado y su hora, sin datos personales, #876); `partidos.acta_liga` (#877: copia del acta de un partido de liga en el club, con el nombre del árbitro y de quien corrigió; la web pública la publica **sin** esos nombres). |
| Base legal | Art. 6.1.b RGPD: relación de voluntariado o colaboración con el club. |
| Quién accede | Administración del club; el director técnico (#603), lo deportivo (equipos, cuadrante, reasignaciones, estadísticas por entrenador) y las operaciones de su área, las asignadas a un director técnico o abiertas por uno; el responsable de material (#604), las estadísticas por entrenador (balones perdidos) y las operaciones de material (área "Material", incidencias de material, asignadas a un responsable de material o abiertas por uno), el árbitro (#831, #875, #876), solo los partidos de las ligas del club que tiene asignados (equipos, fechas, resultados y el acta del partido, con el nombre de quien arbitró y de quien corrigió un resultado), sin ningún dato personal de deportistas; sin datos personales de los deportistas; cada persona, a lo suyo. |
| Conservación | Ver [09](09-politica-conservacion.md), actividad A4. |

## A5 · Comunicaciones

| Campo | Contenido |
|-------|-----------|
| Finalidad | Comunicaciones **esenciales** de la actividad: invitación a la app, recuperación de contraseña, aprobación y confirmación de un cambio de email de la cuenta (la aprueba el email de quien lo pide, la confirma el nuevo y se avisa al anterior, #675 y #1084), avisos de incidencias y mensajes del entrenador a su equipo. No hay comunicaciones comerciales ni boletines. La recuperación de contraseña de una cuenta sin email propio va al email de contacto de la persona o, si tampoco lo tiene, a los de sus tutores (#646): el correo dice de qué cuenta se trata (nombre y usuario). |
| Interesados | Usuarios de la app (deportistas de 14 o más, tutores, personal técnico). |
| Categorías de datos | Email, nombre, contenido del mensaje, fecha de lectura. |
| Tablas | `mensajes_equipo`, `mensajes_equipo_destinatarios`, `mensajes_equipo_lecturas`; el email sale por `lib/email/transportador.ts`. |
| Base legal | Art. 6.1.b RGPD: necesarias para la relación con el club y para el funcionamiento de la cuenta. |
| Destinatarios | El proveedor de email, Brevo (UE, con DPA), desde la #586. |
| Conservación | Ver [09](09-politica-conservacion.md), actividad A5. |

## A6 · Seguridad y registros de la app

| Campo | Contenido |
|-------|-----------|
| Finalidad | Autenticar a los usuarios, mantener la sesión, proteger las cuentas frente a accesos indebidos y dejar evidencia de las acciones relevantes. |
| Interesados | Usuarios de la app. |
| Categorías de datos | Email o nombre de usuario; hash de la contraseña; identificador de Google si se usa el inicio de sesión con Google; verificación en dos pasos, si la tiene (el secreto TOTP cifrado, el último código aceptado y el hash de los códigos de recuperación, #1056); último acceso; tokens de sesión, invitación, recuperación, cambio de email y del login pendiente del código (solo su hash; el de cambio de email guarda también el email nuevo pendiente de confirmar, #675); intentos de acceso de cuentas bloqueadas; fallos de login y solicitudes de recuperación de las últimas 24 horas para limitar intentos, solo con hashes de la cuenta y de la IP (#654); registros técnicos del hosting (IP, user agent). Acuses de información con IP y user agent (#578). Auditoría de cambios en datos personales y de los accesos al DNI completo, con el DNI enmascarado y sin contraseñas (#584). |
| Tablas | `usuarios`, `credenciales_usuario`, `sesiones_autenticacion`, `tokens_credencial`, `historial_intentos_acceso_bloqueado`, `intentos_acceso`. |
| Cookies | Solo técnicas: `__Host-sesion` (sesión: caduca a los 14 días sin usarla y a los 90 como mucho; la cookie dura esos 90 días con "recordarme"), la cookie de estado de Google OAuth (10 minutos) y `__Host-verificacion` (login pendiente del código de la verificación en dos pasos, 10 minutos, #1056). No hay analítica ni publicidad. |
| Base legal | Art. 6.1.b RGPD para la autenticación; art. 6.1.f RGPD (interés legítimo en la seguridad del servicio) y art. 6.1.c en relación con el art. 32 RGPD para los registros de seguridad. |
| Destinatarios | Google, como responsable independiente, solo si el usuario elige iniciar sesión con Google. |
| Conservación | Ver [09](09-politica-conservacion.md), actividad A6. |

## A7 · Economía (pendiente)

Llegará con el módulo de cuotas, que todavía no existe. Cuando exista, se
añadirá aquí (cuotas, domiciliaciones, IBAN) con base legal art. 6.1.b y
6.1.c RGPD y acceso exclusivo de tesorería.
