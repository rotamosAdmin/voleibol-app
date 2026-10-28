import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Techdebt #1039: un email que se envía a una dirección que elige quien lo
// pide (recuperar contraseña, cambiar de email) es una forma de llenar un
// buzón ajeno de correos y de que Brevo bloquee la cuenta del club. Cada
// fichero que llama a `sendMail` tiene que decir aquí a quién escribe: o la
// dirección la elige quien lo pide y entonces pasa por un límite de
// `lib/auth/limiteIntentos.ts` antes de enviar, o va a destinatarios que ya
// están en la base y solo lo dispara quien tiene permiso. Ver
// docs/ARCHITECTURE.md §Patrones («Límite de peticiones y abuso»).

type Destino =
  | { tipo: 'direccion-elegida'; limiteEn: string; limite: string }
  | { tipo: 'destinatarios-del-club'; motivo: string }

const EMAILS: Record<string, Destino> = {
  'lib/auth/cambioEmail.ts': { tipo: 'direccion-elegida', limiteEn: 'lib/auth/cambioEmail.ts', limite: 'admitirSolicitudCambioEmail' },
  'lib/auth/recuperacion.ts': { tipo: 'direccion-elegida', limiteEn: 'lib/actions/auth.ts', limite: 'admitirSolicitudRecuperacion' },
  'lib/auth/invitacion.ts': {
    tipo: 'destinatarios-del-club',
    motivo: 'la invitación la envían quienes tienen permiso de personas, a la persona que dan de alta',
  },
  'lib/notificarIncidencia.ts': { tipo: 'destinatarios-del-club', motivo: 'responsables del club con aviso activado, al reportar una incidencia' },
  'lib/notificarSesion.ts': { tipo: 'destinatarios-del-club', motivo: 'deportistas y familias del equipo de la sesión, desde acciones con permiso' },
}

function ficheros(dir: string): string[] {
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre)
    if (statSync(ruta).isDirectory()) return nombre === 'node_modules' ? [] : ficheros(ruta)
    return /\.(ts|tsx)$/.test(nombre) ? [ruta] : []
  })
}

const RAIZ = process.cwd()
const leer = (ruta: string) => readFileSync(join(RAIZ, ruta), 'utf8')
const envian = ['app', 'lib', 'scripts']
  .flatMap((dir) => ficheros(join(RAIZ, dir)))
  .map((ruta) => relative(RAIZ, ruta).replace(/\\/g, '/'))
  .filter((ruta) => /\.sendMail\(/.test(leer(ruta)))

describe('emails con límite (techdebt #1039)', () => {
  it('todo fichero que envía emails está en la tabla, con a quién escribe', () => {
    const sinDecidir = envian.filter((ruta) => !(ruta in EMAILS))

    expect(sinDecidir, 'Añádelo a EMAILS: ¿la dirección la elige quien lo pide (necesita límite) o es un destinatario del club?').toEqual([])
  })

  it('la tabla no lista ficheros que ya no envían emails', () => {
    expect(Object.keys(EMAILS).filter((ruta) => !envian.includes(ruta))).toEqual([])
  })

  it.each(Object.entries(EMAILS).filter(([, destino]) => destino.tipo === 'direccion-elegida'))(
    '%s pasa por su límite antes de enviar',
    (ruta, destino) => {
      const { limiteEn, limite } = destino as Extract<Destino, { tipo: 'direccion-elegida' }>
      const codigo = leer(limiteEn)

      expect(codigo).toMatch(new RegExp(`${limite}\\(`))
      // Cuando el límite está en el mismo fichero, se comprueba antes del primer envío.
      if (limiteEn === ruta) expect(codigo.indexOf(`${limite}(`)).toBeLessThan(codigo.indexOf('.sendMail('))
    }
  )
})
