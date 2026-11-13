# Análisis de riesgos y decisión sobre la EIPD

> Orientativo. Estado del código a 2026-10-04. Revisar este documento con
> cada issue de la épica #572 que cambie una medida, y siempre que cambie
> el alcance del tratamiento.

## 1. Descripción del tratamiento

Rotamos, aplicación web de gestión deportiva para clubs de voleibol
aficionados.
Trata datos de deportistas (muchos de ellos **menores**), de sus tutores y
del personal técnico: los descritos en el
[registro de actividades](01-registro-actividades-responsable.md).

**No** trata datos de salud, no publica fotografías, no elabora perfiles y
no toma decisiones automatizadas.

El volumen es de un club piloto, del orden de cientos de personas. La app
está pensada para comercializarse a varios clubs.

## 2. ¿Hace falta una evaluación de impacto (EIPD, art. 35 RGPD)?

### Criterios

La lista de la AEPD de tratamientos que requieren EIPD (art. 35.4 RGPD) y
las directrices WP248 del Grupo del Artículo 29 indican que, en general, la
EIPD es necesaria cuando se cumplen **dos o más** criterios.

| Criterio | ¿Se cumple? | Motivo |
|----------|-------------|--------|
| Perfilado o evaluación de aspectos personales | No | Las estadísticas de asistencia son operativas y no producen efectos sobre la persona. |
| Decisiones automatizadas con efectos jurídicos o similares | No | Ninguna. |
| Observación sistemática | No | No hay geolocalización ni seguimiento. Los registros de acceso son solo de seguridad. |
| Categorías especiales (art. 9) o datos penales (art. 10) | No | Decisión expresa de no tratar salud. Ver el riesgo R4 sobre el campo libre de motivo. |
| Datos biométricos o genéticos | No | — |
| Gran escala | No | Un club, del orden de cientos de personas. |
| Asociación o combinación de conjuntos de datos | No | La sincronización con la federación solo trae datos de equipos. |
| **Interesados vulnerables (menores)** | **Sí** | Deportistas menores de edad. |
| Uso innovador de nuevas tecnologías | No | Aplicación web convencional. |
| Impide ejercer un derecho o acceder a un servicio | No | La app no condiciona la pertenencia al club. |

### Decisión

**No es obligatoria** una EIPD. Solo se cumple un criterio (menores) y el
tratamiento es el habitual de cualquier club deportivo, con la base legal
de la relación con el club.

Aun así, por la presencia de menores, se documenta este análisis de
riesgos (art. 24 RGPD) y se adoptan medidas reforzadas: sin cuenta para
menores de 14, mínimo acceso por rol y DNI enmascarado.

### Cuándo revisar la decisión

Hay que repetir este análisis, y probablemente hacer la EIPD, si se da
alguna de estas condiciones:

- se incorporan **datos de salud** (lesiones, certificados médicos) o
  **fotografías** publicadas;
- se añade el **módulo de cuotas**, con datos económicos y bancarios;
- la app pasa a usarse en **muchos clubs**, de modo que el conjunto se
  acerca a la gran escala, sobre todo de menores;
- se añaden perfilado, rankings de rendimiento individuales con efectos
  sobre el deportista o geolocalización.

## 3. Riesgos identificados

Escala: probabilidad e impacto, cada uno Bajo, Medio o Alto. El riesgo
residual es el que queda **cuando se cierre** la medida prevista.

