# Política de conservación de datos

> **Propuesta orientativa**: los plazos deben validarse con un profesional
> de protección de datos y con la normativa de la federación
> correspondiente. Es la referencia para la auditoría (#584) y para la
> baja, supresión y purga (#585), que la app aplica con
> `purgar_datos_vencidos()` (ver docs/DATABASE.md). La purga se dispara
> desde un cron externo; hasta el despliegue, solo a mano (despliegue: #571).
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
  2. **Supresión**: anonimización más bloqueo, cuando la pide el
     interesado o termina la finalidad. El histórico deportivo (asistencias
     y resultados) se conserva **anonimizado**, sin romper sesiones ni
     partidos.
  3. **Purga física**: cuando vence el plazo de bloqueo.

## Plazos por actividad

Las actividades A1-A7 son las del
[registro de actividades](01-registro-actividades-responsable.md).

| Actividad / datos | Uso activo | Bloqueo tras la baja | Fundamento del plazo de bloqueo |
|-------------------|------------|----------------------|---------------------------------|
| **A1 · Deportistas**: identificativos, contacto, equipo, posición | Mientras la persona pertenezca al club | **5 años**, después se suprime | Prescripción de las acciones personales (art. 1964.2 Código Civil) |
| **A1 · Asistencia y convocatorias** (`asistencias_evento`, `convocatorias_partido`), incluido `motivo` | La temporada en curso y la siguiente | **No se bloquea**: tras ese plazo se anonimiza y se borra `motivo` | Sin obligación legal de conservarla; es histórico deportivo |
| **A2 · Tutores y familias** | Mientras algún hijo pertenezca al club | **5 años** | Ídem A1 |
| **A3 · Datos federativos** (DNI, fecha de nacimiento) | Mientras la licencia esté vigente | **5 años** (validar con la normativa federativa) | Ídem A1 y obligaciones federativas |
| **A4 · Personal técnico**: identificativos, rol, equipos | Mientras colabore con el club | **5 años** | Ídem A1 |
| **A4 · Historiales** (reasignaciones, cancelaciones, operaciones) | 2 temporadas | Anonimizar a la persona después | Sin obligación legal; trazabilidad operativa |
| **A4 · Fotos de incidencias** (bucket `incidencias`) | Hasta resolver la incidencia | Borrar **1 año** después de resolverla. Ya se borran al eliminar la incidencia | Sin obligación legal |
| **A4 · Fotos de la checklist de cierre** del pabellón (bucket `incidencias`, carpeta `cierres/`) | Comprobar que el pabellón se cerró bien | Borrar **1 mes** después de subirla, también las que no llegaron a un cierre completado | Sin obligación legal; un mes basta para revisar el cierre |
| **A5 · Mensajes del entrenador** y sus lecturas | Hasta que expiran y termina la temporada | Borrar al cerrar la temporada siguiente | Sin obligación legal |
| **A6 · Sesiones** (`sesiones_autenticacion`) | Hasta su caducidad (30 días) o el cierre de sesión | Borrar al caducar | — |
| **A6 · Tokens** (`tokens_credencial`) | Hasta su uso o caducidad (7 días la invitación, 1 hora la recuperación) | Borrar a los 30 días de usarse o caducar | — |
| **A6 · Intentos de acceso bloqueado** (`historial_intentos_acceso_bloqueado`) | — | **1 año** | Interés legítimo en la seguridad |
| **A6 · Límite de intentos** (`intentos_acceso`, #654): fallos de login, bloqueos y solicitudes de recuperación, solo con hashes de la cuenta y de la IP | Lo que dura el bloqueo más largo (24 horas) | Borrar a las **24 horas**; lo hace la propia app al registrar cada intento | Interés legítimo en la seguridad (evitar el robo de cuentas y el abuso del envío de emails) |
| **A6 · Registros técnicos del hosting** (Vercel) | Los que fije el proveedor | — | Configuración del proveedor: Vercel fija la retención de sus registros según el plan |
| **A6 · Acuses de información** (#578) | Mientras exista la cuenta | **3 años** tras la baja | Prescripción de las infracciones muy graves (art. 78 LOPDGDD): es la prueba de haber informado |
| **A6 · Auditoría de datos personales** (`auditoria_datos_personales`, #584): cambios en datos personales y accesos al DNI completo | — | **3 años** desde cada registro, también si la persona se ha suprimido (la auditoría guarda el DNI enmascarado y nunca contraseñas) | Ídem: prueba ante reclamaciones (art. 78 LOPDGDD) |
| **Cuenta de usuario** (`usuarios`) sin otra finalidad | Mientras la persona tenga rol activo | Desactivar con la baja; suprimir con la persona | — |
| **Invitación no aceptada** | — | **No se borra sola**: a los 30 días se genera una alerta en Operaciones para que el admin decida si reenviarla, dar de baja o suprimir (#585) | La base legal es la inscripción, no la aceptación |
| **A7 · Economía** (futuro módulo de cuotas) | Mientras dure la relación | **6 años** | Art. 30 del Código de Comercio y normativa tributaria (validar) |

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
