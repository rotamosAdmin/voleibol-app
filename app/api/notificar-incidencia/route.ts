import { NextResponse } from 'next/server'
import nodemailer from 'nodemailer'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { crearClienteSupabaseAdmin } from '@/lib/supabaseAdmin'

const TIPOS: Record<string, string> = {
  red: 'Red',
  poste: 'Poste',
  material: 'Material',
  otra: 'Otra',
  conflicto_horario: 'Conflicto de horario',
}

// Evita que un texto con < > & rompa el HTML del correo o inyecte nada raro
function escaparHtml(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

export async function POST(peticion: Request) {
  const supabase = await crearClienteSupabaseServidor()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  }

  const { incidenciaId } = await peticion.json()

  if (!incidenciaId) {
    return NextResponse.json({ error: 'Falta incidenciaId' }, { status: 400 })
  }

  const { data: incidencia, error } = await supabase
    .from('incidencias')
    .select(`
      tipo, descripcion, foto_url, foto_error, fecha_hora,
      reportado_por:perfiles!incidencias_reportado_por_fkey ( nombre ),
      sesiones ( equipos ( nombre ), canchas ( nombre, pabellones ( nombre ) ) ),
      partidos ( rival, equipos ( nombre ), canchas ( nombre, pabellones ( nombre ) ) ),
      pabellones ( nombre ),
      canchas ( nombre )
    `)
    .eq('id', incidenciaId)
    .single()

  if (error || !incidencia) {
    return NextResponse.json({ error: 'No se ha podido leer la incidencia' }, { status: 404 })
  }

  let contexto = ''
  if ((incidencia as any).sesiones) {
    const s = (incidencia as any).sesiones
    contexto = `${s.equipos?.nombre ?? '—'} · ${s.canchas?.pabellones?.nombre ?? ''} ${s.canchas?.nombre ?? ''} (entrenamiento)`
  } else if ((incidencia as any).partidos) {
    const p = (incidencia as any).partidos
    contexto = `${p.equipos?.nombre ?? '—'} vs ${p.rival} · ${p.canchas?.pabellones?.nombre ?? ''} ${p.canchas?.nombre ?? ''} (partido)`
  } else {
    contexto = `${(incidencia as any).pabellones?.nombre ?? '—'} ${(incidencia as any).canchas?.nombre ?? ''} (general)`
  }

  const supabaseAdmin = crearClienteSupabaseAdmin()
  const { data: admins } = await supabaseAdmin.from('perfiles').select('email').eq('rol', 'admin')
  const destinatarios = (admins ?? []).map((a) => a.email).filter(Boolean) as string[]

  if (destinatarios.length === 0) {
    return NextResponse.json({ ok: true, aviso: 'No hay administradores con email configurado' })
  }

  const transportador = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 587,
    secure: false,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
  })

  const tipoLegible = TIPOS[incidencia.tipo] ?? incidencia.tipo
  const nombreReportador = (incidencia as any).reportado_por?.nombre ?? '—'
  const descripcion = incidencia.descripcion ?? '(sin descripción)'
  const fecha = new Date(incidencia.fecha_hora).toLocaleString('es-ES')

  // Versión en texto plano, por si el cliente de correo no muestra HTML
  const textoPlano = [
    'Se ha reportado una nueva incidencia.',
    '',
    `Tipo: ${tipoLegible}`,
    `Contexto: ${contexto}`,
    `Descripción: ${descripcion}`,
    `Reportado por: ${nombreReportador}`,
    `Fecha: ${fecha}`,
    incidencia.foto_url ? `Foto: ${incidencia.foto_url}` : '',
    incidencia.foto_error ? `(Se quiso adjuntar una foto pero no llegó: ${incidencia.foto_error})` : '',
  ].filter(Boolean).join('\n')

  // Versión en HTML, con la foto incrustada de verdad (no solo un enlace)
  const htmlContenido = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #1c2a1e; max-width: 480px;">
      <h2 style="color:#1E5B25; margin:0 0 4px; font-size:18px;">Nueva incidencia (${escaparHtml(tipoLegible)})</h2>
      <p style="margin:0 0 16px; color:#666; font-size:14px;">${escaparHtml(contexto)}</p>

      <p style="margin:0 0 8px; font-size:14px;"><strong>Descripción:</strong> ${escaparHtml(descripcion)}</p>
      <p style="margin:0 0 8px; font-size:14px;"><strong>Reportado por:</strong> ${escaparHtml(nombreReportador)}</p>
      <p style="margin:0 0 16px; font-size:14px;"><strong>Fecha:</strong> ${escaparHtml(fecha)}</p>

      ${incidencia.foto_url ? `
        <p style="margin:0 0 8px; font-size:14px;"><strong>Foto:</strong></p>
        <img src="${incidencia.foto_url}" alt="Foto de la incidencia" style="max-width:100%; width:400px; border-radius:8px; border:1px solid #ddd; display:block;" />
      ` : ''}

      ${incidencia.foto_error ? `
        <p style="margin:16px 0 0; font-size:13px; color:#7A5F0A; background:#FBF0CC; padding:10px 12px; border-radius:8px;">
          Se quiso adjuntar una foto pero no llegó: ${escaparHtml(incidencia.foto_error)}
        </p>
      ` : ''}
    </div>
  `

  try {
    await transportador.sendMail({
      from: `"Gestión de balones" <${process.env.SMTP_USER}>`,
      to: destinatarios.join(','),
      subject: `Nueva incidencia (${tipoLegible}) — ${contexto}`,
      text: textoPlano,
      html: htmlContenido,
    })
  } catch (e: any) {
    return NextResponse.json({ error: 'No se ha podido enviar el email: ' + e.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}