# Registro de actividades de tratamiento del encargado (art. 30.2 RGPD)

> Orientativo. Revisar con un profesional de protección de datos antes de
> usarlo con datos reales.

## Encargada del tratamiento

| Campo | Valor |
|-------|-------|
| Nombre | `{{encargada_nombre}}` |
| NIF | `{{encargada_nif}}` (no se rellena en el repositorio) |
| Condición | Persona física. Al darse de alta como autónoma, se actualizará este registro y se renovarán los contratos de encargo. |
| Contacto | `{{encargada_email}}` |
| DPD | No designado. |

Versión del registro: `{{fecha}}`.

## Responsables por cuenta de los que trata datos

Una fila por club con contrato de encargo firmado
([04-plantilla-contrato-encargo.md](04-plantilla-contrato-encargo.md)).

| Club (responsable) | CIF | Contacto | Contrato firmado el |
|--------------------|-----|----------|---------------------|
| `{{razon_social}}` | `{{cif}}` | `{{email_proteccion_datos}}` | `{{fecha_contrato}}` |

## Categorías de tratamientos que realiza por cuenta de cada club

Todas se prestan a través de la misma aplicación web, **Rotamos**, y los
datos de cada club se separan por `club_id`.

1. **Alojamiento y mantenimiento de la aplicación**: base de datos,
   copias de seguridad, despliegue y corrección de errores. Abarca todas
   las actividades A1-A6 del [registro del responsable](01-registro-actividades-responsable.md).
2. **Envío de comunicaciones esenciales** en nombre del club: invitaciones,
   recuperación de contraseña y avisos de incidencias (actividad A5).
3. **Soporte técnico**: acceso puntual a Producción para resolver
   incidencias, solo cuando es necesario y siempre en nombre del club.
4. **Ejercicio de derechos y supresión**: ejecuta en la base de datos las
   peticiones que el club le traslade
   ([07-procedimiento-derechos.md](07-procedimiento-derechos.md)) cuando
   la app no las cubre: la baja, la supresión y la exportación se hacen
   desde la propia app (#585); a mano quedan, por ejemplo, consultar una
   copia bloqueada a petición de una autoridad.

La encargada **no** usa los datos para fines propios, **no** los cede y
**no** los usa para probar la app: los tests se ejecutan contra una base de
datos local con datos ficticios.

## Subencargados

Ver [05-proveedores-subencargados.md](05-proveedores-subencargados.md).

## Transferencias internacionales

Ver [05-proveedores-subencargados.md](05-proveedores-subencargados.md). La
base de datos está en la UE (Supabase `eu-west-1`, Irlanda).

## Medidas técnicas y organizativas

Ver [06-analisis-riesgos-eipd.md](06-analisis-riesgos-eipd.md), apartado
"Medidas". Resumen de las que dependen de la encargada:

- Credenciales de los proveedores (Supabase, Vercel, GitHub, Google Cloud,
  email, Backblaze) con contraseña única y segundo factor activado. **A
  verificar** por la encargada en cada cuenta.
- Copia de seguridad diaria de cada club, cifrada con una clave que solo
  tiene la encargada y guardada en la UE durante 30 días (#903,
  `docs/CI.md` §"Copias de seguridad").
- Las migraciones en Producción las ejecuta personalmente la encargada,
  nunca un proceso automático.
- Los secretos (`.env*`) no se versionan.
- Los documentos firmados no entran en el repositorio.
