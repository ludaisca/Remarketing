import type { Bd } from "./bd.js";
import type { Cifrado } from "./cifrado.js";
import { type ClienteColibly, ColiblyRechazo } from "./colibly/cliente.js";
import { abrirColibly } from "./colibly/cuenta.js";
import { type Archivo, mensajeDePlantilla } from "./meta/plantillas.js";
import { type ClienteMeta, explicar, leer, MetaNoDisponible, MetaRechazo } from "./meta/cliente.js";
import { abrirApp } from "./meta/numeros.js";

// Por dónde sale un mensaje. Un número conectado a Meta y uno de Colibly se
// usan igual: el que llama no tiene que saber cuál es.

export interface Conexiones { bd: Bd; cifrado: Cifrado; meta: ClienteMeta; colibly: ClienteColibly }
export type Via = "meta" | "colibly";

export type Plantilla =
  | { via: "meta"; nombre: string; persona: string; contenido: { cuerpo: string; botones: string[] }; medio: string | null }
  | { via: "colibly"; nombre: string; idioma: string; valores: Record<string, string> };

export interface Salida {
  via: Via;
  numero: string;
  /** Devuelven el identificador del mensaje aceptado. `unica` evita que un reintento lo mande dos veces. */
  texto(telefono: string, texto: string, unica: string): Promise<string>;
  plantilla(telefono: string, p: Plantilla, unica: string): Promise<string>;
  /** Sube un archivo para mandarlo. Colibly no lo permite. */
  subir(a: Archivo & { nombre: string }): Promise<string>;
  archivo(telefono: string, tipo: string, a: Record<string, unknown>): Promise<string>;
}

// Los de México se guardan con diez dígitos.
const conLada = (telefono: string) => (telefono.length === 10 ? `52${telefono}` : telefono);

/** null si el número no está conectado. */
export async function abrirSalida(o: Conexiones, numero: string): Promise<Salida | null> {
  const [n] = await o.bd<{ via: Via; app: number | null }[]>`select via, app from numeros where id = ${numero} and activo`;
  if (!n) return null;
  return n.via === "meta" ? porMeta(o, numero, n.app!) : porColibly(o, numero);
}

async function porMeta({ bd, cifrado, meta }: Conexiones, numero: string, app: number): Promise<Salida | null> {
  const a = await abrirApp(bd, cifrado, app);
  if (!a) return null;
  const mandar = async (telefono: string, contenido: Record<string, unknown>) => {
    const r = await meta.pedir("POST", `${numero}/messages`, { token: a.token, cuerpo: { messaging_product: "whatsapp", recipient_type: "individual", to: conLada(telefono), ...contenido } });
    const id = leer.texto(leer.objeto((Array.isArray(r.messages) ? r.messages : [])[0]).id);
    if (!id) throw new MetaNoDisponible("Meta aceptó el mensaje pero no dio su identificador.");
    return id;
  };
  return {
    via: "meta", numero,
    texto: (telefono, body) => mandar(telefono, { type: "text", text: { body, preview_url: false } }),
    plantilla: async (telefono, p) => {
      if (p.via !== "meta") throw new MetaRechazo("Esa plantilla es de Colibly y este número está conectado directo a Meta.", 0);
      return mandar(telefono, mensajeDePlantilla({ plantilla: p.nombre, persona: p.persona, contenido: p.contenido, medio: p.medio }));
    },
    subir: (x) => meta.subir(a.token, numero, x),
    archivo: (telefono, tipo, x) => mandar(telefono, { type: tipo, [tipo]: x }),
  };
}

const SIN_ARCHIVOS = "Por Colibly solo se puede mandar texto. Manda el archivo desde Colibly o desde el teléfono.";
async function porColibly({ bd, cifrado, colibly }: Conexiones, numero: string): Promise<Salida | null> {
  const c = await abrirColibly(bd, cifrado);
  if (!c) return null;
  const mandar = async (telefono: string, contenido: Record<string, unknown>, unica: string) => {
    const r = await colibly.pedir("POST", "messages", { llave: c.llave, unica, cuerpo: { channelId: numero, to: `+${conLada(telefono)}`, ...contenido } });
    // Según la ruta, el mensaje viene suelto o dentro de «message».
    const m = typeof r.id === "string" ? r : leer.objeto(r.message);
    const id = leer.texto(m.id);
    if (m.status === "failed") {
      const e = leer.objeto(m.error);
      const codigo = Number(e.code) || 0;
      throw new ColiblyRechazo(explicar(codigo, leer.texto(e.message) ?? "WhatsApp rechazó el mensaje."), codigo, "provider_error");
    }
    if (!id) throw new MetaNoDisponible("Colibly aceptó el mensaje pero no dio su identificador.");
    return id;
  };
  const sinArchivos = () => Promise.reject(new MetaRechazo(SIN_ARCHIVOS, 0));
  return {
    via: "colibly", numero,
    texto: (telefono, text, unica) => mandar(telefono, { text }, unica),
    plantilla: async (telefono, p, unica) => {
      if (p.via !== "colibly") throw new MetaRechazo("Esa plantilla es de Meta y este número está conectado por Colibly.", 0);
      return mandar(telefono, { template: { name: p.nombre, language: p.idioma, values: p.valores } }, unica);
    },
    subir: sinArchivos, archivo: sinArchivos,
  };
}
