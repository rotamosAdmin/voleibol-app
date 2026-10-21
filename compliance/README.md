# Compliance RGPD / LOPDGDD

Documentación de protección de datos de la aplicación, **Rotamos** (issue
#576, épica #572; nombre desde la feature #733). Las fuentes están en Markdown; los PDF se generan a partir de ellas.

> **Aviso.** Todos los textos de esta carpeta son **orientativos**. Antes de
> usarlos con datos reales, conviene que los revise un profesional de
> protección de datos.

## Papeles en el tratamiento

- **Cada club** (asociación deportiva con CIF) es el **responsable del
  tratamiento** de los datos de sus deportistas, familias y personal.
- **La desarrolladora** es la **encargada del tratamiento** (art. 28 RGPD):
  las cuentas de los proveedores están a su nombre y tiene acceso a
  Producción. Hoy actúa como persona física; si la app se comercializa, lo
  hará como autónoma y habrá que renovar el contrato de encargo.
- **Supabase, Vercel y el proveedor de email** son **subencargados**.
  **Google** (inicio de sesión con Google) es un responsable independiente.

La app está pensada para varios clubs (todo va por `club_id`), aunque hoy
solo exista el club piloto. Por eso los documentos que dependen del club
son **plantillas** con marcadores.

## Documentos

| # | Documento | Obligación |
|---|-----------|------------|
| 01 | [Registro de actividades del responsable](01-registro-actividades-responsable.md) | Art. 30.1 RGPD |
| 02 | [Registro de actividades del encargado](02-registro-actividades-encargado.md) | Art. 30.2 RGPD |
| 03 | [Plantilla de política de privacidad](03-plantilla-politica-privacidad.md) | Arts. 13 y 14 RGPD, art. 11 LOPDGDD |
| 04 | [Plantilla de contrato de encargo](04-plantilla-contrato-encargo.md) | Art. 28 RGPD |
| 05 | [Proveedores y subencargados](05-proveedores-subencargados.md) | Arts. 28.2, 28.4 y capítulo V RGPD |
| 06 | [Análisis de riesgos y decisión sobre la EIPD](06-analisis-riesgos-eipd.md) | Arts. 24, 32 y 35 RGPD |
| 07 | [Procedimiento de ejercicio de derechos](07-procedimiento-derechos.md) | Arts. 12 a 22 RGPD |
| 08 | [Gestión y registro de brechas](08-procedimiento-brechas.md) | Arts. 33 y 34 RGPD |
| 09 | [Política de conservación](09-politica-conservacion.md) | Art. 5.1.e RGPD, art. 32 LOPDGDD |
| 10 | [Modelo de compromiso de confidencialidad](10-modelo-confidencialidad.md) | Arts. 28.3.b y 32.4 RGPD, art. 5 LOPDGDD |

## Marcadores

Las plantillas usan marcadores `{{...}}`.

- Los del club coinciden con las columnas de `clubes`, las mismas que
  devuelve `obtenerResponsableTratamiento()` (`lib/club.ts`):
  `{{nombre}}`, `{{razon_social}}`, `{{cif}}`, `{{domicilio}}`,
  `{{email_proteccion_datos}}` y `{{dpd_contacto}}`.
- Los demás (`{{encargada_nombre}}`, `{{encargada_nif}}`, `{{fecha}}`...)
  se rellenan a mano al generar el documento para firmar, **nunca en el
  repositorio**.

Si `{{dpd_contacto}}` está vacío, el club no tiene DPD y se elimina el
párrafo que lo menciona.

## Generar los PDF

Por ejemplo, con [pandoc](https://pandoc.org/):

```sh
pandoc compliance/04-plantilla-contrato-encargo.md -o contrato-encargo.pdf
```

Los PDF son derivados del Markdown y no se versionan (`.gitignore`).

## Qué se repite por club

Al dar de alta un club nuevo (`docs/INSTALACION_CLUB.md`, paso 11):

| Documento | Por club | Qué hacer |
|-----------|----------|-----------|
| 01 Registro del responsable | Sí | Generarlo con los datos del club y entregárselo |
| 02 Registro del encargado | Una fila | Añadir el club a la tabla de responsables, con la fecha del contrato |
| 03 Política de privacidad | Sí, automática | La publica `npm run club:instalar` (versión 1) con los datos del responsable. Si cambia el email de protección de datos, se cambia en Ajustes › Administración y se publica solo una versión nueva (#879) |
| 04 Contrato de encargo | Sí | Firmarlo con el club antes de meter datos reales; guardarlo fuera del repositorio |
| 05 Proveedores | No | Los DPA son por cuenta de proveedor. Solo comprobar que el proyecto Supabase nuevo está en la UE |
| 06-09 Riesgos y procedimientos | No | Comunes a todos los clubes |
| 10 Confidencialidad | No | Por persona con acceso a los datos, no por club |

## Documentos firmados: fuera del repositorio

Los documentos firmados (contrato de encargo, compromisos de
confidencialidad, DPA aceptados de los proveedores) **no se suben al
repositorio**. Contienen firmas y DNI de quien firma, y quedarían para
siempre en el historial de git. Se guardan aparte, en un almacenamiento
con acceso restringido. Por si acaso, `compliance/firmados/` está en
`.gitignore`.

## Mantenimiento

Estos documentos describen la app **tal como está en el código**. Cuando
una issue de la épica #572 cambie el tratamiento (acuse #578, permisos
#581, RLS #583, auditoría #584, supresión #585, proveedores #586), debe
actualizar también el documento afectado. Lo que todavía no existe aparece
marcado como **Previsto** con su issue.
