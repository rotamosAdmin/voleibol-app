# Política de privacidad

Especificación de pantalla. Las reglas generales (tokens, tipografía, iconos, radios, componentes canónicos) están en `docs/DESIGN.md`, y el catálogo de componentes en `docs/COMPONENTES.md`. Si esta especificación contradice el mockup, manda el mockup.

---

## Política de privacidad (feature #577)

Sin mockup: página editorial. `/privacidad` es una única ruta pública,
para usuarios con y sin sesión, así que no monta la navegación de ningún
rol:

* `AppHeader` sin acciones;
* columna de lectura (`max-w-3xl`) sobre marfil;
* enlace "Volver" (`ArrowLeft`);
* `PageHeader` con "Última actualización · Versión N" como subtítulo.

El Markdown del texto versionado se pinta con Oswald mayúsculas en los
`h2` e Inter en el cuerpo, con tablas de borde `line` de 1px, sin tarjetas
ni sombras (`ContenidoTextoLegal`). Sin versión publicada se muestra un
`EmptyState`.

`EnlacePrivacidad` (Inter `text-xs`, `text-text-secondary`) es el enlace
discreto donde no hay menú en el que ponerlo:

* bajo el formulario de `AuthLayout`, en una línea con el nombre de la
  aplicación como texto plano, mismo tamaño y color: "Política de
  privacidad · Rotamos" (feature #733) y, debajo, el número de versión
  (`vX.Y.Z`, mismo tamaño y color; feature #1075). Es la única pantalla con
  "Rotamos": la cabecera, el sidebar y el resto de la app son solo del club;
* en el `pie` de `AppLayout` de Deportista y Familia, separado del
  contenido por una línea `border-line`.

Modal (feature #863): desde dentro de la app y desde el login la política
no sustituye a la pantalla, se abre en un `Modal` `ancho="xl"` con `X`
(`conCerrar`), de modo que se ve que la aplicación "sigue ahí". Lo hace
`BotonPrivacidad` → `ModalPrivacidad` (`components/ui/`): `EnlacePrivacidad`,
la entrada «Privacidad» de `AdminSidebar` y `BottomNav` (prop `modal:
"privacidad"` del item, botón en vez de `Link`), `FilaPrivacidadMas` (las
pantallas «Más» de Admin y Entrenador) y «Leer la política de privacidad
completa» de la pantalla de acuse. El texto lo carga la ruta pública
`GET /api/privacidad` (no una Server Action: ver bugfix #802). `/privacidad` se conserva para el
enlace del email de invitación y el acceso directo.
