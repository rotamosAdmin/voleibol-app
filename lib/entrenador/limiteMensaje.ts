/**
 * Límite del contador del editor del Dashboard del Entrenador (issue #527,
 * mockup `mensajeCreacionEntrenador.png`: "56/300"). Módulo aparte de
 * `gestionarMensajeEquipo.ts` para que el componente cliente pueda
 * importarlo sin arrastrar `pg` al bundle del navegador.
 */
export const LIMITE_CONTENIDO_MENSAJE = 300
