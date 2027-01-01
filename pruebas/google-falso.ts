import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

type Json = Record<string, unknown>;

/** El PNG o JPG más chico que dice las medidas que se le piden. */
export function imagenFalsa(ancho: number, alto: number, tipo: "png" | "jpg" = "jpg"): Buffer {
  if (tipo === "png") {
    const b = Buffer.alloc(33);
    Buffer.from("89504e470d0a1a0a0000000d49484452", "hex").copy(b);
    b.writeUInt32BE(ancho, 16);
    b.writeUInt32BE(alto, 20);
    return b;
  }
  const b = Buffer.from("ffd8ffe000104a46494600010100000100010000ffc0001108000000000301220002110103110100ffd9", "hex");
  b.writeUInt16BE(alto, 25);
  b.writeUInt16BE(ancho, 27);
  return b;
}

/** Imita la API de Gemini: contesta lo que se le deje en la cola. */
export class GoogleFalso {
  llave = "llave-de-prueba-0123456789";
  peticiones: Json[] = [];
  /** Respuestas de texto en orden; al acabarse contesta sin hallazgos. */
  textos: unknown[] = [];
  imagen: Buffer = imagenFalsa(2400, 1792);
  falla: { estado: number; code: string; message: string }[] = [];
  #servidor: Server;

  constructor() {
    this.#servidor = createServer((req, res) => {
      let crudo = "";
      req.on("data", (d: Buffer) => (crudo += d.toString("utf8")));
      req.on("end", () => {
        const responder = (estado: number, c: unknown) => res.writeHead(estado, { "content-type": "application/json" }).end(JSON.stringify(c));
        if (req.headers["x-goog-api-key"] !== this.llave) return responder(400, { error: { code: "invalid_request", message: "API key not valid. Please pass a valid API key." } });
        const f = this.falla.shift();
        if (f) return responder(f.estado, { error: { code: f.code, message: f.message } });
        if (req.method === "GET") return responder(200, { name: req.url });
        const p = JSON.parse(crudo) as Json;
        this.peticiones.push(p);
        const esImagen = (p.response_format as Json).type === "image";
        const contenido = esImagen
          ? { type: "image", mime_type: "image/jpeg", data: this.imagen.toString("base64") }
          : { type: "text", text: JSON.stringify(this.textos.length ? this.textos.shift() : { revisiones: [1, 2, 3].map((mensaje) => ({ mensaje, hallazgos: [] })) }) };
        return responder(200, { status: "completed", steps: [{ type: "thought", content: [] }, { type: "model_output", content: [contenido] }], usage: { total_input_tokens: 1000, total_output_tokens: 500, total_thought_tokens: 1500 } });
      });
    });
  }

  async abrir(puerto = 0, en = "127.0.0.1"): Promise<string> {
    await new Promise<void>((r) => this.#servidor.listen(puerto, en, r));
    return `http://127.0.0.1:${(this.#servidor.address() as AddressInfo).port}`;
  }

  async cerrar(): Promise<void> {
    this.#servidor.closeAllConnections();
    await new Promise((r) => this.#servidor.close(r));
  }
}
