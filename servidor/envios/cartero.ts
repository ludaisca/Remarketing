import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { conCandado } from "../bd.js";
import { guardarSaliente } from "../chats/guardar.js";
import { ColiblyRechazo } from "../colibly/cliente.js";
import { leerImagen } from "../imagenes.js";
import { MetaNoDisponible, MetaRechazo } from "../meta/cliente.js";
import { anunciar } from "../novedades.js";
import { abrirSalida, type Conexiones, type Salida } from "../salida.js";
import { bloquear } from "../seleccion/bloqueos.js";
import { ahoraEnMexico } from "../tiempo.js";
import { type Culpa, culpaDe, NO_QUIERE_PUBLICIDAD } from "./codigos.js";
import { armar, type Disponible } from "./mensajes.js";
import { nombreCorto } from "./nombre.js";
import type { Asignacion } from "./reparto.js";
import { leerSituacion, type NumeroDeEnvios, sigueLibre, type Situacion } from "./situacion.js";

const CANDADO = 72_006;
const CADA_MS = 15_000;
/** Entre dos mensajes del mismo número pasa por lo menos esto, aunque quede poco día. */
const MINIMO_MS = 5_000;
const MINUTOS_SI_PIDEN_ESPERAR = 10;
// Con menos envíos que estos, un porcentaje de fallas todavía no dice nada.
const MUESTRA_MINIMA = 20;
const MUESTRA = 50;
// Meta guarda 30 días lo que se sube. La imagen se vuelve a subir mucho antes.
const HORAS_DE_MEDIO = 24;
export const AUTOR = "Campaña";

const minutos = (n: number) => n * 60_000;

/**
 * Manda la lista del día, un mensaje a la vez y repartido en el horario. Nace
 * apagado: sin que un administrador lo encienda no manda nada. Antes de cada
 * mensaje vuelve a mirar todo: si alguien pausó, pidió la baja o escribió, cuenta
 * desde ese momento.
 */
export class Cartero {
  readonly #o: Conexiones & { bdUrl: string; ahora?: () => Date; cadaMs?: number; minimoMs?: number };
  readonly #medios = new Map<string, { id: string; hasta: number }>();
  #reloj: NodeJS.Timeout | undefined;
  #trabajo: Promise<void> | undefined;
  #despierta: (() => void) | undefined;
  #parando = false;

  constructor(opciones: Conexiones & { bdUrl: string; ahora?: () => Date; cadaMs?: number; minimoMs?: number }) {
    this.#o = opciones;
  }

  iniciar(): void {
    this.#reloj = setInterval(() => this.despertar(), this.#o.cadaMs ?? CADA_MS);
    this.despertar();
  }

