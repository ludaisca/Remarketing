import type { Fragment } from "postgres";
import type { Bd } from "../bd.js";
import { SIN_PERSONA } from "../colibly/avisos.js";

// Qué pasó después de un mensaje. Aquí se decide qué cuenta como respuesta,
// cotización o venta, para que todas las pantallas digan el mismo número.

/** Plazos de la metodología. */
export const DIAS_RESPUESTA = 30;
export const DIAS_COTIZACION = 30;
export const DIAS_VENTA = 60;
export const HORAS_PARA_CONTESTAR = 24;
/** Lo que la IA de los chats considera alguien interesado. */
export const INTERESADOS = ["interesado", "oportunidad", "prioridad"];

/** Las cotizaciones nuevas y los pedidos desde el primer envío, con el teléfono de su contacto: «clave» y «fecha». */
const DESDE_EL_PRIMERO = (bd: Bd) => bd`(select min(creado_en) from envios)`;
const cotizaciones = (bd: Bd): Fragment => bd`
  (select k.clave, q.fecha from cotizaciones q join claves k on k.contacto_id = q.contacto_id where not q.ausente and q.fecha >= ${DESDE_EL_PRIMERO(bd)})`;
/** Aprobados, que no sean demo ni se hayan cancelado o devuelto completos: las mismas reglas que la selección. */
const ventas = (bd: Bd): Fragment => bd`
  (select k.clave, o.creado_en as fecha from pedidos o join claves k on k.contacto_id = o.contacto_id where not o.ausente and not o.es_demo and lower(o.estatus) = 'aprobado'
    and lower(coalesce(o.estatus_salida, '')) not in ('cancelado', 'devolución total', 'devolucion total') and o.creado_en >= ${DESDE_EL_PRIMERO(bd)})`;

/**
 * Las señales de un envío «e», con su mensaje en «m». Parten de lo que pasó
 * (pocas cotizaciones, pocas respuestas) y buscan su envío, no al revés: con
 * decenas de miles de envíos eso es lo que las hace rápidas.
 */
export function senales(bd: Bd) {
  const dias = (n: number) => bd`${n}::int * interval '1 day'`;
  // Si hubo dos mensajes, lo que siguió cuenta para el último.
  const alUltimo = (hechos: Fragment, plazo: number) => bd`
    e.id in (select u.id from ${hechos} h cross join lateral (
      select y.id, y.creado_en from envios y where y.telefono = h.clave and y.creado_en <= h.fecha and y.estado <> 'rechazado' order by y.creado_en desc limit 1) u
      where h.fecha < u.creado_en + ${dias(plazo)})`;
  const despues = (fecha: Fragment) => bd`${fecha} >= y.creado_en and ${fecha} < y.creado_en + ${dias(DIAS_RESPUESTA)}`;
  // Quien respondió lo recibió y lo leyó, aunque WhatsApp no lo haya avisado.
  const respondio = () => bd`e.id in (select y.id from mensajes x join envios y on y.telefono = x.telefono and y.numero_id = x.numero_id where x.entra and ${despues(bd`x.fecha`)})`;
  const entregado = () => bd`(coalesce(m.estado in ('entregado', 'leido'), false) or ${respondio()})`;
  return {
    mandado: () => bd`e.estado <> 'rechazado'`,
    entregado, respondio,
    leido: () => bd`(coalesce(m.estado = 'leido', false) or ${respondio()})`,
    fallo: () => bd`(e.estado = 'rechazado' or m.estado is not distinct from 'fallido')`,
    baja: () => bd`e.id in (select y.id from bloqueos x join envios y on y.telefono = x.telefono where x.activo and x.origen = 'respuesta' and ${despues(bd`x.cambiado_en`)})`,
    interesado: () => bd`e.id in (select y.id from calificaciones x join envios y on y.telefono = x.telefono and y.numero_id = x.numero_id where x.nivel = any(${INTERESADOS}) and ${despues(bd`x.hasta`)})`,
    // Si el mensaje no llegó, lo que haga después no es por él.
    cotizo: () => bd`(${entregado()} and ${alUltimo(cotizaciones(bd), DIAS_COTIZACION)})`,
    compro: () => bd`(${entregado()} and ${alUltimo(ventas(bd), DIAS_VENTA)})`,
    /** Cuándo escribió por primera vez (sin contar las bajas) y cuándo le contestó una persona, no un mensaje automático: «id», «escribio» y «contestaron». */
    atencion: () => bd`
      (select z.id, z.escribio, (
        select min(x.fecha) from mensajes x where x.numero_id = z.numero_id and x.telefono = z.telefono and not x.entra and not x.prueba and x.tipo <> 'template' and x.fecha >= z.escribio
          and not (x.autor is not null and x.autor = any(${SIN_PERSONA}))) as contestaron
      from (select y.id, y.numero_id, y.telefono, min(x.fecha) as escribio from mensajes x join envios y on y.telefono = x.telefono and y.numero_id = x.numero_id
        where x.entra and not x.baja and ${despues(bd`x.fecha`)} group by y.id) z)`,
  };
}

/** Si el teléfono «p» cotizó o compró dentro del plazo desde la primera vez que le tocó, con mensaje o en el grupo de comparación. */
export const cotizoDesde = (bd: Bd): Fragment => enPlazo(bd, cotizaciones(bd), DIAS_COTIZACION);
export const comproDesde = (bd: Bd): Fragment => enPlazo(bd, ventas(bd), DIAS_VENTA);
const enPlazo = (bd: Bd, hechos: Fragment, plazo: number) => bd`
  p.telefono in (select h.clave from ${hechos} h cross join lateral (
    select min(x.creado_en) as en from (select creado_en from envios where telefono = h.clave union all select creado_en from comparacion where telefono = h.clave) x) w
    where h.fecha >= w.en and h.fecha < w.en + ${plazo}::int * interval '1 day')`;
