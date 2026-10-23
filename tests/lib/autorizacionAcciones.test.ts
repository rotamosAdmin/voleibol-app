import { describe, it, expect } from 'vitest'
import {
  analizarFichero,
  clavePuntoDeEntrada,
  ENVOLTORIOS,
  ficheroDeModulo,
  PUBLICAS,
  puntosDeEntrada,
} from '../setup/puntosDeEntradaServidor'

// Techdebt #895: cada función exportada de un fichero `'use server'` y cada
// `GET`/`POST`/… de `app/api` llega a una comprobación de sesión
// (`obtenerUsuarioActual`, los envoltorios de `lib/actions/accion.ts`), de
// permiso (`comprobarPermiso`, `exigirPermiso`…) o del secreto de los crons
// (`autorizadoComoCron`). Una acción nueva que no compruebe nada hace fallar
// este test; si es pública a propósito, va en `PUBLICAS`
// (`tests/setup/puntosDeEntradaServidor.ts`) con su motivo.

describe('autorización de Server Actions y Route Handlers', () => {
  const entradas = puntosDeEntrada()

  it('encuentra las acciones y las rutas', () => {
    expect(entradas.filter((e) => !e.esRuta).length).toBeGreaterThan(100)
    expect(entradas.filter((e) => e.esRuta).length).toBeGreaterThan(15)
  })

  it('cada punto de entrada no público llega a una comprobación de sesión, permiso o secreto de cron', () => {
    const sinComprobacion = entradas.filter((e) => !(clavePuntoDeEntrada(e) in PUBLICAS) && !e.llegaAComprobacion)
    expect(sinComprobacion.map(clavePuntoDeEntrada)).toEqual([])
  })

  it('cada pública sigue existiendo y sigue sin comprobación', () => {
    for (const clave of Object.keys(PUBLICAS)) {
      const entrada = entradas.find((e) => clavePuntoDeEntrada(e) === clave)
      expect(entrada, `${clave} ya no existe: quítalo de PUBLICAS`).toBeDefined()
      expect(entrada!.llegaAComprobacion, `${clave} ya comprueba la sesión: quítalo de PUBLICAS`).toBe(false)
    }
  })

  it.each(ENVOLTORIOS)('el envoltorio %s llega él mismo a una comprobación', (envoltorio) => {
    const [modulo, funcion] = envoltorio.split('#')
    expect(analizarFichero(ficheroDeModulo(modulo), false).exportadas.get(funcion)).toBe(true)
  })
})
