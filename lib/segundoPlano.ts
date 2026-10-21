import { after } from 'next/server'

/**
 * Lanza una tarea que no debe retrasar la respuesta (p. ej. un email) pero sí
 * sobrevivir a ella: en serverless (Vercel) la función se congela al enviar
 * la respuesta y una promesa suelta se pierde a medias. `after()` de Next
 * mantiene viva la función hasta que la tarea termina.
 *
 * Un fallo queda en el log con la etiqueta (nunca con datos personales: no se
 * vuelca el mensaje del error, que puede incluir emails o nombres).
 *
 * Fuera de un ámbito de petición (scripts, tests sin mock) `after()` lanza;
 * entonces la tarea se ejecuta al momento, igual que antes de existir este
 * helper.
 */
export function enSegundoPlano(etiqueta: string, tarea: () => Promise<unknown>): void {
  const ejecutar = async () => {
    try {
      await tarea()
    } catch (error) {
      console.error(`[segundo plano] ${etiqueta} falló (${(error as Error)?.name ?? 'Error'})`)
    }
  }
  try {
    after(ejecutar)
  } catch {
    void ejecutar()
  }
}
