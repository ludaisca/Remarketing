import type { Fragment } from "postgres";
import type { Bd } from "../bd.js";
import { DIAS_CAMPANA } from "../seleccion/reglas.js";
import type { Via } from "../salida.js";
import { ahoraEnMexico, diaHabil, sumarDias } from "../tiempo.js";
import { type AjustesDeEnvios, leerAjustesDeEnvios } from "./ajustes.js";
import { DIAS_COMPARACION, sorteo } from "./comparacion.js";
import { type Disponible, leerMensajes } from "./mensajes.js";
import { type Asignacion, type Falta, limiteDeMeta, type Numero, type Persona, repartir, topeDe } from "./reparto.js";

/** Con datos más viejos que esto ya no se sabe con quién habló un ejecutivo. */
export const DIAS_DE_DATOS = 3;

export type Clave = "apagado" | "no_habil" | "fuera_de_horario" | "sin_lista" | "datos_viejos" | "sin_numeros" | "sin_mensajes" | "terminada" | "enviando";

export interface NumeroDeEnvios extends Numero {
  via: Via; nombre: string; telefono: string; calidad: string | null; limite: string | null; por_dia: number; detenido: string | null; detenido_en: Date | null; espera_hasta: Date | null;
  /** Lo que se le permite hoy y lo que le queda. */
  tope: number; quedan: number;
  /** Por qué no puede mandar; null si puede. */
  impide: string | null;
  mandados: number; entregados: number; leidos: number; respondieron: number; fallidos: number; bajas: number; ultimo: Date | null;
}
export interface Situacion {
  clave: Clave; traba: Clave | null; hoy: string; hora: number; ajustes: AjustesDeEnvios;
  lista: { dia: string; datos_hasta: string | null; total: number } | null;
  numeros: NumeroDeEnvios[]; mensajes: Disponible[]; pendientes: number; asignados: Asignacion[]; comparacion: Asignacion[]; faltas: { persona: Persona; falta: Falta }[];
}

/**
 * Lo que puede haber cambiado desde que se hizo la lista: una baja, un mensaje de otro
 * sistema, una respuesta. Se revisa al enseñar la lista y otra vez al apartar cada envío.
 */
export const sigueLibre = (bd: Bd, telefono: Fragment, hoy: string): Fragment => {
  const desde = sumarDias(hoy, -DIAS_CAMPANA);
  return bd`
    not exists (select 1 from bloqueos b where b.telefono = ${telefono} and b.activo)
    and not exists (select 1 from comparacion k where k.telefono = ${telefono} and k.dia > ${sumarDias(hoy, -DIAS_COMPARACION)})
    and not exists (select 1 from envios_previos v where v.telefono = ${telefono} and v.dia > ${desde})
    and not exists (
      select 1 from envios e left join mensajes m on m.id = e.mensaje
      where e.telefono = ${telefono} and (e.dia >= ${hoy} or (e.dia > ${desde} and e.estado <> 'rechazado' and m.estado is distinct from 'fallido')))
    and not exists (
      select 1 from mensajes m where m.telefono = ${telefono} and m.fecha > ${desde}::date and (m.entra or (m.tipo <> 'template' and not m.prueba)))`;
};

const CONECTADO = "CONNECTED";
function impedimento(n: { detenido: string | null; conexion: string | null; estado: string | null; calidad: string | null; segmentos: string[]; via: Via }): string | null {
  if (n.detenido) return n.detenido;
  if (n.conexion) return n.conexion;
  if (n.estado !== CONECTADO) return n.via === "meta" ? "No aparece conectado en Meta." : "No aparece conectado en Colibly.";
  if (n.calidad === "RED") return "Meta bajó su calidad a roja.";
  return n.segmentos.length ? null : "Falta elegir a quién le escribe.";
}

