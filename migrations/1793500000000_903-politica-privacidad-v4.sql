-- Up Migration

-- Techdebt #903: versión 4 de la política de privacidad. Diferencias con la
-- versión 3 (#733): el §5 nombra los proveedores de la copia de seguridad
-- (Backblaze, que guarda las copias cifradas en la UE, y GitHub, por cuyos
-- servidores pasan los datos unos minutos antes de cifrarse) y las garantías
-- de esa salida de la UE; el §6, que las copias se borran a los 30 días; el
-- §9, la copia cifrada como medida; y la primera capa ya no dice que todos
-- los proveedores estén en la UE, solo que los datos se guardan en ella.
-- Texto de compliance/03-plantilla-politica-privacidad.md desde
-- "Información básica", rellenado igual que las versiones anteriores con los
-- datos actuales de cada club y solo para los clubes que ya tienen los datos
-- del responsable. Al ser la vigente, vuelve a pedir el acuse a todos (#578,
-- consultarAcusePendiente()).
--
-- Mantiene la excepción consciente de las versiones anteriores para el §5
-- (DPA pendientes de aceptar, ver compliance/05), y la amplía a la copia de
-- seguridad, que se configura después: no hay datos reales hasta entonces.
--
-- El número es el siguiente al último de cada club, no un 4 fijo: cambiar el
-- email de protección de datos publica una versión más (#879), así que un
-- club puede tener ya la 4 (o más) con el texto de la 3.
INSERT INTO "public"."textos_legales" ("club_id", "tipo", "version", "contenido")
SELECT
  c."id",
  'privacidad',
  (SELECT coalesce(max(t."version"), 0) + 1 FROM "public"."textos_legales" t
    WHERE t."club_id" = c."id" AND t."tipo" = 'privacidad'),
  replace(replace(replace(replace(replace(replace(
    CASE WHEN c."dpd_contacto" IS NULL
      THEN replace(p.plantilla, E'- **Delegado de protección de datos:** `{{dpd_contacto}}`\n', '')
      ELSE p.plantilla
    END,
    '`{{nombre}}`', c."nombre"),
    '`{{razon_social}}`', c."razon_social"),
    '`{{cif}}`', c."cif"),
    '`{{domicilio}}`', c."domicilio"),
    '`{{email_proteccion_datos}}`', c."email_proteccion_datos"),
    '`{{dpd_contacto}}`', coalesce(c."dpd_contacto", ''))
FROM "public"."clubes" c
CROSS JOIN (SELECT $plantilla$## Información básica sobre protección de datos

| | |
|---|---|
| **Responsable** | `{{razon_social}}` (`{{nombre}}`), CIF `{{cif}}`. |
| **Finalidad** | Gestionar la actividad deportiva del club: equipos, entrenamientos, partidos, asistencia, licencias y comunicaciones de la actividad. |
| **Legitimación** | Tu relación con el club (inscripción) y las obligaciones legales de la normativa deportiva. No se basa en tu consentimiento. |
| **Destinatarios** | La federación, para las licencias. Los proveedores tecnológicos del club, con contrato; los datos se guardan en la Unión Europea. No se ceden datos con fines comerciales. |
| **Derechos** | Acceder, rectificar y suprimir tus datos, y los demás derechos que se explican abajo, escribiendo a `{{email_proteccion_datos}}`. |
| **Más información** | En esta página. |

---

## 1. ¿Quién es el responsable del tratamiento?

- **Responsable:** `{{razon_social}}`
- **CIF:** `{{cif}}`
- **Domicilio:** `{{domicilio}}`
- **Contacto de protección de datos:** `{{email_proteccion_datos}}`
- **Delegado de protección de datos:** `{{dpd_contacto}}`

La aplicación, **Rotamos**, la desarrolla y mantiene una encargada del
tratamiento que trata los datos solo por cuenta del club y según sus
instrucciones, con un contrato firmado (art. 28 RGPD).

## 2. ¿Qué datos tratamos?

- **De deportistas:** nombre, fecha de nacimiento (o solo el año), datos de
  contacto, equipo y posición, asistencia a entrenamientos y partidos y,
  para la licencia federativa, el DNI/NIE.
- **De padres, madres y tutores:** nombre, datos de contacto y vínculo con
  el deportista.
- **De entrenadores y personal del club:** nombre, datos de contacto, rol,
  equipos asignados y la actividad que registran en la app (incidencias,
  tareas, cancelaciones).
- **De uso de la app:** email o nombre de usuario, contraseña (guardada
  cifrada de forma irreversible), fecha del último acceso y datos técnicos
  de seguridad, como la IP y el navegador.

No tratamos datos de salud, no publicamos fotografías y no elaboramos
perfiles.

Si al indicar el motivo de una ausencia vas a mencionar una lesión o una
enfermedad, basta con poner "motivos personales".

## 3. ¿Para qué los usamos y con qué legitimación?

| Finalidad | Legitimación |
|-----------|--------------|
| Organizar equipos, entrenamientos, partidos y convocatorias, y registrar la asistencia. | Relación con el club (art. 6.1.b RGPD). |
| Tramitar licencias e inscribir equipos en competiciones. | Obligación legal de la normativa deportiva (art. 6.1.c RGPD). |
| Enviar comunicaciones de la actividad: invitación a la app, recuperación de contraseña, confirmación de un cambio de email de la cuenta, avisos y mensajes del entrenador. | Relación con el club (art. 6.1.b RGPD). |
| Proteger las cuentas y la app frente a accesos indebidos. | Interés legítimo en la seguridad del servicio (art. 6.1.f RGPD) y deber de seguridad (art. 32 RGPD). |

No enviamos publicidad ni comunicaciones comerciales.

## 4. Menores de edad

- Los **menores de 14 años no tienen cuenta** en la app. Sus datos los
  gestiona su padre, madre o tutor, que es quien recibe esta información.
- Desde los **14 años**, el deportista puede tener cuenta propia (art. 7
  LOPDGDD). Su tutor sigue pudiendo seguir su actividad y responder por él.

## 5. ¿A quién se comunican los datos?

- **A la federación deportiva correspondiente**, para tramitar las
  licencias y las competiciones.
- **A los proveedores tecnológicos** que prestan el servicio por cuenta del
  club, con contrato de encargo:
  - alojamiento de la base de datos (Supabase, en Irlanda, UE);
  - alojamiento de la aplicación (Vercel, en Irlanda, UE);
  - envío de emails (Brevo, en la UE);
  - copias de seguridad, cifradas (Backblaze, en los Países Bajos, UE);
  - ejecución de las copias de seguridad (GitHub, en EE. UU.): los datos
    pasan unos minutos por sus servidores antes de cifrarse.
- **A Google**, solo si eliges iniciar sesión con tu cuenta de Google. En
  ese caso, Google trata tus datos según su propia política de privacidad.
- Al abrir el mapa de un pabellón, se carga Google Maps, y Google recibe tu
  dirección IP.

Los datos se guardan en la Unión Europea. Cuando salen de ella (la
ejecución de las copias de seguridad, o si algún proveedor accediera a
ellos desde fuera de la UE), es con las garantías del capítulo V del RGPD
(decisión de adecuación o cláusulas contractuales tipo).

## 6. ¿Cuánto tiempo conservamos los datos?

Mientras seas parte del club. Después, los datos se bloquean: solo quedan
a disposición de jueces, tribunales y autoridades durante los plazos en que
pueden exigirse responsabilidades. Pasados esos plazos, se eliminan. El
histórico deportivo (asistencias y resultados) se conserva anonimizado.

Las copias de seguridad se borran solas a los 30 días: lo que se elimina de
la app desaparece también de ellas, como mucho, en ese plazo.

## 7. ¿Qué derechos tienes?

Puedes ejercer los siguientes derechos escribiendo a
`{{email_proteccion_datos}}`:

- **acceso**: saber qué datos tuyos tratamos;
- **rectificación**: corregir los datos inexactos;
- **supresión**: pedir que se borren tus datos;
- **oposición**: oponerte a un tratamiento;
- **limitación**: pedir que se limite un tratamiento;
- **portabilidad**: recibir tus datos en un formato estructurado.

Los padres, madres o tutores ejercen los derechos de los menores de 14
años.

Te responderemos en el plazo de un mes.

Si consideras que no hemos atendido bien tu solicitud, puedes reclamar ante
la **Agencia Española de Protección de Datos** (www.aepd.es).

## 8. Cookies

La app solo usa **cookies técnicas**, necesarias para funcionar:

- una cookie de sesión, para mantenerte identificado;
- una cookie temporal (10 minutos) durante el inicio de sesión con Google.

No usamos cookies de analítica ni de publicidad, por eso no se muestra un
aviso de cookies.

## 9. Seguridad

Aplicamos medidas técnicas y organizativas para proteger tus datos:

- conexión cifrada;
- contraseñas cifradas de forma irreversible;
- acceso limitado a lo que necesita cada función del club;
- datos de cada club separados;
- copias de seguridad diarias, cifradas con una clave que no tiene ningún
  proveedor.
$plantilla$::text AS plantilla) p
WHERE c."razon_social" IS NOT NULL
  AND c."cif" IS NOT NULL
  AND c."domicilio" IS NOT NULL
  AND c."email_proteccion_datos" IS NOT NULL;

-- Down Migration

-- textos_legales es inmutable (trigger) y los acuses la referencian con
-- RESTRICT: deshacer solo tiene sentido justo después de aplicarla. Borra,
-- en cada club, la última versión si es la de esta migración (la que nombra
-- Backblaze) y sus acuses; la anterior vuelve a ser la vigente y su acuse,
-- el que cuenta.
CREATE TEMP TABLE "politica_v4" ON COMMIT DROP AS
SELECT t."id"
  FROM "public"."textos_legales" t
 WHERE t."tipo" = 'privacidad'
   AND t."contenido" LIKE '%copias de seguridad, cifradas (Backblaze%'
   AND t."version" = (SELECT max(u."version") FROM "public"."textos_legales" u
                       WHERE u."club_id" = t."club_id" AND u."tipo" = 'privacidad');

DELETE FROM "public"."aceptaciones_textos_legales"
 WHERE "texto_legal_id" IN (SELECT "id" FROM "politica_v4");

ALTER TABLE "public"."textos_legales" DISABLE TRIGGER "textos_legales_inmutable";
DELETE FROM "public"."textos_legales" WHERE "id" IN (SELECT "id" FROM "politica_v4");
ALTER TABLE "public"."textos_legales" ENABLE TRIGGER "textos_legales_inmutable";
