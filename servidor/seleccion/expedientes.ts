import type postgres from "postgres";
import { culpaDe } from "../envios/codigos.js";
import { ZONA } from "../tiempo.js";
import type { Bloqueo, Contacto, Cotizacion, Expediente, Pedido, Seguimiento } from "./reglas.js";
import type { ProblemaTelefono } from "./telefono.js";

type Sql = postgres.ISql<{}>;
type De<T> = T & { clave: string };

/** Junta todo lo que se sabe de cada clave, de todas sus esferas y fases. */
export async function leerExpedientes(bd: Sql, claves: string[]): Promise<Map<string, Expediente & { alterno: boolean }>> {
  const dia = (columna: string) => bd`(${bd(columna)} at time zone ${ZONA}::text)::date::text`;
  const [contactos, cotizaciones, pedidos, seguimientos, bloqueos, campanas, envios, comparacion, chats] = await Promise.all([
    bd<De<Contacto & { problema: ProblemaTelefono | null; alterno: boolean }>[]>`
      select k.clave, k.problema, k.alterno, c.id, c.nombre, c.es_cliente, c.fase, c.categoria, c.perfil, ${dia("c.creado_en")} as dia, c.esfera, c.ejecutivo
      from claves k join contactos c on c.id = k.contacto_id where k.clave = any(${claves}::text[]) and not c.ausente`,
    bd<De<Cotizacion>[]>`
      select k.clave, q.id, q.contacto_id, q.folio, q.fase, q.categorias, q.cerrada, q.descartada, q.estado, ${dia("q.fecha")} as dia, q.esfera, q.ejecutivo
      from claves k join cotizaciones q on q.contacto_id = k.contacto_id where k.clave = any(${claves}::text[]) and not q.ausente`,
    bd<De<Pedido>[]>`
      select k.clave, p.id, p.contacto_id, p.folio, p.estatus, p.estatus_salida, p.es_demo, p.categorias, ${dia("p.creado_en")} as dia,
        ${dia("p.aprobado_en")} as dia_aprobado, p.esfera, p.ejecutivo
      from claves k join pedidos p on p.contacto_id = k.contacto_id where k.clave = any(${claves}::text[]) and not p.ausente`,
    bd<De<Seguimiento>[]>`
      select k.clave, ${dia("s.fecha")} as dia, s.canal, s.motivo, s.observaciones
      from claves k join seguimientos s on s.contacto_id = k.contacto_id where k.clave = any(${claves}::text[]) and not s.ausente
      order by s.fecha desc nulls last, s.id`,
    bd<De<Bloqueo>[]>`
      select telefono as clave, activo, detalle, nota, ${dia("cambiado_en")} as dia from bloqueos where telefono = any(${claves}::text[])`,
    bd<{ clave: string; dia: string }[]>`select telefono as clave, dia::text from envios_previos where telefono = any(${claves}::text[])`,
    // Lo que salió de aquí: el último que se entregó, o pudo entregarse, y el último que no.
    bd<{ clave: string; llego: string | null; fallo: string | null; codigo: number | null }[]>`
      select clave, max(dia) filter (where not fallido)::text as llego, max(dia) filter (where fallido)::text as fallo, (array_agg(codigo order by dia desc) filter (where fallido))[1] as codigo
      from (
        select e.telefono as clave, e.dia, e.estado = 'rechazado' or m.estado is not distinct from 'fallido' as fallido, coalesce(m.codigo, e.codigo) as codigo
        from envios e left join mensajes m on m.id = e.mensaje where e.telefono = any(${claves}::text[])
      ) x group by clave`,
    bd<{ clave: string; dia: string }[]>`select telefono as clave, max(dia)::text as dia from comparacion where telefono = any(${claves}::text[]) group by telefono`,
    bd<{ clave: string; dia: string; entra: boolean }[]>`
      select distinct on (telefono) telefono as clave, ${dia("fecha")} as dia, entra from mensajes
      where telefono = any(${claves}::text[]) and (entra or (tipo <> 'template' and not prueba)) order by telefono, fecha desc`,
  ]);
  const todos = new Map<string, Expediente & { alterno: boolean }>();
  for (const { clave, problema, alterno, ...c } of contactos) {
    let x = todos.get(clave);
    if (!x) todos.set(clave, (x = { problema, alterno, bloqueo: null, campana: null, contactos: [], cotizaciones: [], pedidos: [], seguimientos: [] }));
    x.contactos.push(c);
    if (!alterno) x.alterno = false;
  }
  for (const { clave, ...q } of cotizaciones) todos.get(clave)?.cotizaciones.push(q);
  for (const { clave, ...p } of pedidos) todos.get(clave)?.pedidos.push(p);
  for (const { clave, ...s } of seguimientos) todos.get(clave)?.seguimientos.push(s);
  for (const { clave, ...b } of bloqueos) {
    const x = todos.get(clave);
    if (x) x.bloqueo = b;
  }
  for (const { clave, dia: d } of campanas) {
    const x = todos.get(clave);
    if (x) x.campana = d;
  }
  for (const e of envios) {
    const x = todos.get(e.clave);
    if (!x) continue;
    if (e.llego && (!x.campana || e.llego > x.campana)) x.campana = e.llego;
    // Si falló por el número o la plantilla y no por la persona, puede volver a intentarse.
    if (e.fallo && (!e.llego || e.fallo > e.llego) && (e.codigo === null || culpaDe(e.codigo) === "persona")) x.fallo = { dia: e.fallo, codigo: e.codigo };
  }
  for (const { clave, dia: d } of comparacion) {
    const x = todos.get(clave);
    if (x) x.comparacion = d;
  }
  for (const { clave, ...c } of chats) {
    const x = todos.get(clave);
    if (x) x.chat = c;
  }
  return todos;
}
