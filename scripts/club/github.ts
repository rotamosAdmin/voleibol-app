/**
 * Lo que comparten los comandos que reescriben un secreto de GitHub con
 * todos los clubes (`web-publica:clubes`, `copias:clubes`): la confirmación
 * por consola y la llamada a GitHub CLI.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { Interface } from 'node:readline/promises'
import { ErrorEntornoClub } from './entornoClub'

/** Donde lo instala el instalador de GitHub CLI en Windows, por si no está en el PATH. */
const GH_WINDOWS = 'C:\\Program Files\\GitHub CLI\\gh.exe'

export async function confirmar(rl: Interface, pregunta: string): Promise<boolean> {
  const respuesta = (await rl.question(`${pregunta} (s/N) `)).trim().toLowerCase()
  return respuesta === 's' || respuesta === 'si' || respuesta === 'sí'
}

/**
 * Ejecuta `gh` con `entrada` por stdin (así un secreto nunca sale por
 * pantalla ni en la línea de comandos); prueba la ruta de Windows si no está
 * en el PATH.
 */
export function gh(args: string[], entrada?: string): Promise<number> {
  const lanzar = (binario: string) =>
    new Promise<number>((resolve, reject) => {
      const hijo = spawn(binario, args, { stdio: [entrada === undefined ? 'inherit' : 'pipe', 'inherit', 'inherit'] })
      hijo.on('error', reject)
      hijo.on('exit', (codigo, senal) => resolve(codigo ?? (senal ? 1 : 0)))
      if (entrada !== undefined) hijo.stdin!.end(entrada)
    })
  return lanzar('gh').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' && process.platform === 'win32' && existsSync(GH_WINDOWS)) return lanzar(GH_WINDOWS)
    if (error.code === 'ENOENT') {
      throw new ErrorEntornoClub('No se encuentra GitHub CLI (gh): instálalo y haz «gh auth login».')
    }
    throw error
  })
}
