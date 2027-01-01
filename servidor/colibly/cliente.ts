import { explicar, leer, MetaNoDisponible, MetaRechazo } from "../meta/cliente.js";

const { objeto, texto } = leer;
type Json = Record<string, unknown>;

/** Colibly contestó que no. Si el «no» fue de WhatsApp, `codigo` es el de Meta; si fue de Colibly, es 0. */
export class ColiblyRechazo extends MetaRechazo {
  /** Como lo llama Colibly: "invalid_api_key", "plan_limit"… */
  readonly clave: string;
  constructor(mensaje: string, codigo: number, clave: string) {
    super(mensaje, codigo);
    this.clave = clave;
  }
  override get tokenMalo(): boolean {
    return ["missing_api_key", "invalid_api_key", "insufficient_scope"].includes(this.clave);
  }
}

const EXPLICACIONES: Record<string, string> = {
  missing_api_key: "Colibly no reconoce la llave.",
  invalid_api_key: "Colibly rechazó la llave: se revocó, venció o está incompleta.",
  insufficient_scope: "A la llave de Colibly le falta un permiso.",
  forbidden: "Esa llave de Colibly solo alcanza algunos números. Crea una para todos los números.",
  read_only: "La cuenta de Colibly está en solo lectura: revisa su suscripción.",
  plan_required: "El plan de Colibly no incluye esa función.",
  plan_limit: "Se llegó al tope de contactos del plan de Colibly.",
  window_closed: "Pasaron más de 24 horas desde el último mensaje de esa persona: solo se le puede mandar una plantilla.",
};

export interface Pedido { llave: string; consulta?: Record<string, string>; cuerpo?: Json; /** Con ella, repetir la petición no manda dos veces. */ unica?: string }

// Colibly permite 120 peticiones por minuto con cada llave.
const PAUSA_MS = 550;
const INTENTOS = 3;
const ESPERA_MAXIMA_MS = 60_000;

/** Habla con la API de Colibly. Las peticiones salen de una en una y con pausa. */
export class ClienteColibly {
  readonly #url: string;
  readonly #espera: number;
  readonly #pausa: number;
  #turno: Promise<unknown> = Promise.resolve();

  constructor(o: { url: string; espera?: number; pausa?: number }) {
    this.#url = o.url;
    this.#espera = o.espera ?? 2000;
    this.#pausa = o.pausa ?? PAUSA_MS;
  }

  async pedir(metodo: "GET" | "POST" | "PATCH" | "DELETE", ruta: string, p: Pedido): Promise<Json> {
    const r = await this.#insistir(metodo, ruta, p, 30_000);
    return objeto(await r.json().catch(() => null));
  }

  /** Baja el archivo que mandó una persona. */
  async bajar(llave: string, mensaje: string, maximo: number): Promise<{ mime: string; bytes: Buffer }> {
    const r = await this.#insistir("GET", `messages/${encodeURIComponent(mensaje)}/media`, { llave }, 90_000);
    const partes: Uint8Array[] = [];
    let largo = 0;
    try {
      for await (const x of r.body ?? []) {
        largo += x.length;
        if (largo > maximo) throw new ColiblyRechazo("El archivo es demasiado grande para guardarlo.", 0, "too_large");
        partes.push(x);
      }
    } catch (error) {
      if (error instanceof ColiblyRechazo) throw error;
      throw new MetaNoDisponible("No se pudo bajar el archivo de Colibly.");
    }
    return { mime: r.headers.get("content-type") ?? "application/octet-stream", bytes: Buffer.concat(partes) };
  }

  async #insistir(metodo: string, ruta: string, p: Pedido, limite: number): Promise<Response> {
    const url = new URL(`${this.#url}/${ruta}`);
    for (const [k, v] of Object.entries(p.consulta ?? {})) url.searchParams.set(k, v);
    const seRepite = metodo === "GET" || p.unica !== undefined;
    for (let intento = 1; ; intento++) {
      let pausa = this.#espera * intento;
      try {
        await this.#formarse();
        const r = await this.#mandar(metodo, url, p, limite);
        if (r.status !== 429) return r;
        // Con 429 no se hizo nada: siempre se puede repetir.
        if (intento >= INTENTOS) throw new ColiblyRechazo(explicar(4, "").replace("Meta", "Colibly"), 4, "rate_limited");
        const pedida = Number(r.headers.get("retry-after")) * 1000;
        if (pedida > 0) pausa = Math.min(ESPERA_MAXIMA_MS, pedida);
      } catch (error) {
        if (!(error instanceof MetaNoDisponible) || !seRepite || intento >= INTENTOS) throw error;
      }
      await new Promise((listo) => setTimeout(listo, pausa));
    }
  }

  #formarse(): Promise<unknown> {
    const mio = this.#turno;
    this.#turno = mio.then(() => new Promise((listo) => setTimeout(listo, this.#pausa)));
    return mio;
  }

  async #mandar(metodo: string, url: URL, p: Pedido, limite: number): Promise<Response> {
    let r: Response;
    try {
      r = await fetch(url, {
        method: metodo, signal: AbortSignal.timeout(limite),
        headers: { Authorization: `Bearer ${p.llave}`, ...(p.cuerpo ? { "Content-Type": "application/json" } : {}), ...(p.unica ? { "Idempotency-Key": p.unica } : {}) },
        ...(p.cuerpo ? { body: JSON.stringify(p.cuerpo) } : {}),
      });
    } catch (error) {
      throw new MetaNoDisponible(error instanceof Error && error.name === "TimeoutError" ? "Colibly tardó demasiado en responder." : "No se pudo conectar con Colibly.");
    }
    if (r.ok || r.status === 429) return r;
    const e = objeto(objeto(await r.json().catch(() => null)).error);
    const clave = texto(e.code) ?? "";
    const deMeta = Number(objeto(e.details).metaCode) || 0;
    const mensaje = texto(e.message) ?? `Colibly respondió ${r.status}.`;
    if (deMeta) throw new ColiblyRechazo(explicar(deMeta, mensaje).slice(0, 500), deMeta, clave);
    // Sin el código de Meta no se sabe si salió: con la misma llave única se puede repetir.
    if (r.status >= 500 || !clave || (r.status === 409 && p.unica)) throw new MetaNoDisponible(`Colibly respondió ${r.status}. Inténtalo en unos minutos.`);
    throw new ColiblyRechazo((EXPLICACIONES[clave] ?? mensaje).slice(0, 500), clave === "window_closed" ? 131047 : 0, clave);
  }
}
