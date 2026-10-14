# Procedimiento de ejercicio de derechos (arts. 12 a 22 RGPD)

> Orientativo. Revisar con un profesional de protección de datos.

## 1. Canal

- Las solicitudes se dirigen al **club** (responsable) en
  `{{email_proteccion_datos}}` o por escrito a `{{domicilio}}`.
- Si una solicitud llega a la **encargada**, esta la traslada al club en
  un máximo de 5 días hábiles, sin contestarla
  ([contrato](04-plantilla-contrato-encargo.md), cláusula 3.f).
- El ejercicio es **gratuito**, salvo solicitudes manifiestamente
  infundadas o excesivas (art. 12.5 RGPD).

## 2. Plazo

- **Un mes** desde la recepción.
- Ampliable dos meses más si la solicitud es compleja o hay muchas, con
  aviso al interesado dentro del primer mes (art. 12.3 RGPD).
- Si no se atiende, hay que contestar igualmente explicando el motivo e
  informando de la posibilidad de reclamar ante la AEPD (art. 12.4 RGPD).

## 3. Identificación

- Comprobar la identidad **con medios proporcionados**. Si la solicitud
  llega desde el email registrado en la app, suele bastar. Si no, se pide
  algún dato que solo el interesado conozca.
- **No** se pide copia del DNI por sistema: solo si hay dudas razonables
  (art. 12.6 RGPD).
- **Menores de 14 años**: ejercen los derechos sus padres o tutores
  legales, acreditando el vínculo. El vínculo registrado en `familias` y
  `familiares_deportista` sirve como indicio.
- **Desde los 14 años**: el propio menor puede ejercerlos.

## 4. Pasos

1. **Registrar** la solicitud en el registro de solicitudes de abajo:
   fecha de entrada, interesado, derecho y canal.
2. **Identificar** al solicitante (apartado 3).
3. **Localizar** sus datos. Las tablas por actividad están en el
   [registro de actividades](01-registro-actividades-responsable.md). La
   persona está en `personas`, con su cuenta en `usuarios` y sus vínculos en
   `persona_roles`, `familia_tutores`, `familiares_deportista`,
   `equipo_deportistas`, `asistencias_evento` y `convocatorias_partido`.
4. **Ejecutar** según el derecho (apartado 5).
5. **Contestar** por escrito dentro de plazo.
6. **Cerrar** el registro con la fecha y el resultado.

## 5. Por derecho

| Derecho | Qué hacer | Cómo, hoy |
|---------|-----------|-----------|
| **Acceso** (art. 15) | Entregar copia de los datos, con las finalidades, destinatarios, plazos y derechos (la política de privacidad sirve de base). | Ficha de la persona en Administración → Personas → "Exportar datos" (JSON, #585). Queda registrado en la auditoría. |
| **Rectificación** (art. 16) | Corregir el dato inexacto. | Desde la ficha de la persona en Administración → Personas. El propio interesado con cuenta corrige su nombre, apellidos y correo (con confirmación) desde "Mi cuenta", en el avatar de la cabecera (#723); el resto de datos, a través del club. |
| **Supresión** (art. 17) | Anonimizar y bloquear (art. 32 LOPDGDD) sin romper el histórico deportivo, salvo que haya una obligación de conservar. | Ficha de la persona → "Suprimir datos" (solo el admin, #585): anonimiza a la persona sin romper el histórico deportivo y guarda una copia bloqueada fuera del alcance de la app, que se borra a los 5 años de la baja. La baja sin supresión, con "Dar de baja". |
| **Oposición** (art. 21) | Solo cabe sobre lo basado en interés legítimo (registros de seguridad). Valorar caso por caso. | Manual. |
| **Limitación** (art. 18) | Marcar los datos para que solo se conserven. | Manual: desactivar la cuenta y anotarlo en el registro de solicitudes. |
| **Portabilidad** (art. 20) | Entregar los datos facilitados por el interesado en un formato estructurado (JSON o CSV). | Igual que el acceso: el JSON exportado (#585). |
| **No ser objeto de decisiones automatizadas** (art. 22) | No aplica: la app no toma decisiones automatizadas. | — |

Si la petición de supresión afecta a datos que el club debe conservar (por
ejemplo, por obligación federativa), se **bloquean** en lugar de borrarse y
se explica así en la respuesta.

## 6. Registro de solicitudes

Se lleva **fuera del repositorio**, porque contiene datos de los
interesados. El modelo es este:

| Nº | Fecha de entrada | Interesado | Derecho | Canal | Identificación | Fecha de respuesta | Resultado | Observaciones |
|----|------------------|------------|---------|-------|----------------|--------------------|-----------|---------------|
| | | | | | | | | |