  /** Algo cambió en los ajustes: se vuelve a mirar sin esperar. Sin iniciarlo no hace nada. */
  despertar(): void {
    this.#despierta?.();
    if (!this.#reloj || this.#parando || this.#trabajo) return;
    this.#trabajo = this.#turno().catch((error) => console.error("[envios]", error)).finally(() => {
      this.#trabajo = undefined;
    });
  }

  async detener(): Promise<void> {
    this.#parando = true;
    clearInterval(this.#reloj);
    this.#despierta?.();
    await this.#trabajo;
  }

  #ahora(): Date {
    return this.#o.ahora?.() ?? new Date();
  }

  async #turno(): Promise<void> {
    const { bd } = this.#o;
    const [a] = await bd<{ encendido: boolean }[]>`select encendido from ajustes_envios`;
    if (!a?.encendido || (await leerSituacion(bd, this.#ahora())).clave !== "enviando") return;
    // Durante un despliegue conviven dos contenedores: solo uno manda.
    await conCandado(this.#o.bdUrl, CANDADO, async () => {
      // Con el candado en mano, uno apartado es de un proceso que murió. Pudo haber salido: no se repite.
      await bd`update envios set estado = 'incierto', error = 'La app se reinició mientras lo mandaba.' where estado = 'apartado'`;
      while (!this.#parando) {
        const espera = await this.paso();
        if (espera === null) return;
        await this.#dormir(Math.min(espera, this.#o.cadaMs ?? CADA_MS));
      }
    });
  }

  #dormir(ms: number): Promise<void> {
    return new Promise((listo) => {
      const reloj = setTimeout(listo, ms);
      this.#despierta = () => {
        clearTimeout(reloj);
        listo();
      };
    });
  }

  /** Manda a lo más un mensaje. Devuelve cuánto falta para el siguiente, o null si ya no hay nada que hacer. */
  async paso(): Promise<number | null> {
    const ahora = this.#ahora();
    if (await this.#frenar(ahora)) return 0;
    const s = await leerSituacion(this.#o.bd, ahora);
    if (s.clave !== "enviando") return null;
    let pronto = Infinity;
    for (const n of s.numeros) {
      const suyos = s.asignados.filter((a) => a.numero === n.id);
      if (!suyos.length) continue;
      const falta = this.#cuandoToca(n, suyos.length, s, ahora) - ahora.getTime();
      if (falta <= 0) {
        await this.#dejarSinMensaje(s.comparacion.filter((c) => c.lugar < suyos[0]!.lugar), s.hoy, ahora);
        return this.#mandar(suyos[0]!, n, s, ahora);
      }
      pronto = Math.min(pronto, falta);
    }
    return pronto === Infinity ? null : Math.ceil(pronto);
  }

  /** Reparte lo que falta en lo que queda del horario, sin un ritmo de reloj. */
  #cuandoToca(n: NumeroDeEnvios, pendientes: number, s: Situacion, ahora: Date): number {
    const espera = n.espera_hasta?.getTime() ?? 0;
    if (!n.ultimo) return espera;
    const ultimo = n.ultimo.getTime();
    // México no cambia de horario: una hora del día siempre dura lo mismo.
    const fin = ahora.getTime() + minutos(60 * (s.ajustes.hora_hasta - s.hora)) - (ahora.getTime() % minutos(60));
    const parejo = (fin - ultimo) / (pendientes + 1);
    const variado = 0.75 + (Math.floor(ultimo / 1000) % 51) / 100;
    return Math.max(espera, ultimo + Math.max(this.#o.minimoMs ?? MINIMO_MS, parejo * variado));
  }

  /** Devuelve cuánto esperar antes de volver a mirar. */
  async #mandar(a: Asignacion, n: NumeroDeEnvios, s: Situacion, ahora: Date): Promise<number> {
    const { bd } = this.#o;
    const m = s.mensajes.find((x) => x.clave === a.mensaje)!;
    const saludo = nombreCorto(a.persona.nombre) ?? s.ajustes.sin_nombre;
    let id: string | null = null;
    try {
      const salida = await abrirSalida(this.#o, n.id);
      if (!salida) throw new MetaRechazo("El número no está conectado.", 0);
      const medio = m.imagen ? await this.#medio(salida, m.imagen, ahora) : null;
      const { texto, plantilla } = armar(m, a.persona, saludo, medio);
      id = await this.#apartar(a, m, s.hoy, ahora);
      // Algo cambió en este instante: pausaron, pidió la baja… La siguiente vuelta ya lo ve.
      if (!id) return 1000;
      const mensaje = await salida.plantilla(a.persona.telefono, plantilla, randomUUID());
      // Para que la imagen se vea en el chat.
      if (m.imagen) await bd`insert into adjuntos (id, mime, bytes) select id, mime, bytes from imagenes where id = ${m.imagen} on conflict do nothing`;
      await bd`update envios set estado = 'enviado', mensaje = ${mensaje} where id = ${id}`;
      await guardarSaliente(bd, { id: mensaje, numero: n.id, telefono: a.persona.telefono, tipo: "template", texto, autor: AUTOR, fecha: ahora, adjunto: m.imagen });
    } catch (error) {
      if (!(error instanceof MetaRechazo) && !(error instanceof MetaNoDisponible)) throw error;
      await this.#noSalio(error, id, a, n, m, s, ahora);
    }
    return 0;
  }

  /** Lo anota antes de mandarlo, si todavía se puede. Una sola instrucción: dos procesos no apartan a la misma persona. */
  async #apartar(a: Asignacion, m: Disponible, hoy: string, ahora: Date): Promise<string | null> {
    const { bd } = this.#o;
    const p = a.persona;
    const [f] = await bd<{ id: string }[]>`
      insert into envios (dia, telefono, numero_id, plantilla, plantilla_colibly, contacto_id, nombre, tipo, registro, creado_en)
      select ${hoy}::date, ${p.telefono}::text, ${a.numero}::text, ${m.via === "meta" ? Number(m.id) : null}::int, ${m.via === "colibly" ? m.id : null}::text, ${p.contacto_id}::text, ${p.nombre}::text, ${p.tipo}::text,
        ${bd.json(p.registro as unknown as postgres.JSONValue)}::jsonb, ${ahora}::timestamptz
      where (select encendido from ajustes_envios) and exists (select 1 from numeros where id = ${a.numero} and activo and detenido is null) and ${sigueLibre(bd, bd`${p.telefono}::text`, hoy)}
      on conflict do nothing returning id`;
    return f?.id ?? null;
  }

  /** Los del grupo de comparación entran cuando les habría tocado: su plazo corre igual que el de quien sí lo recibe. */
  async #dejarSinMensaje(grupo: Asignacion[], hoy: string, ahora: Date): Promise<void> {
    if (!grupo.length) return;
    const { bd } = this.#o;
    const filas = grupo.map(({ persona: p, numero }) => ({ telefono: p.telefono, numero, contacto_id: p.contacto_id, nombre: p.nombre, tipo: p.tipo, registro: p.registro }));
    await bd`
      insert into comparacion (dia, telefono, numero_id, contacto_id, nombre, tipo, registro, creado_en)
      select ${hoy}::date, x.telefono, x.numero, x.contacto_id, x.nombre, x.tipo, x.registro, ${ahora}::timestamptz
      from jsonb_to_recordset(${bd.json(filas as unknown as postgres.JSONValue)}::jsonb) as x(telefono text, numero text, contacto_id text, nombre text, tipo text, registro jsonb)
      where (select encendido from ajustes_envios) and ${sigueLibre(bd, bd`x.telefono`, hoy)} on conflict do nothing`;
  }

  /** La imagen se sube una vez por número y se usa para todos. */
  async #medio(salida: Salida, imagen: string, ahora: Date): Promise<string> {
    const clave = `${salida.numero}:${imagen}`;
    const ya = this.#medios.get(clave);
    if (ya && ya.hasta > ahora.getTime()) return ya.id;
    const i = (await leerImagen(this.#o.bd, imagen))!;
    const id = await salida.subir({ ...i, nombre: i.mime === "image/png" ? "arte.png" : "arte.jpg" });
    this.#medios.set(clave, { id, hasta: ahora.getTime() + minutos(60 * HORAS_DE_MEDIO) });
    return id;
  }

  async #noSalio(error: MetaRechazo | MetaNoDisponible, id: string | null, a: Asignacion, n: NumeroDeEnvios, m: Disponible, s: Situacion, ahora: Date): Promise<void> {
    const { bd } = this.#o;
    const esperar = (min: number) => bd`update numeros set espera_hasta = ${new Date(ahora.getTime() + minutos(min))} where id = ${n.id}`;
    if (error instanceof MetaNoDisponible) {
      // No se sabe si salió: no se le vuelve a mandar, y el número descansa cada vez más.
      if (id) await bd`update envios set estado = 'incierto', error = ${error.message} where id = ${id}`;
      const [x] = await bd<{ seguidos: number }[]>`
        select count(*)::int as seguidos from envios where numero_id = ${n.id} and estado = 'incierto'
          and id > coalesce((select max(id) from envios where numero_id = ${n.id} and estado in ('enviado', 'rechazado')), 0)`;
      await esperar(Math.min(60, 5 * Math.max(1, x!.seguidos)));
      return;
    }
    const culpa: Culpa = error.tokenMalo ? "numero" : error instanceof ColiblyRechazo && !error.codigo ? (["not_found", "invalid_request"].includes(error.clave) ? "plantilla" : "numero") : culpaDe(error.codigo);
    if (culpa === "persona") {
      await bd`update envios set estado = 'rechazado', codigo = ${error.codigo}, error = ${error.message} where id = ${id}`;
      if (error.codigo === NO_QUIERE_PUBLICIDAD) await bloquear(bd, s.hoy, [{ telefono: a.persona.telefono, origen: "respuesta", detalle: "Pidió en WhatsApp no recibir publicidad", nota: null }]);
      return;
    }
    // No salió, y no fue por la persona: conserva su lugar en la lista.
    if (id) await bd`delete from envios where id = ${id}`;
    if (culpa === "espera") await esperar(MINUTOS_SI_PIDEN_ESPERAR);
    else if (culpa === "plantilla") await this.#dejarDeUsar(m, error.message, s.hoy);
    else await this.#detenerNumero(n.id, n.nombre, error.message, ahora);
  }

  async #dejarDeUsar(m: Pick<Disponible, "via" | "id" | "plantilla">, porque: string, hoy: string): Promise<void> {
    const { bd } = this.#o;
    await (m.via === "meta" ? bd`update plantillas set usar_desde = null where id = ${m.id}` : bd`update plantillas_colibly set usar_desde = null where id = ${m.id}`);
    await anunciar(bd, { clave: `envios:mensaje:${m.via}:${m.id}:${hoy}`, tono: "mal", titulo: "Un mensaje salió de los envíos", texto: `${m.plantilla}: ${porque}`, ruta: "/envios/mensajes" });
  }

  async #detenerNumero(numero: string, nombre: string, porque: string, ahora: Date): Promise<void> {
    const { bd } = this.#o;
    const r = await bd`update numeros set detenido = ${porque}, detenido_en = ${ahora} where id = ${numero} and detenido is null`;
    if (r.count) await anunciar(bd, { clave: `envios:numero:${numero}:${ahora.toISOString()}`, tono: "mal", titulo: `${nombre} dejó de enviar`, texto: `${porque} Revísalo y reanúdalo en Envíos.`, ruta: "/envios/hoy" });
  }

  /** Detiene al número que va mal. Casi todas las fallas llegan después, en los avisos de Meta. */
  async #frenar(ahora: Date): Promise<boolean> {
    const { bd } = this.#o;
    const filas = await bd<{ id: string; nombre: string; calidad: string | null; maximo: number; total: number; fallas: number; codigos: number[] | null }[]>`
      select n.id, coalesce(n.alias, n.nombre, n.telefono) as nombre, n.calidad, a.max_fallas as maximo, x.total, x.fallas, x.codigos
      from numeros n cross join ajustes_envios a cross join lateral (
        select count(*)::int as total, count(*) filter (where y.fallo)::int as fallas, array_agg(y.codigo) filter (where y.fallo and y.codigo is not null) as codigos from (
          select e.estado = 'rechazado' or m.estado is not distinct from 'fallido' as fallo, coalesce(m.codigo, e.codigo) as codigo
          from envios e left join mensajes m on m.id = e.mensaje where e.numero_id = n.id and e.estado in ('enviado', 'rechazado') and e.creado_en >= n.reanudado_en order by e.creado_en desc limit ${MUESTRA}
        ) y
      ) x
      where n.activo and n.detenido is null and cardinality(n.segmentos) > 0`;
    let freno = false;
    for (const n of filas) {
      const grave = n.codigos?.find((c) => culpaDe(c) === "numero");
      const porque = n.calidad === "RED" ? "Meta bajó su calidad a roja: la gente está bloqueando o reportando sus mensajes."
        : grave !== undefined ? ((await bd<{ error: string | null }[]>`select error from mensajes where numero_id = ${n.id} and codigo = ${grave} order by fecha desc limit 1`)[0]?.error ?? `WhatsApp respondió con el error ${grave}.`)
          : n.total >= MUESTRA_MINIMA && n.fallas * 100 >= n.maximo * n.total ? `No se entregaron ${n.fallas} de sus últimos ${n.total} mensajes.` : null;
      if (!porque) continue;
      await this.#detenerNumero(n.id, n.nombre, porque, ahora);
      freno = true;
    }
    // Una plantilla que Meta rechaza después de aceptarla también sale.
    const malas = await bd<{ id: string; via: "meta" | "colibly"; plantilla: string; error: string | null }[]>`
      select distinct on (1, 2) coalesce(e.plantilla::text, e.plantilla_colibly) as id, case when e.plantilla is null then 'colibly' else 'meta' end as via, coalesce(p.nombre, c.nombre) as plantilla, m.error
      from envios e join mensajes m on m.id = e.mensaje left join plantillas p on p.id = e.plantilla left join plantillas_colibly c on c.id = e.plantilla_colibly
      where e.creado_en >= coalesce(p.usar_desde, c.usar_desde) and m.estado = 'fallido' and (m.codigo in (131052, 131053) or m.codigo between 132000 and 132999)`;
    for (const p of malas) await this.#dejarDeUsar(p, p.error ?? "Meta dejó de aceptarla.", ahoraEnMexico(ahora).dia);
    return freno || malas.length > 0;
  }
}