async function leerNumeros(bd: Bd, dia: string): Promise<NumeroDeEnvios[]> {
  const filas = await bd<(Omit<NumeroDeEnvios, "tope" | "quedan" | "impide"> & { waba_id: string | null; estado: string | null; conexion: string | null; gastados: number })[]>`
    select n.id, n.via, n.waba_id, coalesce(n.alias, n.nombre, n.telefono) as nombre, n.telefono, n.segmentos, n.esferas, n.por_dia, n.limite, n.calidad, n.estado, n.detenido, n.detenido_en, n.espera_hasta,
      case when n.via = 'meta' then a.problema when c.llave_cifrada is null then 'Colibly no está conectado.' else c.problema end as conexion, d.*
    from numeros n left join meta_apps a on a.id = n.app left join colibly c on n.via = 'colibly'
      cross join lateral (
        select count(*)::int as gastados, count(*) filter (where e.estado <> 'rechazado')::int as mandados, count(*) filter (where m.estado in ('entregado', 'leido'))::int as entregados,
          count(*) filter (where m.estado = 'leido')::int as leidos, count(*) filter (where e.estado = 'rechazado' or m.estado = 'fallido')::int as fallidos,
          count(*) filter (where exists (select 1 from mensajes r where r.numero_id = e.numero_id and r.telefono = e.telefono and r.entra and r.fecha >= e.creado_en))::int as respondieron,
          count(*) filter (where exists (select 1 from bloqueos b where b.telefono = e.telefono and b.activo and b.origen = 'respuesta' and b.cambiado_en >= e.creado_en))::int as bajas,
          max(e.creado_en) as ultimo
        from envios e left join mensajes m on m.id = e.mensaje where e.numero_id = n.id and e.dia = ${dia}
      ) d
    where n.activo order by n.conectado_en, n.id`;
  // El límite de Meta es de toda la cuenta, no de cada número.
  const porCuenta = new Map<string, number>();
  for (const n of filas) porCuenta.set(n.waba_id ?? n.id, (porCuenta.get(n.waba_id ?? n.id) ?? 0) + n.gastados);
  return filas.map(({ waba_id, conexion, estado, gastados, ...n }) => {
    const tope = topeDe(n);
    const cuenta = (limiteDeMeta(n.limite) ?? Infinity) - porCuenta.get(waba_id ?? n.id)!;
    return { ...n, tope, quedan: Math.max(0, Math.min(tope - gastados, cuenta)), impide: impedimento({ ...n, conexion, estado }) };
  });
}

/** Todo lo que hace falta para decidir qué sigue, leído de una vez. */
export async function leerSituacion(bd: Bd, ahora: Date): Promise<Situacion> {
  const { dia: hoy, hora } = ahoraEnMexico(ahora);
  const [ajustes, [lista], [{ por_dia: porDia }], [{ sal }]] = await Promise.all([
    leerAjustesDeEnvios(bd),
    bd<{ dia: string; datos_hasta: string | null; total: number }[]>`
      select l.dia::text, c.datos_hasta::text, (select count(*)::int from lista_telefonos t where t.dia = l.dia) as total
      from listas l join calculos c on c.id = l.calculo_id where l.dia >= ${hoy} order by l.dia limit 1`,
    bd<[{ por_dia: number }]>`select por_dia from ajustes`, bd<[{ sal: string }]>`select sal from ajustes_envios`,
  ]);
  const dia = lista?.dia ?? hoy;
  const [numeros, mensajes, pendientes] = await Promise.all([
    leerNumeros(bd, dia), leerMensajes(bd, hoy),
    bd<Persona[]>`select t.telefono, t.nombre, t.contacto_id, t.tipo, t.registro from lista_telefonos t where t.dia = ${dia} and ${sigueLibre(bd, bd`t.telefono`, hoy)} order by t.posicion`,
  ]);
  const listos = numeros.filter((n) => !n.impide);
  const gastados = numeros.reduce((a, n) => a + n.mandados, 0);
  const { asignados, comparacion, faltas } = repartir(pendientes, listos, mensajes.filter((m) => m.usar && !m.estorba), new Map(listos.map((n) => [n.id, n.quedan])), Math.max(0, porDia - gastados), sorteo(sal, ajustes.comparacion));
  // Lo que falta de Limenka. Se avisa también con los envíos apagados, para arreglarlo antes de encenderlos.
  const traba: Clave | null = !lista ? "sin_lista" : !lista.datos_hasta || lista.datos_hasta < sumarDias(hoy, -DIAS_DE_DATOS) ? "datos_viejos" : null;
  const clave = ((): Clave => {
    if (!ajustes.encendido) return "apagado";
    if (diaHabil(hoy) !== hoy) return "no_habil";
    if (hora < ajustes.hora_desde || hora >= ajustes.hora_hasta) return "fuera_de_horario";
    if (!lista || lista.dia !== hoy) return "sin_lista";
    if (traba) return traba;
    if (!listos.length) return "sin_numeros";
    if (asignados.length) return "enviando";
    return faltas.some((f) => f.falta === "sin_mensaje") && !faltas.some((f) => f.falta === "sin_cupo") ? "sin_mensajes" : "terminada";
  })();
  return { clave, traba, hoy, hora, ajustes, lista: lista ?? null, numeros, mensajes, pendientes: pendientes.length, asignados, comparacion, faltas };
}
