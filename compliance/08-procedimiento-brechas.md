# Procedimiento de gestión de brechas de seguridad (arts. 33 y 34 RGPD)

> Orientativo. Revisar con un profesional de protección de datos.

Una **brecha** es cualquier incidente que provoque la destrucción, pérdida,
alteración, comunicación o acceso no autorizados a datos personales. No
hace falta que haya mala fe. Algunos ejemplos en esta app:

- un usuario ve datos de otro club o de otro rol por un fallo de permisos;
- un email con datos personales se envía al destinatario equivocado;
- se filtran credenciales de Supabase, Vercel o del proveedor de email;
- una foto de incidencia que muestra a una persona se descarga y se
  difunde (el bucket es privado, pero quien la recibe por email o la ve
  en Operaciones puede reenviarla);
- se pierde o borra la base de datos sin copia recuperable;
- una migración altera datos personales por error.

## 1. Detección y aviso interno

- Quien detecte el incidente (usuario, entrenador, administración o
  encargada) avisa **en el momento** al club (`{{email_proteccion_datos}}`)
  y a la encargada.
- Si lo detecta la encargada, avisa al club **sin dilación indebida y como
  máximo en 48 horas** ([contrato](04-plantilla-contrato-encargo.md),
  cláusula 3.g).
- El club inicia el registro en ese momento: la hora de detección marca el
  inicio del plazo de 72 horas.

## 2. Contención (encargada)

Según el caso:

- revocar las credenciales comprometidas y rotar los secretos (`.env`,
  claves de Supabase, `CRON_SECRET`, `GOOGLE_CLIENT_SECRET`, SMTP);
- invalidar las sesiones borrando las filas de `sesiones_autenticacion` de
  las cuentas afectadas, o de todas;
- desactivar las cuentas implicadas (`usuarios.activo = false`);
- retirar o hacer privado el archivo expuesto en Storage;
- desplegar el arreglo o revertir el cambio que causó la brecha;
- restaurar desde la copia de seguridad cifrada si hubo pérdida
  (`docs/INSTALACION_CLUB.md` §"Restaurar una copia de seguridad"). Se
  pierde lo que cambió desde la última copia (como mucho un día de datos y
  una semana de archivos), y hay que repetir las supresiones hechas desde
  entonces.

Conservar las pruebas: registros de Vercel y de Supabase, y la hora de cada
acción.

## 3. Evaluación del riesgo (club, con ayuda de la encargada)

Para valorar la gravedad, hay que considerar:

- la **naturaleza de los datos**: el DNI y los datos de menores pesan más;
- el **volumen** de personas afectadas;
- si los datos son **identificables** o estaban cifrados o hasheados;
- las **consecuencias** posibles: suplantación, contacto no deseado con
  menores, daño reputacional;
- si la brecha se ha **contenido**.

La AEPD tiene una herramienta de apoyo, **Comunica-Brecha RGPD**, para
decidir si hay que notificar.

## 4. Notificación

| A quién | Cuándo | Quién notifica |
|---------|--------|----------------|
| **AEPD** (sede electrónica) | Salvo que sea improbable que la brecha suponga un riesgo para los derechos de las personas. En un máximo de **72 horas** desde que se tuvo conocimiento. Si se notifica más tarde, hay que justificar el retraso. Se puede notificar por fases. | El club (responsable) |
| **Interesados** | Si el riesgo es **alto** (art. 34 RGPD), sin dilación indebida, en lenguaje claro. Con menores de 14, a sus tutores. | El club |

La notificación a la AEPD debe incluir (art. 33.3 RGPD):

- la naturaleza de la brecha, las categorías y el número aproximado de
  personas y de registros afectados;
- un contacto (`{{email_proteccion_datos}}` o el DPD);
- las consecuencias probables;
- las medidas adoptadas o propuestas.

## 5. Cierre

- Analizar la causa raíz y corregirla. Si es un fallo de código, abrir
  una issue `bugfix` con su test de regresión.
- Revisar el [análisis de riesgos](06-analisis-riesgos-eipd.md) si la
  brecha revela un riesgo nuevo.

## 6. Registro de brechas (art. 33.5 RGPD)

Hay que registrar **todas** las brechas, también las que no se notifican.
El registro se lleva **fuera del repositorio**. El modelo es este:

| Nº | Detectada (fecha y hora) | Descripción | Datos y personas afectadas | Causa | Medidas de contención | Riesgo (bajo / medio / alto) | ¿Notificada a la AEPD? Fecha | ¿Comunicada a interesados? Fecha | Motivo si no se notificó | Cierre |
|----|--------------------------|-------------|----------------------------|-------|-----------------------|------------------------------|-------------------------------|----------------------------------|--------------------------|--------|
| | | | | | | | | | | |
