import type { Bd } from "../bd.js";
import { conHallazgos, leerCopys } from "../copys/leer.js";
import { type Hallazgo, type Segmento, VARIABLE } from "../copys/revisar.js";
import type { Plantilla, Via } from "../salida.js";
import { equipoEnFrase } from "./nombre.js";
import type { Mensaje, Persona } from "./reparto.js";

export interface Campo { key: string; label: string; tipo: string; ejemplo: string | null }
export interface Valor { de: "nombre" | "equipo" | "texto"; texto?: string | undefined }

/** Una plantilla aprobada, de Meta o de Colibly, con lo que hace falta para mandarla. */
export interface Disponible extends Mensaje {
  via: Via;
  id: string;
  plantilla: string;
  /** Alguien la eligió para los envíos. */
  usar: boolean;
  /** Por qué no puede salir, aunque esté elegida. */
  estorba: string | null;
  cuerpo: string;
  botones: string[];
  imagen: string | null;
  categoria: string | null;
  calidad: string | null;
  copy: number | null;
  equipo: string | null;
  hallazgos: Hallazgo[];
  campos: Campo[];
  valores: Record<string, Valor>;
  idioma: string;
}

/** Todas las plantillas aprobadas que podría mandar algún número conectado. */
export async function leerMensajes(bd: Bd, hoy: string): Promise<Disponible[]> {
  const [numeros, usos, copys, deColibly] = await Promise.all([
    bd<{ id: string; via: Via; waba_id: string | null }[]>`select id, via, waba_id from numeros where activo`,
    bd<{ clave: string; n: number }[]>`select coalesce('m' || plantilla, 'c' || plantilla_colibly) as clave, count(*)::int as n from envios where dia = ${hoy} group by 1`,
    leerCopys(bd, bd`exists (select 1 from plantillas p where p.copy = c.id and p.estado in ('APPROVED', 'PAUSED') and (not c.archivado or p.usar_desde is not null))`),
    bd<{ id: string; nombre: string; idioma: string; categoria: string | null; cuerpo: string; campos: Campo[]; canales: string[]; enviable: boolean; usar: boolean; segmentos: Segmento[]; familia: string | null; valores: Record<string, Valor> }[]>`
      select id, nombre, idioma, categoria, cuerpo, campos, canales, enviable, usar_desde is not null as usar, segmentos, familia, valores from plantillas_colibly where vigente order by nombre, idioma`,
  ]);
  const cuantos = new Map(usos.map((u) => [u.clave, u.n]));
  const mensajes: Disponible[] = [];
  for (const f of copys) {
    const c = conHallazgos(f, hoy);
    for (const p of f.plantillas) {
      const suyos = numeros.filter((n) => n.via === "meta" && n.waba_id === p.waba_id).map((n) => n.id);
      if (!["APPROVED", "PAUSED"].includes(p.estado) || !suyos.length) continue;
      const grave = c.hallazgos.find((h) => h.grave);
      const estorba = p.estado === "PAUSED" ? "Meta la puso en pausa por su calidad." : p.calidad === "RED" ? "Meta calificó mal esta plantilla: la gente la bloquea o la reporta." 
        : c.archivado ? "El copy está archivado." : !f.datos.familia ? "A su equipo le falta la categoría del plan: elígela en Equipos." : (grave?.texto ?? null);
      mensajes.push({
        clave: `m${p.id}`, via: "meta", id: String(p.id), plantilla: p.nombre, usar: p.usar, estorba, numeros: suyos, segmentos: [c.segmento], familia: f.datos.familia ?? "", usos: cuantos.get(`m${p.id}`) ?? 0,
        cuerpo: c.cuerpo, botones: c.botones, imagen: c.imagen, categoria: p.categoria, calidad: p.calidad, copy: c.id, equipo: c.equipo_nombre, hallazgos: c.hallazgos, campos: [], valores: {}, idioma: "es_MX",
      });
    }
  }
  const canales = new Set(numeros.filter((n) => n.via === "colibly").map((n) => n.id));
  for (const t of deColibly) {
    const suyos = t.canales.filter((x) => canales.has(x));
    if (!suyos.length) continue;
    mensajes.push({
      clave: `c${t.id}`, via: "colibly", id: t.id, plantilla: t.nombre, usar: t.usar, estorba: !t.enviable ? "Lleva imagen o tarjetas, y la API de Colibly no las manda." : faltaLlenar(t.campos, t.valores), numeros: suyos,
      segmentos: t.segmentos, familia: t.familia, usos: cuantos.get(`c${t.id}`) ?? 0, cuerpo: t.cuerpo, botones: [], imagen: null, categoria: t.categoria, calidad: null, copy: null, equipo: null, hallazgos: [],
      campos: t.campos, valores: t.valores, idioma: t.idioma,
    });
  }
  return mensajes;
}

export const faltaLlenar = (campos: Campo[], valores: Record<string, Valor>): string | null =>
  (campos.every((c) => valores[c.key] && (valores[c.key]!.de !== "texto" || valores[c.key]!.texto?.trim())) ? null : "Falta decir con qué se llena cada espacio.");

const valorDe = (v: Valor | undefined, saludo: string, familia: string | null) => (v?.de === "nombre" ? saludo : v?.de === "equipo" ? equipoEnFrase(familia) : (v?.texto ?? "").trim());

/** El mensaje para una persona: como se lee en el chat y como hay que mandarlo. */
export function armar(m: Disponible, p: Pick<Persona, "registro">, saludo: string, medio: string | null): { texto: string; plantilla: Plantilla } {
  if (m.via === "meta") {
    return { texto: m.cuerpo.replaceAll(VARIABLE, saludo), plantilla: { via: "meta", nombre: m.plantilla, persona: saludo, contenido: m, medio } };
  }
  const valores = Object.fromEntries(m.campos.map((c) => [c.key, valorDe(m.valores[c.key], saludo, p.registro.familia)]));
  const texto = m.campos.reduce((t, c) => (c.tipo === "body" ? t.replaceAll(c.label, valores[c.key]!) : t), m.cuerpo);
  return { texto, plantilla: { via: "colibly", nombre: m.plantilla, idioma: m.idioma, valores } };
}
