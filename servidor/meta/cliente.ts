// Habla con la API de Graph. Nunca pone un token en la dirección: las
// direcciones acaban en registros y mensajes de error.

/** Meta contestó que no. */
export class MetaRechazo extends Error {
  readonly codigo: number;
  readonly subcodigo: number;
  constructor(mensaje: string, codigo: number, subcodigo = 0) {
    super(mensaje);
    this.codigo = codigo;
    this.subcodigo = subcodigo;
  }
  /** El token ya no sirve: repetir no lo arregla. */
  get tokenMalo(): boolean {
    return this.codigo === 190;
  }
}
/** No hubo una respuesta útil: conviene intentar más tarde. */
export class MetaNoDisponible extends Error {}

const EXPLICACIONES: Record<number, string> = {
  10: "El token no tiene permiso para eso. Revisa los permisos y los activos asignados al usuario del sistema.",
  190: "Meta rechazó el token: venció, fue revocado o está incompleto.",
  200: "El token no tiene permiso para eso. Revisa los permisos y los activos asignados al usuario del sistema.",
  4: "Meta pide esperar: se hicieron demasiadas consultas seguidas.",
  80007: "Meta pide esperar: se hicieron demasiadas consultas seguidas.",
  80008: "Meta pide esperar: se crearon demasiadas plantillas en la última hora.",
  130429: "Meta pide esperar: el número está enviando demasiado rápido.",
  131026: "El mensaje no se pudo entregar: ese teléfono no tiene WhatsApp o no puede recibirlo.",
  131031: "La cuenta de WhatsApp está bloqueada o restringida por Meta.",
  131037: "Meta todavía no aprueba el nombre que muestra este número.",
  131042: "Hay un problema con el método de pago de la cuenta de WhatsApp.",
  131047: "Pasaron más de 24 horas desde el último mensaje de esa persona: solo se le puede mandar una plantilla.",
  131049: "Meta no lo entregó para cuidar la experiencia de la persona. Hay que esperar al menos 24 horas.",
  131050: "La persona pidió en WhatsApp no recibir mensajes de publicidad.",
  132001: "La plantilla no existe en ese número o todavía no está aprobada.",
  132015: "Meta puso en pausa la plantilla por su calidad.",
  133005: "El PIN no coincide con el que ya tiene el número.",
  133010: "El número todavía no está activado en la API de WhatsApp.",
  133016: "Se intentó activar demasiadas veces. Meta pide esperar 72 horas.",
};
export const explicar = (codigo: number, mensaje: string): string => EXPLICACIONES[codigo] ?? mensaje;

type Json = Record<string, unknown>;
export interface Pedido {
  token: string;
  consulta?: Record<string, string>;
  cuerpo?: Json | FormData | Uint8Array<ArrayBuffer>;
  cabeceras?: Record<string, string>;
}

const objeto = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const texto = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export class ClienteMeta {
  readonly #url: string;
  readonly #espera: number;

  constructor(o: { url: string; espera?: number }) {
    this.#url = o.url;
    this.#espera = o.espera ?? 2000;
  }

  /** Las lecturas se repiten si Meta falla; lo que cambia algo se manda una sola vez. */
  async pedir(metodo: "GET" | "POST" | "DELETE", ruta: string, p: Pedido): Promise<Json> {
    const url = new URL(`${this.#url}/${ruta}`);
    for (const [k, v] of Object.entries(p.consulta ?? {})) url.searchParams.set(k, v);
    const intentos = metodo === "GET" ? 3 : 1;
    for (let intento = 1; ; intento++) {
      try {
        return await this.#mandar(metodo, url, p);
      } catch (error) {
        if (!(error instanceof MetaNoDisponible) || intento >= intentos) throw error;
        await new Promise((r) => setTimeout(r, this.#espera * intento));
      }
    }
  }

  async #mandar(metodo: string, url: URL, p: Pedido): Promise<Json> {
    const suelto = p.cuerpo instanceof FormData || p.cuerpo instanceof Uint8Array;
    let r: Response;
    let leido: unknown;
    try {
      r = await fetch(url, {
        method: metodo, redirect: "error", signal: AbortSignal.timeout(suelto ? 90_000 : 30_000),
        headers: { Authorization: `Bearer ${p.token}`, ...(p.cuerpo && !suelto ? { "Content-Type": "application/json" } : {}), ...p.cabeceras },
        ...(p.cuerpo ? { body: suelto ? (p.cuerpo as FormData | Uint8Array<ArrayBuffer>) : JSON.stringify(p.cuerpo) } : {}),
      });
      leido = await r.json().catch(() => null);
    } catch (error) {
      throw new MetaNoDisponible(error instanceof Error && error.name === "TimeoutError" ? "Meta tardó demasiado en responder." : "No se pudo conectar con Meta.");
    }
    const datos = objeto(leido);
    if (r.ok && leido !== null) return datos;
    const e = objeto(datos.error);
    const codigo = typeof e.code === "number" ? e.code : 0;
    if (!codigo || r.status >= 500) throw new MetaNoDisponible(`Meta respondió ${r.status}. Inténtalo en unos minutos.`);
    const detalle = texto(e.error_user_msg) ?? texto(objeto(e.error_data).details) ?? texto(e.message) ?? `Meta respondió ${r.status}.`;
    throw new MetaRechazo(explicar(codigo, detalle).slice(0, 500), codigo, typeof e.error_subcode === "number" ? e.error_subcode : 0);
  }

  /** Recorre todas las páginas de una lista. */
  async lista(ruta: string, p: Pedido): Promise<Json[]> {
    const filas: Json[] = [];
    let despues: string | null = null;
    for (let pagina = 0; pagina < 50; pagina++) {
      const r = await this.pedir("GET", ruta, { ...p, consulta: { limit: "100", ...p.consulta, ...(despues ? { after: despues } : {}) } });
      if (Array.isArray(r.data)) filas.push(...r.data.map(objeto));
      const paginas = objeto(r.paging);
      despues = paginas.next ? texto(objeto(paginas.cursors).after) : null;
      if (!despues) break;
    }
    return filas;
  }
}

export const leer = { objeto, texto };
