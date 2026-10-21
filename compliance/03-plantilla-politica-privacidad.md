# Plantilla de política de privacidad

> Texto fuente de la página de privacidad de la app (`/privacidad`, #577).
> No se lee en tiempo de ejecución: cada versión publicada es una fila
> inmutable de `textos_legales`, con los marcadores `{{...}}` ya rellenos
> con la fila del club en `clubes`. La migración que publica la versión es
> la que copia este texto y lo rellena. **Versión 1:** migración
> `577-textos-legales`, desde "Información básica" hasta el final.
> **Versión 2:** migración `675-politica-privacidad-v2` (feature #675:
> confirmación de un cambio de email entre las comunicaciones del §3).
> **Versión 3:** migración `733-politica-privacidad-v3` (feature #733: el
> §1 nombra la aplicación, Rotamos).
> **Versión 4:** migración `903-politica-privacidad-v4` (techdebt #903:
> copias de seguridad cifradas en Backblaze y su paso por GitHub en el §5,
> su plazo en el §6 y la medida en el §9; la primera capa ya no dice que
> todos los proveedores estén en la UE).
> Orientativo: revisar con un profesional de protección de datos antes de
> publicarlo.
>
> Todo lo que hay por encima de la primera línea horizontal son notas
> para quien mantiene la plantilla y **no** se publica.
>
> - **Primera capa**: el bloque "Información básica" es el que va en el
>   email de invitación (`lib/auth/invitacion.ts`, #577) y en la pantalla
>   de acuse (#578).
> - **Segunda capa**: el resto, en la página de privacidad.
> - Si `{{dpd_contacto}}` está vacío, se omite la línea del DPD.
> - La base de los tests sí lee este fichero (techdebt #784,
>   `lib/compliance/plantillaPoliticaPrivacidad.ts`): publica con él la
>   política del club piloto, que una base nueva ya no recibe de las
>   migraciones. Un test comprueba que, rellena con los datos del club,
>   coincide con la versión vigente sembrada — al cambiar el texto, hay que
>   publicar la versión nueva en la misma rama.
> - Cada cambio de texto, **o de los datos del club que lleva dentro**, es
>   una **versión nueva** en `textos_legales` (migración nueva con el texto
>   completo; la tabla rechaza UPDATE y DELETE) y obliga a volver a pedir
>   el acuse (#578).
> - `{{version}}` y `{{fecha_version}}` salen de `textos_legales`
>   (`version` y `vigente_desde`): la página pinta el título y la línea de
>   "Última actualización", que por eso no se copian a la versión.
> - **Antes de publicar**, comprobar que es cierto lo que el texto afirma
>   y que todavía está previsto:
>   - en el §4, que los menores de 14 no tengan cuenta (#579);
>   - en el §9, el acceso limitado por función (#581);
>   - en el §5, que estén aceptados los DPA de Supabase, Vercel y Brevo
>     (#586) y los de Backblaze y GitHub (#903), ver
>     [05](05-proveedores-subencargados.md);
>   - en el §5, §6 y §9, que la copia de seguridad esté configurada y
>     funcionando (#903, `docs/CI.md` §"Copias de seguridad").
>
>   Si alguna de esas issues no se ha cerrado, ajustar el texto: no se
>   puede informar de una medida que no existe.
>
>   **Excepción consciente en la versión 1 (#577):** se publicó la plantilla
>   tal cual, con #579 y #581 todavía abiertas y los DPA sin aceptar, por
>   decisión de la usuaria, asumiendo que no habrá datos reales hasta que
>   estén cerradas. Ver la issue #923. **La versión 2 (#675) la mantiene**
>   solo para los DPA (§5): #579 y #581 ya están cerradas. **La versión 3
>   (#733) también. La versión 4 (#903) también**, y además para la copia de
>   seguridad, que se configura después de publicarla: no hay datos reales
>   hasta que esté funcionando.

---

# Política de privacidad

Última actualización: `{{fecha_version}}` · Versión `{{version}}`

## Información básica sobre protección de datos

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
