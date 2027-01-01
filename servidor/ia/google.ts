// Habla con la API de Gemini (Interactions). Solo lo que usa la app: un texto
// con forma fija y una imagen.

/** Google contestó que no, o no contestó. El mensaje se le puede mostrar a la persona. */
export class FallaDeIA extends Error {
  readonly llaveMala: boolean;
  /** Más tarde puede salir bien sin cambiar nada. */
  readonly pasajera: boolean;
  constructor(mensaje: string, o: { llaveMala?: boolean; pasajera?: boolean } = {}) {
    super(mensaje);
    this.llaveMala = o.llaveMala ?? false;
    this.pasajera = o.pasajera ?? false;
  }
}

type Json = Record<string, unknown>;
const objeto = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const lista = (v: unknown): Json[] => (Array.isArray(v) ? v.map(objeto) : []);
const entero = (v: unknown): number => (typeof v === "number" && v > 0 ? Math.round(v) : 0);

export interface Uso { entrada: number; salida: number }
export type Formato = { type: "text"; mime_type: "application/json"; schema: Json } | { type: "image"; mime_type: "image/jpeg"; aspect_ratio: string; image_size: string };
export interface Peticion { modelo: string; sistema?: string; texto: string; audio?: { datos: Buffer; mime: string }; formato: Formato; pensar?: "low" | "medium"; maximo?: number }
export interface Respuesta { texto: string | null; imagen: { datos: Buffer; mime: string } | null; uso: Uso }

const explicar = (estado: number, codigo: string, mensaje: string): FallaDeIA => {
  if (estado === 401 || codigo === "authentication" || /api key/i.test(mensaje)) return new FallaDeIA("Google no reconoce la llave. Revísala en Inteligencia artificial.", { llaveMala: true });
  if (estado === 403) return new FallaDeIA("La llave de Google no tiene permiso para usar este modelo.", { llaveMala: true });
  if (codigo === "quota_exceeded") return new FallaDeIA("Se acabó la cuota de la cuenta de Google. Revisa su facturación.", { pasajera: true });
  if (estado === 429) return new FallaDeIA("Google pide esperar: se hicieron demasiadas solicitudes seguidas. Inténtalo en un minuto.", { pasajera: true });
  if (codigo === "safety") return new FallaDeIA("Google no quiso generarlo por sus reglas de seguridad. Cambia la indicación.");
  if (estado === 404) return new FallaDeIA("Google ya no ofrece el modelo que usa la app. Hay que actualizarla.");
  if (estado >= 500) return new FallaDeIA("Google tiene mucha demanda en este momento. Inténtalo en unos minutos.", { pasajera: true });
  return new FallaDeIA(`Google rechazó la solicitud: ${mensaje.slice(0, 300) || estado}`);
};

export class ClienteGoogle {
  readonly #url: string;
  readonly #espera: number;
  constructor(o: { url: string; espera?: number }) {
    this.#url = o.url;
    this.#espera = o.espera ?? 3000;
  }

  async #pedir(llave: string, ruta: string, cuerpo?: Json): Promise<Json> {
    for (let intento = 1; ; intento++) {
      let r: Response;
      let leido: unknown;
      try {
        r = await fetch(`${this.#url}/${ruta}`, {
          method: cuerpo ? "POST" : "GET", redirect: "error", signal: AbortSignal.timeout(120_000),
          headers: { "x-goog-api-key": llave, "Api-Revision": "2026-05-20", ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
          ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
        });
        leido = await r.json().catch(() => null);
      } catch (error) {
        throw new FallaDeIA(error instanceof Error && error.name === "TimeoutError" ? "Google tardó demasiado en responder." : "No se pudo conectar con Google.", { pasajera: true });
      }
      if (r.ok && leido !== null) return objeto(leido);
      // Un 503 no cobra nada y suele pasar en segundos.
      if (r.status === 503 && intento < 3) {
        await new Promise((s) => setTimeout(s, this.#espera * intento));
        continue;
      }
      const e = objeto(objeto(leido).error);
      throw explicar(r.status, typeof e.code === "string" ? e.code : "", typeof e.message === "string" ? e.message : "");
    }
  }

  /** Falla si la llave no sirve o no alcanza alguno de los modelos. */
  async comprobar(llave: string, modelos: string[]): Promise<void> {
    await Promise.all(modelos.map((m) => this.#pedir(llave, `models/${m}`)));
  }

  async generar(llave: string, p: Peticion): Promise<Respuesta> {
    const r = await this.#pedir(llave, "interactions", {
      model: p.modelo, store: false,
      input: p.audio ? [{ type: "text", text: p.texto }, { type: "audio", data: p.audio.datos.toString("base64"), mime_type: p.audio.mime }] : p.texto,
      response_format: p.formato,
      ...(p.sistema ? { system_instruction: p.sistema } : {}),
      ...(p.pensar || p.maximo ? { generation_config: { ...(p.pensar ? { thinking_level: p.pensar } : {}), ...(p.maximo ? { max_output_tokens: p.maximo } : {}) } } : {}),
    });
    const uso = objeto(r.usage);
    const partes = lista(r.steps).filter((s) => s.type === "model_output").flatMap((s) => lista(s.content));
    const texto = partes.filter((x) => x.type === "text" && typeof x.text === "string").map((x) => x.text as string).join("");
    const imagen = partes.find((x) => x.type === "image" && typeof x.data === "string");
    return {
      texto: texto || null,
      imagen: imagen ? { datos: Buffer.from(imagen.data as string, "base64"), mime: String(imagen.mime_type) } : null,
      uso: { entrada: entero(uso.total_input_tokens), salida: entero(uso.total_output_tokens) + entero(uso.total_thought_tokens) },
    };
  }
}
