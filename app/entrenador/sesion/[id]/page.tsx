import { redirect, notFound } from 'next/navigation'
import { crearClienteSupabaseServidor } from '@/lib/supabaseServer'
import { conTransaccion } from '@/lib/db/conTransaccion'
import PantallaSesion from './PantallaSesion'

export default async function PaginaSesion({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await crearClienteSupabaseServidor()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [{ data: sesion, error }, { data: entrenadores }] = await Promise.all([
    supabase
      .from('sesiones')
      .select(`
        id, fecha_hora, duracion_minutos, balones_recibidos, balones_recibidos_confirmado, balones_perdidos, estado, cancha_id, tipo_balon,
        nota_horario_real, conflicto_aviso, motivo_cancelacion,
        entrenador_asignado_id, entrenador_real_id,
        equipos ( nombre, entrenador_principal_id, entrenador_secundario_id ),
        canchas ( nombre, pabellones ( nombre ) ),
        entrenador_real:perfiles!sesiones_entrenador_real_id_fkey ( nombre )
      `)
      .eq('id', id)
      .single(),
    supabase.rpc('entrenadores_activos'),
  ])

  if (error || !sesion) notFound()

  const esPrincipalDelEquipo = (sesion.equipos as any)?.entrenador_principal_id === user.id
  const esSegundoDelEquipo = (sesion.equipos as any)?.entrenador_secundario_id === user.id
  const puedeCancelar = esPrincipalDelEquipo || esSegundoDelEquipo
    || sesion.entrenador_asignado_id === user.id || sesion.entrenador_real_id === user.id
  const esSuya = sesion.entrenador_asignado_id === user.id || sesion.entrenador_real_id === user.id || esSegundoDelEquipo || esPrincipalDelEquipo
  if (!esSuya) redirect('/entrenador')

  // Solo pasa a "en_curso" cuando la abre quien realmente la va a llevar
  // (entrenador_real_id). Si la abre el segundo entrenador solo para
  // consultarla, no debe cambiar de estado — el principal ni se ha
  // enterado todavía.
  if (sesion.estado === 'pendiente' && user.id === sesion.entrenador_real_id) {
    await conTransaccion(async (client) => {
      await client.query("update sesiones set estado = 'en_curso' where id = $1", [sesion.id])
    }, user.id)
    sesion.estado = 'en_curso'
  }

  if (!sesion.balones_recibidos_confirmado && sesion.estado !== 'finalizada' && sesion.estado !== 'cancelada') {
    const { data: disponibles } = await supabase.rpc('balones_disponibles_cancha', {
      p_cancha_id: sesion.cancha_id,
      p_tipo_balon: sesion.tipo_balon,
    })

    if (typeof disponibles === 'number' && disponibles !== sesion.balones_recibidos) {
      await conTransaccion(async (client) => {
        await client.query('select actualizar_balones_automatico($1, $2)', [sesion.id, disponibles])
      }, user.id)
      sesion.balones_recibidos = disponibles
    }
  }

  let huecoLibre = false
  if (sesion.estado === 'cancelada') {
    const { data: sigueEnConflicto } = await supabase.rpc('sesion_sigue_en_conflicto', { p_sesion_id: sesion.id })
    huecoLibre = !sigueEnConflicto
  }

  return (
    <PantallaSesion
      sesion={sesion as any}
      entrenadores={entrenadores ?? []}
      usuarioId={user.id}
      puedeCancelar={puedeCancelar}
      huecoLibre={huecoLibre}
    />
  )
}