| # | Riesgo | Prob. | Impacto | Medida | Estado | Residual |
|---|--------|-------|---------|--------|--------|----------|
| R1 | Un rol ve más de lo que necesita (p. ej. un entrenador ve el DNI o la fecha de nacimiento completa de un menor). | Alta | Medio | Matriz de mínimo acceso y DNI enmascarado (#581, hecho); datos federativos separados (#582, hecho). | Parcial | Bajo |
| R2 | Un fallo en una comprobación del código expone datos de otro rol o de otro club. | Media | Alto | RLS real en Postgres por `club_id` y por rol, con un rol de aplicación no propietario (#583): implantado en todas las tablas (#892): ninguna política lo permite todo, y las tablas de credenciales solo las toca el camino de sistema. Un test comprueba en cada cambio que cada acción del servidor exige sesión o permiso (#895). | Implantado | Bajo |
| R3 | Los emails salían por un Gmail personal sin DPA, y los DPA de Supabase y Vercel no estaban aceptados. | Alta (antes de #586) | Medio | Brevo (UE, con DPA) en vez de Gmail; funciones de Vercel en la UE (`dub1`) (#586), en plan Pro porque el DPA de Vercel no cubre Hobby (#571). Ya desplegado y con el correo funcionando; falta guardar la copia de los DPA (pasos manuales de [05](05-proveedores-subencargados.md)). | Parcial | Bajo |
| R4 | Datos de salud en campos libres (`asistencias_evento.motivo`, `operaciones.descripcion`, también la de las incidencias), como "no viene, está lesionada". | Media | Medio | Aviso en la política de privacidad; instrucción a entrenadores y familias en el [compromiso de confidencialidad](10-modelo-confidencialidad.md). Mejora posible: motivos de ausencia de una lista cerrada. | Parcial | Bajo-Medio |
| R5 | Una foto de incidencia (bucket `incidencias` de Supabase Storage) muestra a una persona y la ve alguien sin permiso. | Baja | Medio | Instrucción de no fotografiar personas (compromiso de confidencialidad). Bucket privado: solo el servidor accede, el admin la ve con una URL firmada de 5 minutos y el email de aviso la lleva adjunta, sin enlace (#590). Las fotos nuevas se recodifican en el servidor y se guardan **sin metadatos EXIF**: ni ubicación GPS, ni fecha y hora exactas, ni modelo del teléfono de quien las hace (#906). | Implantado | Bajo |
| R6 | El iframe de Google Maps envía la IP de quien abre el mapa de un pabellón. | Alta | Bajo | Se informa en la política. Mejora posible: cargar el mapa solo al pulsar. | Informado | Bajo |
| R7 | Conservación indefinida de los datos. | Alta | Medio | [Política de conservación](09-politica-conservacion.md) aplicada por la app (#585): baja lógica, supresión con copia bloqueada y purga automática de los plazos. La purga necesita un disparador programado tras el despliegue (#571); las reglas que faltan, en #914. | Implementado | Bajo |
| R8 | Falta de trazabilidad ante una reclamación (quién cambió o vio qué). | Media | Medio | Auditoría de datos personales y de los accesos al DNI (#584, implementado): triggers sobre las tablas de datos personales, inmutable para la aplicación. | Implementado | Bajo |
| R9 | Menores de 14 con cuenta propia (art. 7 LOPDGDD). | Media | Medio | Deportista sin cuenta y regla de los 14 años (#579, implementado); el tutor responde por él (#580, implementado). | Implementado | Bajo |
| R10 | No hay evidencia de que cada usuario recibió la información (art. 13 RGPD). | Alta | Medio | Textos versionados (#577) y registro de acuses con fecha, IP y versión (#578). | Implementado | Bajo |
| R11 | Compromiso de las cuentas de la encargada en los proveedores, que dan acceso a Producción. | Baja | Alto | Contraseña única y segundo factor en cada proveedor; migraciones ejecutadas solo a mano. | A verificar | Bajo |
| R12 | Fuga de datos reales en entornos de prueba. | Baja | Medio | Los tests usan una base de datos local o efímera con datos ficticios, nunca una copia de Producción. La carpeta local `backup/` no guarda datos reales sin cifrar (`docs/CI.md`). | Implantado | Bajo |
| R13 | Pérdida de datos (tabla borrada, migración errónea, proyecto pausado o perdido), sin copia del proveedor en el plan gratuito. | Media | Alto | Copia diaria de la base y semanal de Storage, cifrada con `age`, en Backblaze (UE) durante 30 días; rol de solo lectura; aviso por issue si falla; restauración documentada en `docs/INSTALACION_CLUB.md` (#903). | Implementado; restauración ensayada el 2026-10-21 (copia de `dragons` en la base local) | Bajo |
| R14 | Alguien envía emails con remitente `@rotamos.es` (p. ej. «restablece tu contraseña») y los buzones de las familias no tienen regla para rechazarlos: *phishing* creíble contra quienes usan la app. | Media | Medio | SPF con `~all`/`-all`, DKIM de Brevo y DMARC (`p=none` → `quarantine` → `reject`) en el DNS de `rotamos.es`, y CAA para limitar quién emite certificados (`docs/INSTALACION_CLUB.md` §16, #1040). | Implementado en `p=none`; endurecer a `quarantine` y `reject` tras unas semanas de informes | Bajo |

## 4. Medidas vigentes

- Base de datos en la UE (Supabase `eu-west-1` en Collado y `eu-central-1`
  en Dragons) y funciones de la app también en la UE (Vercel `dub1`,
  `vercel.json`).
- HTTPS en todas las conexiones.
- Conexión con la base de datos cifrada (TLS) y verificando el certificado
  del servidor desde la app, los scripts, la web pública y las copias, y
  STARTTLS obligatorio con el servidor de correo (#1034). Supabase rechaza
  las conexiones sin cifrar («Enforce SSL») en cuanto se activa tras el
  despliegue (`docs/CI.md` §«Conexión TLS a Postgres»).
- Copia de seguridad diaria, cifrada y fuera de Supabase, en la UE, con 30
  días de retención (#903).
- Cabeceras de seguridad en todas las respuestas (#891): HSTS, la app no se
  puede incrustar en otra web, sin Referer en los enlaces con token y
  política de contenido (CSP) con nonce, efectiva tras validarla en
  Producción (#571). Los enlaces de los emails salen siempre de la URL
  configurada del club (`APP_URL`), nunca del dominio de la petición.
- Contraseñas con hash irreversible (scrypt con los parámetros de OWASP,
  #1042) y, al elegirlas, rechazo de las que aparecen en filtraciones
  conocidas (Have I Been Pwned por *k-anonymity*, sin enviar la contraseña).
- Sesiones propias con token aleatorio, del que solo se guarda el hash
  (`sesiones_autenticacion`):
  - cookie `__Host-` en Producción, `httpOnly`, `secure` y `sameSite=lax`;
  - caducidad a los 14 días sin uso y a los 90 como mucho (#1042);
  - una cuenta desactivada o con la contraseña temporal pendiente no puede
    ejecutar ninguna acción, también fuera de la navegación (#1042).
- Verificación en dos pasos (TOTP, #1056), obligatoria para los roles que
  entran en Administración y opcional para el resto: una contraseña robada
  (o el acceso al email o a la cuenta de Google) no basta para entrar. El
  secreto se guarda cifrado con una clave que no está en la base, los
  códigos no valen dos veces y los fallos cuentan para el mismo límite de
  intentos que el login. Quien pierde el móvil entra con un código de
  recuperación de un solo uso o, sin ellos, el club le quita la
  verificación tras comprobar que es quien lo pide, y queda auditado.
- Tokens de invitación (7 días), de recuperación (1 hora), de cambio de
  email (24 horas, #675) y del login pendiente del código (10 minutos,
  #1056) guardados como hash y de un solo uso (`tokens_credencial`). Solo vale el último enlace de cada tipo, y fijar la
  contraseña anula los pendientes y cierra las sesiones abiertas (#1042).
- El email de acceso de una cuenta (la propia o, desde la ficha, la de otra
  persona) solo cambia tras aprobarlo desde el correo de quien lo pide y
  confirmarlo desde la dirección nueva, y se avisa a la anterior (#675,
  #1084): quien tenga una sesión abierta ajena no puede desviar la
  recuperación de contraseña a su propio correo sin el buzón de la persona
  de esa sesión.
- Una cuenta sin ningún email recupera el acceso con una contraseña
  temporal aleatoria que genera el club (solo quien gestiona personas), se
  muestra una sola vez y hay que cambiar en el primer acceso (#646) — nunca
  una contraseña fija conocida.
- Las cuentas desactivadas por el club no pueden entrar, y los intentos
  quedan registrados (`historial_intentos_acceso_bloqueado`).
- Matriz de permisos por rol en el código (`lib/auth/permisos.ts`, #581) y DNI enmascarado salvo al editar.
- Datos federativos (DNI) en una tabla propia, `datos_federativos_persona` (#582).
- Datos de cada club identificados por `club_id`.
- Foto de persona eliminada (#574): no se trata la imagen de deportistas.
- Solo cookies técnicas; sin analítica ni publicidad.
- Secretos fuera del repositorio; tests con datos ficticios; migraciones
  en Producción solo a mano.

Las medidas previstas son las de la tabla anterior, en las issues #577 a
#586.
