import { redirect, notFound } from 'next/navigation'
import { conLecturasAgrupadas, conTransaccion } from '@/lib/db/conTransaccion'
import { huecoLibreDeSesion } from '@/lib/db/huecoLibre'
import { obtenerUsuarioActual } from '@/lib/auth/sesion'
import { obtenerEntrenadoresActivos } from '@/lib/entrenador/listaEntrenadores'
import {
  ajustarBalonesRecibidos,
  marcarSesionesEnCurso,
  obtenerSesionDeEntrenador,
  obtenerSesionPareja,
} from '@/lib/entrenador/pantallaSesion'
import PantallaSesion from './PantallaSesion'
import { entrenamientoTerminado } from '@/lib/entrenamientoTerminado'
import { exigirPermiso } from '@/lib/auth/permisos'

export default async function PaginaSesion({ params }: { params: Promise<{ id: string }> }) {
  await exigirPermiso('accederEntrenador')
  const { id } = await params

  const usuarioId = await obtenerUsuarioActual()
  if (!usuarioId) redirect('/login')

  // Las lecturas en una sola transacción (techdebt #899); los ajustes
  // automáticos de más abajo escriben, y van después, cada uno en la suya.
  const [sesionFila, entrenadores] = await conLecturasAgrupadas(
    () =>
      Promise.all([
        conTransaccion(async (client) => {
          const fila = await obtenerSesionDeEntrenador(client, id, usuarioId)
          if (!fila) return null

          // Issue #261: la sesión "pareja" de hoy, si el horario está
          // fusionado, para presentarlas como una única sesión. Si el otro
          // horario aún no se ha materializado, se trata como una sesión
          // normal, sin fusión visible.
          const filaPareja = fila.horario_fusionado_con_id
            ? await obtenerSesionPareja(client, fila.horario_fusionado_con_id, fila.fecha_hora)
            : null

          return { fila, filaPareja }
        }, usuarioId),
        conTransaccion(obtenerEntrenadoresActivos, usuarioId),
      ]),
    usuarioId
  )

  if (!sesionFila) notFound()
  const { fila: filaPrincipal, filaPareja } = sesionFila

  const sesion = {
    id: filaPrincipal.id,
    fecha_hora: filaPrincipal.fecha_hora,
    duracion_minutos: filaPrincipal.duracion_minutos,
    balones_recibidos: filaPrincipal.balones_recibidos,
    balones_recibidos_confirmado: filaPrincipal.balones_recibidos_confirmado,
    balones_perdidos: filaPrincipal.balones_perdidos,
    estado: filaPrincipal.estado,
    cancha_id: filaPrincipal.cancha_id,
    tipo_balon: filaPrincipal.tipo_balon,
    nota_horario_real: filaPrincipal.nota_horario_real,
    conflicto_aviso: filaPrincipal.conflicto_aviso,
    motivo_cancelacion: filaPrincipal.motivo_cancelacion,
    entrenador_asignado_id: filaPrincipal.entrenador_asignado_id,
    entrenador_real_id: filaPrincipal.entrenador_real_id,
    horario_planificado_id: filaPrincipal.horario_planificado_id,
    comentario_cierre_automatico: filaPrincipal.comentario_cierre_automatico,
    equipos: {
      nombre: filaPrincipal.equipo_nombre,
      tipo_liga: filaPrincipal.equipo_tipo_liga,
      entrenador_principal_id: filaPrincipal.equipo_entrenador_principal_id,
      entrenador_secundario_id: filaPrincipal.equipo_entrenador_secundario_id,
    },
    canchas: {
      nombre: filaPareja ? `${filaPrincipal.cancha_nombre} + ${filaPareja.cancha_nombre}` : filaPrincipal.cancha_nombre,
      pabellones: { nombre: filaPrincipal.pabellon_nombre, direccion: filaPrincipal.pabellon_direccion },
    },
    entrenador_real: filaPrincipal.entrenador_real_nombre ? { nombre: filaPrincipal.entrenador_real_nombre } : null,
    entrenador_asignado: filaPrincipal.entrenador_asignado_nombre ? { nombre: filaPrincipal.entrenador_asignado_nombre } : null,
  }

  const esPrincipalDelEquipo = sesion.equipos.entrenador_principal_id === usuarioId
  const esSegundoDelEquipo = sesion.equipos.entrenador_secundario_id === usuarioId
  // Bugfix #146: un entrenamiento terminado se queda como esté — ni
  // cancelar ni deshacer (PantallaSesion usa puedeCancelar para los dos).
  const puedeCancelar = (esPrincipalDelEquipo || esSegundoDelEquipo
    || sesion.entrenador_asignado_id === usuarioId || sesion.entrenador_real_id === usuarioId)
    && !entrenamientoTerminado(sesion.fecha_hora, sesion.duracion_minutos)
  const esSuya = sesion.entrenador_asignado_id === usuarioId || sesion.entrenador_real_id === usuarioId || esSegundoDelEquipo || esPrincipalDelEquipo
  if (!esSuya) redirect('/entrenador')

  // Solo pasa a "en_curso" cuando la abre quien realmente la va a llevar
  // (entrenador_real_id). Si la abre el segundo entrenador solo para
  // consultarla, no debe cambiar de estado — el principal ni se ha
  // enterado todavía. Issue #261: si está fusionada, la pareja pasa a
  // en_curso a la vez — se comportan como una única sesión.
  if (sesion.estado === 'pendiente' && usuarioId === sesion.entrenador_real_id) {
    await conTransaccion((client) => marcarSesionesEnCurso(client, filaPareja ? [sesion.id, filaPareja.id] : [sesion.id]), usuarioId)
    sesion.estado = 'en_curso'
    if (filaPareja) filaPareja.estado = 'en_curso'
  }

  if (!sesion.balones_recibidos_confirmado && sesion.estado !== 'finalizada' && sesion.estado !== 'cancelada') {
    const disponibles = await conTransaccion((client) => ajustarBalonesRecibidos(client, sesion), usuarioId)
    if (disponibles !== null) sesion.balones_recibidos = disponibles
  }

  // Issue #261: la pareja tiene su propio cancha_id/tipo_balon (inventario
  // por pista) — el mismo auto-ajuste se aplica por separado a su lado.
  if (
    filaPareja &&
    !filaPareja.balones_recibidos_confirmado &&
    filaPareja.estado !== 'finalizada' &&
    filaPareja.estado !== 'cancelada'
  ) {
    const disponiblesPareja = await conTransaccion((client) => ajustarBalonesRecibidos(client, filaPareja), usuarioId)
    if (disponiblesPareja !== null) filaPareja.balones_recibidos = disponiblesPareja
  }

  // Balones combinados (issue #261): el total de las dos pistas es lo que
  // ve y ajusta el entrenador — balones_recibidos/perdidos de la sesión
  // principal siguen siendo los que absorben los deltas +1/-1 (ver
  // actions.ts), ya con el auto-ajuste anterior aplicado a cada lado.
  sesion.balones_recibidos = (sesion.balones_recibidos ?? 0) + (filaPareja?.balones_recibidos ?? 0)
  sesion.balones_perdidos = (filaPrincipal.balones_perdidos ?? 0) + (filaPareja?.balones_perdidos ?? 0)

  const huecoLibre = sesion.estado === 'cancelada' ? await conTransaccion((client) => huecoLibreDeSesion(client, sesion.id), usuarioId) : false

  return (
    <PantallaSesion
      sesion={sesion}
      entrenadores={entrenadores ?? []}
      usuarioId={usuarioId}
      puedeCancelar={puedeCancelar}
      huecoLibre={huecoLibre}
    />
  )
}
