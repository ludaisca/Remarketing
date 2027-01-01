import type { Segmento } from "../copys/revisar.js";
import { simplificar } from "../seleccion/notas.js";
import type { Registro, Tipo } from "../seleccion/reglas.js";

// Quién le escribe a quién y con qué mensaje. Funciones puras: lo que decide el
// cartero al enviar es lo mismo que la pantalla enseña antes de encender.

export interface Persona { telefono: string; nombre: string | null; contacto_id: string; tipo: Tipo; registro: Registro }
export interface Numero {
  id: string;
  /** Vacío: nadie ha dicho a quién le escribe, así que no manda nada. */
  segmentos: Tipo[];
  /** Vacío: a las esferas que no tengan un número propio. */
  esferas: string[];
}
export interface Mensaje {
  clave: string;
  /** Los números que lo pueden mandar. */
  numeros: string[];
  segmentos: Segmento[];
  /** null: sirve para cualquier equipo. */
  familia: string | null;
  /** Cuántas veces salió hoy: se alternan. */
  usos: number;
}

export function segmentoDe(p: Pick<Persona, "tipo" | "registro">): Segmento {
  if (p.tipo !== "oportunidad") return p.tipo;
  return ["negociacion", "decision en proceso"].includes(simplificar(p.registro.fase)) ? "negociacion" : "cotizado";
}

const llano = (t: string) => simplificar(t);

/** Los números que le pueden escribir. Si su esfera tiene uno propio, solo ese. */
export function numerosPara(p: Persona, numeros: Numero[]): Numero[] {
  const suyos = numeros.filter((n) => n.segmentos.includes(p.tipo));
  const esfera = p.registro.esfera && llano(p.registro.esfera);
  const propios = esfera ? suyos.filter((n) => n.esferas.some((e) => llano(e) === esfera)) : [];
  return propios.length ? propios : suyos.filter((n) => !n.esferas.length);
}

/** El mensaje que le toca desde ese número, o null si no hay uno para su caso. */
export function mensajePara(p: Persona, numero: string, mensajes: Mensaje[]): Mensaje | null {
  const sirven = mensajes.filter((m) => m.numeros.includes(numero) && (m.familia === null || m.familia === p.registro.familia));
  const segmento = segmentoDe(p);
  // Quien ya negocia también es alguien que cotizó; al revés no.
  for (const s of segmento === "negociacion" ? (["negociacion", "cotizado"] as const) : [segmento]) {
    const suyos = sirven.filter((m) => m.segmentos.includes(s));
    // Primero los que hablan de su equipo.
    const mejores = suyos.some((m) => m.familia !== null) ? suyos.filter((m) => m.familia !== null) : suyos;
    if (mejores.length) return mejores.reduce((a, b) => (b.usos < a.usos || (b.usos === a.usos && b.clave < a.clave) ? b : a));
  }
  return null;
}

export type Falta = "sin_numero" | "sin_mensaje" | "sin_cupo";
export interface Asignacion {
  persona: Persona; numero: string; mensaje: string;
  /** Su lugar en la lista. */
  lugar: number;
}

/**
 * Cómo quedaría la lista completa con el cupo que le queda a cada número. A quien
 * le salió el grupo de comparación le tocaba mensaje, pero no gasta cupo ni se le manda.
 */
export function repartir(
  lista: Persona[], numeros: Numero[], mensajes: Mensaje[], cupos: Map<string, number>, maximo = Infinity, sinMensaje: (telefono: string) => boolean = () => false,
): { asignados: Asignacion[]; comparacion: Asignacion[]; faltas: { persona: Persona; falta: Falta }[] } {
  const quedan = new Map(cupos);
  const usos = mensajes.map((m) => ({ ...m }));
  const asignados: Asignacion[] = [];
  const comparacion: Asignacion[] = [];
  const faltas: { persona: Persona; falta: Falta }[] = [];
  for (const [lugar, persona] of lista.entries()) {
    const suyos = numerosPara(persona, numeros);
    const conMensaje = suyos.flatMap((n) => {
      const m = mensajePara(persona, n.id, usos);
      return m ? [{ n, m }] : [];
    });
    const libres = asignados.length < maximo ? conMensaje.filter((x) => (quedan.get(x.n.id) ?? 0) > 0) : [];
    if (!libres.length) {
      faltas.push({ persona, falta: !suyos.length ? "sin_numero" : !conMensaje.length ? "sin_mensaje" : "sin_cupo" });
      continue;
    }
    const { n, m } = libres.reduce((a, b) => (quedan.get(b.n.id)! > quedan.get(a.n.id)! ? b : a));
    if (sinMensaje(persona.telefono)) {
      comparacion.push({ persona, numero: n.id, mensaje: m.clave, lugar });
      continue;
    }
    quedan.set(n.id, quedan.get(n.id)! - 1);
    m.usos++;
    asignados.push({ persona, numero: n.id, mensaje: m.clave, lugar });
  }
  return { asignados, comparacion, faltas };
}

/** "TIER_2K" → 2000. Infinito si no hay límite; null si Meta no lo ha dicho. */
export function limiteDeMeta(t: string | null): number | null {
  if (!t) return null;
  if (/UNLIMITED/.test(t)) return Infinity;
  const [, n, mil] = /^TIER_(\d+)(K?)$/.exec(t) ?? [];
  return n ? Number(n) * (mil ? 1000 : 1) : null;
}

/** Cuántos mensajes puede mandar hoy: lo que se eligió, sin pasar del límite de Meta, y la mitad si bajó su calidad. */
export function topeDe(n: { por_dia: number; limite: string | null; calidad: string | null }): number {
  if (n.calidad === "RED") return 0;
  const tope = Math.min(n.por_dia, limiteDeMeta(n.limite) ?? Infinity);
  return n.calidad === "YELLOW" ? Math.floor(tope / 2) : tope;
}
