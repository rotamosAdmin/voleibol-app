-- Up Migration

-- Feature #675 (Ajustes › Administrador): versión 2 de la política de
-- privacidad. Única diferencia con la versión 1 (#577): el §3 incluye la
-- confirmación de un cambio de email de la cuenta entre las comunicaciones
-- de la actividad (enlace al email nuevo y aviso al anterior). Texto de
-- compliance/03-plantilla-politica-privacidad.md desde "Información básica",
-- rellenado igual que la versión 1 con los datos actuales de cada club y
-- solo para los clubes que ya tienen los datos del responsable. Al ser la
-- vigente, vuelve a pedir el acuse a todos (#578, consultarAcusePendiente()).
--
-- Mantiene la excepción consciente de la versión 1 solo para el §5 (DPA de
-- Vercel y Brevo pendientes de aceptar, ver docs/TODO.md): #579 y #581 ya
-- están cerradas.
INSERT INTO "public"."textos_legales" ("club_id", "tipo", "version", "contenido")
SELECT
  c."id",
  'privacidad',
  2,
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
| **Destinatarios** | La federación, para las licencias. Los proveedores tecnológicos del club, con contrato y dentro de la Unión Europea. No se ceden datos con fines comerciales. |
| **Derechos** | Acceder, rectificar y suprimir tus datos, y los demás derechos que se explican abajo, escribiendo a `{{email_proteccion_datos}}`. |
| **Más información** | En esta página. |

---

## 1. ¿Quién es el responsable del tratamiento?

- **Responsable:** `{{razon_social}}`
- **CIF:** `{{cif}}`
- **Domicilio:** `{{domicilio}}`
- **Contacto de protección de datos:** `{{email_proteccion_datos}}`
- **Delegado de protección de datos:** `{{dpd_contacto}}`

La aplicación la desarrolla y mantiene una encargada del tratamiento que
trata los datos solo por cuenta del club y según sus instrucciones, con un
contrato firmado (art. 28 RGPD).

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
  - envío de emails (Brevo, en la UE).
- **A Google**, solo si eliges iniciar sesión con tu cuenta de Google. En
  ese caso, Google trata tus datos según su propia política de privacidad.
- Al abrir el mapa de un pabellón, se carga Google Maps, y Google recibe tu
  dirección IP.

Los datos se guardan en la Unión Europea. Si algún proveedor accediera a
ellos desde fuera de la UE, lo haría con las garantías del capítulo V del
RGPD (decisión de adecuación o cláusulas contractuales tipo).

## 6. ¿Cuánto tiempo conservamos los datos?

Mientras seas parte del club. Después, los datos se bloquean: solo quedan
a disposición de jueces, tribunales y autoridades durante los plazos en que
pueden exigirse responsabilidades. Pasados esos plazos, se eliminan. El
histórico deportivo (asistencias y resultados) se conserva anonimizado.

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
- datos de cada club separados.
$plantilla$::text AS plantilla) p
WHERE c."razon_social" IS NOT NULL
  AND c."cif" IS NOT NULL
  AND c."domicilio" IS NOT NULL
  AND c."email_proteccion_datos" IS NOT NULL;

-- Down Migration

-- textos_legales es inmutable (trigger) y los acuses la referencian con
-- RESTRICT: deshacer solo tiene sentido justo después de aplicarla. Borra
-- los acuses de la versión 2 y la propia versión; la 1 vuelve a ser la
-- vigente y su acuse, el que cuenta.
DELETE FROM "public"."aceptaciones_textos_legales"
 WHERE "texto_legal_id" IN (SELECT "id" FROM "public"."textos_legales" WHERE "tipo" = 'privacidad' AND "version" = 2);

ALTER TABLE "public"."textos_legales" DISABLE TRIGGER "textos_legales_inmutable";
DELETE FROM "public"."textos_legales" WHERE "tipo" = 'privacidad' AND "version" = 2;
ALTER TABLE "public"."textos_legales" ENABLE TRIGGER "textos_legales_inmutable";
