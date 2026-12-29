# Política de conservación de datos

> **Propuesta orientativa**: los plazos deben validarse con un profesional
> de protección de datos y con la normativa de la federación
> correspondiente. Es la referencia para la auditoría (#584) y para la
> baja, supresión y purga (#585), que la app aplica con
> `purgar_datos_vencidos()` (ver docs/DATABASE.md). La purga se dispara
> cada día (03:45) desde un workflow de GitHub Actions, lanzado por cron-job.org, que llama a los dos
> clubes (docs/CI.md §«Tareas programadas»).
> Los registros técnicos de Vercel y el futuro módulo de cuotas (A7) quedan
> fuera: los fija el proveedor y el módulo, respectivamente.

## Principios

- **Limitación del plazo** (art. 5.1.e RGPD): los datos se conservan solo
  mientras son necesarios para su finalidad.
- **Bloqueo** (art. 32 LOPDGDD): cuando se cumple la finalidad, los datos
  no se borran de inmediato si pueden exigirse responsabilidades. Se
  **bloquean**: quedan fuera del uso ordinario y solo a disposición de
  jueces, tribunales, el Ministerio Fiscal y la autoridad de protección de
  datos. Cuando vencen esos plazos, se **suprimen**.
- **Borrado en tres niveles** (épica #572, implementación en #585):
  1. **Baja lógica**: la persona deja de estar activa y su histórico se
     mantiene.
  2. **Supresión**: anonimización más bloqueo (copia en
     `datos_bloqueados_persona`), cuando la pide el interesado o termina la
     finalidad. El histórico deportivo (asistencias
     y resultados) se conserva **anonimizado**, sin romper sesiones ni
     partidos.
  3. **Purga física**: cuando vence el plazo de bloqueo.

## Plazos por actividad

Las actividades A1-A7 son las del
[registro de actividades](01-registro-actividades-responsable.md).

| Actividad / datos | Uso activo | Bloqueo tras la baja | Fundamento del plazo de bloqueo |
|-------------------|------------|----------------------|---------------------------------|
| **A1 · Deportistas**: identificativos, contacto, equipo, posición (`personas`, `persona_roles`) | Mientras la persona pertenezca al club | **5 años**, después se suprime | Prescripción de las acciones personales (art. 1964.2 Código Civil) |
| **A1 · Asistencia y convocatorias** (`asistencias_evento`, `convocatorias_partido`), incluido `motivo` | La temporada en curso y la siguiente | **No se bloquea**: tras ese plazo se borra `motivo`. La asistencia y la convocatoria se conservan ligadas a la persona mientras esté en el club (son su historial deportivo y alimentan sus estadísticas) y se anonimizan al suprimirla | Sin obligación legal de conservarla; es histórico deportivo |
| **A2 · Tutores y familias** (`familias`, `familia_tutores`, `familiares_deportista`) | Mientras algún hijo pertenezca al club | **5 años** | Ídem A1 |
| **A3 · Datos federativos** (DNI, fecha de nacimiento: `datos_federativos_persona`) | Mientras la licencia esté vigente | **5 años** (validar con la normativa federativa) | Ídem A1 y obligaciones federativas |
| **A4 · Personal técnico**: identificativos, rol, equipos | Mientras colabore con el club | **5 años** | Ídem A1 |
| **A4 · Historiales** (`historial_reasignaciones`, `historial_cancelaciones`, `historial_operaciones_responsable`, y las operaciones, incidencias y cierres de pabellón que aún queden) | 2 temporadas | Anonimizar a la persona después (quién la abrió, reportó, resolvió, tenía asignada o cerró el pabellón) | Sin obligación legal; trazabilidad operativa |
| **A4 · Operaciones resueltas** (`operaciones` salvo alertas, con sus `incidencias` y su historial de responsables) | 2 temporadas desde que se resolvieron | Se **resumen por temporada** (`operaciones_resumen_temporada`: tipo, área, pabellón y cancha, cuántas, tiempo de resolución y balones que faltaban) y se borra el detalle. Una incidencia con la foto aún en Storage espera a que se borre la foto. Las abiertas no se borran nunca | Sin obligación legal; el resumen basta para ver la evolución del club |
| **A4 · Alertas automáticas resueltas** (`operaciones` de tipo alerta) | 3 meses desde que se resolvieron | Borrar, sin resumen. Se quedan las que volverían a saltar al borrarlas: la de una invitación que sigue sin aceptarse y, hasta las 2 temporadas, las de un partido | Sin obligación legal; solo avisan de algo puntual |
| **A4 · Árbitros de la liga** (`liga_partidos.arbitro_*`, `liga_partidos_correcciones.persona_id`, `liga_arbitros_asignaciones`) | Las ediciones de la temporada en curso y la anterior | Anonimizar a la persona en los partidos y las correcciones del acta, y borrar las asignaciones, en las ediciones de temporadas anteriores | Sin obligación legal; el acta se conserva sin ellos |
| **A4 · Fotos de incidencias** (bucket `incidencias`) | Hasta resolver la incidencia | Borrar **1 año** después de resolverla. Ya se borran al eliminar la incidencia | Sin obligación legal |
| **A4 · Fotos de la checklist de cierre** del pabellón (bucket `incidencias`, carpeta `cierres/`) | Comprobar que el pabellón se cerró bien | Borrar **1 mes** después de subirla, también las que no llegaron a un cierre completado | Sin obligación legal; un mes basta para revisar el cierre |
| **A5 · Mensajes del entrenador** y sus lecturas (`mensajes_equipo`, `mensajes_equipo_destinatarios`, `mensajes_equipo_lecturas`) | Hasta que expiran y termina la temporada | Borrar al cerrar la temporada siguiente | Sin obligación legal |
| **A6 · Sesiones** (`sesiones_autenticacion`) | Hasta su caducidad (14 días sin usarla y 90 como mucho desde que se abrió, #1042) o el cierre de sesión | Borrar al caducar | — |
| **A6 · Tokens** (`tokens_credencial`) | Hasta su uso o caducidad (7 días la invitación, 1 hora la recuperación, 24 horas cada paso del cambio de email (aprobación y confirmación), 10 minutos el login pendiente del código de la verificación en dos pasos). Un enlace nuevo del mismo tipo y fijar la contraseña los dan por usados (#1042) | Borrar a los 30 días de usarse o caducar | — |
| **Visitas de la web pública** (`visitas_web_publica`, #774): recuento agregado por página y día, sin datos de quien visita | — | **12 meses**; los borra la purga diaria | Estadística de uso, sin datos personales |
| **A6 · Intentos de acceso bloqueado** (`historial_intentos_acceso_bloqueado`) | — | **1 año** | Interés legítimo en la seguridad |
| **A6 · Límite de intentos** (`intentos_acceso`, #654): fallos de login, bloqueos, solicitudes de recuperación y solicitudes de cambio de email (#1039), solo con hashes de la cuenta, de la IP o de la dirección de destino | Lo que dura el bloqueo más largo (24 horas) | Borrar a las **24 horas**; lo hace la propia app al registrar cada intento | Interés legítimo en la seguridad (evitar el robo de cuentas y el abuso del envío de emails) |
| **A6 · Registros técnicos del hosting** (Vercel) | Los que fije el proveedor | — | Configuración del proveedor: Vercel fija la retención de sus registros según el plan |
| **A6 · Acuses de información** (#578, `aceptaciones_textos_legales`) | Mientras exista la cuenta | **3 años** tras la baja | Prescripción de las infracciones muy graves (art. 78 LOPDGDD): es la prueba de haber informado |
| **A6 · Auditoría de datos personales** (`auditoria_datos_personales`, #584): cambios en datos personales y accesos al DNI completo | — | **3 años** desde cada registro, también si la persona se ha suprimido (la auditoría guarda el DNI enmascarado y nunca contraseñas) | Ídem: prueba ante reclamaciones (art. 78 LOPDGDD) |
| **Cuenta de usuario** (`usuarios`) sin otra finalidad | Mientras la persona tenga rol activo | Desactivar con la baja; suprimir con la persona | — |
| **Credenciales de la cuenta** (`credenciales_usuario`, #1041): hash de la contraseña, cuenta de Google y verificación en dos pasos (secreto cifrado, último paso y hashes de los códigos de recuperación, #1056) | Mientras exista la cuenta; la verificación, hasta que la persona la desactive o el club se la quite (se borra en el acto) | Se borran con ella (`ON DELETE CASCADE`), también al suprimir a la persona. No se copian a `datos_bloqueados_persona` | — |
| **Invitación no aceptada** | — | **No se borra sola**: a los 30 días se genera una alerta en Operaciones para que el admin decida si reenviarla, dar de baja o suprimir (#585) | La base legal es la inscripción, no la aceptación |
| **A7 · Economía** (futuro módulo de cuotas) | Mientras dure la relación | **6 años** | Art. 30 del Código de Comercio y normativa tributaria (validar) |

## Lo que crece con el uso y no tiene datos personales

Cada tabla o bucket que crece con la actividad tiene su regla (techdebt
#914): la aplica la purga diaria o se conserva a propósito. El plazo «2
temporadas» es el mismo de A1 y A4: lo anterior al inicio de la última
temporada cerrada. Así, al cerrar una temporada siguen disponibles todos sus
datos (para su memoria, #915) y se purga la anterior a ella.

| Datos | Regla |
|-------|-------|
| Historiales técnicos: `historial_balones` (cada cambio del contador), `historial_cierres_automaticos`, `historial_sincronizaciones_competicion` | Borrar a las **2 temporadas**. Los balones que faltaban quedan en el resumen de operaciones y los perdidos, en cada sesión |
| Resumen de operaciones (`operaciones_resumen_temporada`) | **Se conserva**: una fila por temporada y combinación, sin personas |
| Cierres de pabellón (`cierres_pabellon`, `cierres_pabellon_items`) | **Se conservan** (qué se marcó cada día), sin personas a las 2 temporadas (A4) y sin fotos al mes |
| Histórico deportivo: `eventos`, `sesiones`, `partidos`, `evento_canchas`, `horarios_ocurrencias_canceladas`, `equipos` y sus plantillas (`equipo_deportistas`, `equipo_deportista_posiciones`) | **Se conserva** a propósito: es el historial del club y ocupa poco. Las personas, según A1 |
| Marcador en directo (`marcadores_partido`, feature #1109): el partido del marcador con el que se anotó cada partido, con su estado, su clave de edición, el resultado y la cronología (puntos, tiempos muertos y horas, feature #1110), sin datos de personas ni de quién anotó | **Se conserva** con el partido, como histórico deportivo, y se borra con él: una fila por partido anotado. La clave de edición se borra a las 24 horas del partido |
| Liga: `liga_ediciones`, `liga_jornadas`, `liga_jornada_equipos`, `liga_participantes`, `liga_sorteos`, `liga_partidos` y su acta punto a punto (`liga_partidos_puntos`) y sus tiempos muertos (`liga_partidos_tiempos_muertos`, feature #1019: solo el equipo y la hora), y `liga_partidos_correcciones` | **Se conserva**: es histórico deportivo, sin datos personales salvo los árbitros (A4) |
| Competiciones federadas de temporadas cerradas: `competiciones`, `partidos_competicion`, `clasificaciones`, `catalogo_competiciones_proveedor` | **Se conservan completas**, para consulta (calendarios y tablas de toda la liga) |
| Escudos de las federaciones (`escudos_clubes` y bucket `escudos`) | **Se conservan**: uno por club rival, crecen poco |
| Páginas de Clupik que sube el admin (bucket `clupik`: calendario y clasificación de cada grupo de ADS Sierra, sin datos de personas) | **Se conservan** mientras dura la temporada: cada semana se sustituyen y la sincronización lee la última. La carpeta de una temporada cerrada se borra a mano desde el panel de Supabase, porque lo sincronizado ya está en `partidos` y `clasificaciones` |
| Versiones de los textos legales (`textos_legales`) | **Se conservan**: son la prueba de qué se informó (inmutables) |
| Imágenes del club (bucket `club`: escudo, imágenes, logotipos de patrocinadores y ligas) | Se borra cada archivo al sustituirlo o al borrar su patrocinador |

No crecen con el uso (configuración y catálogos del club, se mantienen a
mano y se conservan mientras se usan): `clubes`, `temporadas`,
`temporada_organizadores`, `pabellones`, `canchas`, `canchas_balones`,
`pabellon_checklist_items`, `horarios_planificados`, `configuracion_alertas`,
`proveedores_competicion`, `patrocinadores`, `liga_clubes` y
`liga_pabellones`.

Una tabla nueva entra en este documento con su regla (la comprueba
`tests/lib/conservacionPorTabla.test.ts`).

Lo que ocupan la base y cada bucket se ve en Ajustes › Administración
(«Uso del almacenamiento»), frente a los límites del plan gratuito.

## Copias de seguridad

Una copia diaria de la base de datos y semanal de los archivos de cada club
(#903), cifrada, en Backblaze (UE). Cada copia se **borra a los 30 días**
automáticamente (regla de ciclo de vida del bucket). Por eso, lo que la
app suprime o purga sigue en las copias como mucho 30 días más: no se
modifican copia a copia, y nadie las consulta salvo para restaurar. Al
restaurar una copia, se repiten las supresiones hechas después de su
fecha (`docs/INSTALACION_CLUB.md`), y la siguiente purga automática vuelve
a aplicar los plazos.

Fuera de esas copias no se guardan otras con datos reales: la carpeta
local `backup/` no se usa para datos sin cifrar, y una copia descifrada para
restaurar se borra al terminar.

## Registros de cumplimiento

| Registro | Conservación |
|----------|--------------|
| Solicitudes de derechos ([07](07-procedimiento-derechos.md)) | 3 años desde la respuesta |
| Registro de brechas ([08](08-procedimiento-brechas.md)) | Mientras la app esté en servicio y, como mínimo, 3 años desde el cierre de cada brecha |
| Contratos de encargo y compromisos de confidencialidad firmados | Mientras estén vigentes y 5 años después |

## Fin del servicio para un club

Al terminar el contrato con un club, sus datos se devuelven o se suprimen,
según elija el club ([contrato](04-plantilla-contrato-encargo.md),
cláusula 6). La supresión incluye las filas con su `club_id`, sus
archivos en Storage y sus copias de seguridad: se saca el club de
`COPIAS_CLUBES` y se borra su carpeta del bucket (o se deja caducar a los
30 días).
