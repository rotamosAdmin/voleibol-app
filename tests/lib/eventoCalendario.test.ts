import { describe, it, expect } from 'vitest'
import {
  contenidoIcs,
  enlaceGoogleCalendar,
  enlaceOutlook,
  eventoCalendarioPartido,
  nombreFicheroIcs,
  puedeGuardarEnCalendario,
} from '@/lib/partidos/eventoCalendario'

const AHORA = new Date('2026-10-14T10:00:00Z')

const visitante = {
  id: 'p1',
  fechaHora: '2026-10-18T09:30:00Z',
  equipoNombre: 'Infantil A',
  rival: 'CV Rival, Madrid',
  esLocal: false,
  lugar: 'Pabellón Norte',
  direccion: 'Calle Mayor 1; Madrid',
  jornada: '5',
  competicion: 'Federadas · infantil',
  nombreClub: 'Club Voleibol Collado Villalba',
}

describe('Guardar en calendario (feature #807)', () => {
  it('solo partidos que no han empezado, ni finalizados ni cancelados, con fecha confirmada', () => {
    const base = { estado: 'pendiente', fechaHora: '2026-10-18T09:30:00Z' }
    expect(puedeGuardarEnCalendario(base, AHORA)).toBe(true)
    expect(puedeGuardarEnCalendario({ ...base, fechaHora: '2026-10-14T09:00:00Z' }, AHORA)).toBe(false)
    expect(puedeGuardarEnCalendario({ ...base, estado: 'cancelado' }, AHORA)).toBe(false)
    expect(puedeGuardarEnCalendario({ ...base, estado: 'finalizado' }, AHORA)).toBe(false)
    expect(puedeGuardarEnCalendario({ ...base, fechaPorConfirmar: true }, AHORA)).toBe(false)
    expect(puedeGuardarEnCalendario({ ...base, estado: 'aplazado' }, AHORA)).toBe(true)
  })

  it('evento: «Voleibol:» y local primero, 2 horas, lugar con dirección y descripción con club, competición y jornada', () => {
    const evento = eventoCalendarioPartido(visitante)
    expect(evento.titulo).toBe('Voleibol: CV Rival, Madrid vs Infantil A')
    expect(evento.fin.getTime() - evento.inicio.getTime()).toBe(2 * 60 * 60 * 1000)
    expect(evento.lugar).toBe('Pabellón Norte, Calle Mayor 1; Madrid')
    expect(evento.descripcion).toBe('Club Voleibol Collado Villalba · Federadas · infantil · Jornada 5')
  })

  it('de local, el pabellón propio y su dirección, sin el prefijo «Local»', () => {
    const evento = eventoCalendarioPartido({ ...visitante, esLocal: true, pabellonNombre: 'Pabellón Club', pabellonDireccion: 'Av. del Club 2' })
    expect(evento.titulo).toBe('Voleibol: Infantil A vs CV Rival, Madrid')
    expect(evento.lugar).toBe('Pabellón Club, Av. del Club 2')
  })

  it('enlaces de Google Calendar y Outlook con los datos del evento', () => {
    const evento = eventoCalendarioPartido(visitante)
    const google = new URL(enlaceGoogleCalendar(evento))
    expect(google.origin).toBe('https://calendar.google.com')
    expect(google.searchParams.get('action')).toBe('TEMPLATE')
    expect(google.searchParams.get('dates')).toBe('20261018T093000Z/20261018T113000Z')
    expect(google.searchParams.get('text')).toBe('Voleibol: CV Rival, Madrid vs Infantil A')
    expect(google.searchParams.get('location')).toBe('Pabellón Norte, Calle Mayor 1; Madrid')

    const outlook = new URL(enlaceOutlook(evento))
    expect(outlook.hostname).toBe('outlook.live.com')
    expect(outlook.searchParams.get('subject')).toBe('Voleibol: CV Rival, Madrid vs Infantil A')
    expect(outlook.searchParams.get('startdt')).toBe('2026-10-18T09:30:00.000Z')
    expect(outlook.searchParams.get('enddt')).toBe('2026-10-18T11:30:00.000Z')
  })

  it('.ics con un evento, CRLF y comas y puntos y coma escapados', () => {
    const evento = eventoCalendarioPartido(visitante)
    const ics = contenidoIcs(evento, AHORA)
    expect(ics.split('\r\n')).toEqual(
      expect.arrayContaining([
        'BEGIN:VCALENDAR',
        'UID:partido-p1@rotamos',
        'DTSTAMP:20261014T100000Z',
        'DTSTART:20261018T093000Z',
        'DTEND:20261018T113000Z',
        'SUMMARY:Voleibol: CV Rival\\, Madrid vs Infantil A',
        'LOCATION:Pabellón Norte\\, Calle Mayor 1\\; Madrid',
        'END:VCALENDAR',
      ])
    )
    expect(ics.endsWith('\r\n')).toBe(true)
    expect(nombreFicheroIcs(evento)).toBe('partido-2026-10-18.ics')
  })
})
