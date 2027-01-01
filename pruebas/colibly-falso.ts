import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// Imita las partes de la API de Colibly que usa la app, con una cuenta inventada.
type Json = Record<string, unknown>;
export interface Peticion { metodo: string; ruta: string; consulta: URLSearchParams; cuerpo: Json; cabeceras: Record<string, string | string[] | undefined> }

export const CANAL = "canal_norte_01";
export const PLANTILLA = "plt_seguimiento";

export class ColiblyFalso {
  llave = "sk_live_de-prueba-0123456789";
  secreto = "whsec_de-prueba-0123456789";
  permisos = ["conversations:read", "messages:send", "webhooks:manage"];
  soloAlgunos: string[] | null = null;
  canales: Json[] = [
    { id: CANAL, name: "Ventas Norte", phone: "+525540000011", kind: "coexistence", status: "active", templates: true },
    { id: "canal_sur_02", name: "Ventas Sur", phone: "+525540000012", kind: "api", status: "active", templates: true },
    { id: "canal_qr_03", name: "Con código QR", phone: "+525540000013", kind: "qr", status: "active", templates: false },
    { id: "canal_fb_04", name: "Página", phone: null, kind: "messenger", status: "active", templates: false },
  ];
  plantillas: Json[] = [
    { id: PLANTILLA, name: "seguimiento_general", language: "es_MX", category: "marketing", channelIds: [CANAL], body: "Hola {{1}}, ¿sigues buscando {{2}}?", sendable: true,
      fields: [{ key: "body:1", label: "{{1}}", kind: "body", example: "Ana" }, { key: "body:2", label: "{{2}}", kind: "body", example: "ultrasonido" }] },
    { id: "plt_foto", name: "con_foto", language: "es_MX", category: "marketing", channelIds: [CANAL], body: "Mira esta foto.", sendable: false, fields: [] },
  ];
  /** Los que ya tenía la cuenta no se deben tocar. */
  webhooks: Json[] = [{ id: "wh_de_otro", url: "https://otro.ejemplo/aviso", events: ["message.received"], channelIds: [], isActive: true }];
  archivos: Record<string, { mime: string; bytes: Buffer }> = {};
  peticiones: Peticion[] = [];
  /** Devuelve un error para fallar a propósito. */
  falla: (p: Peticion) => { estado: number; clave: string; mensaje?: string; codigo?: number; cabeceras?: Record<string, string> } | undefined = () => undefined;
  #hechos = new Map<string, Json>();
  #n = 0;
  #servidor: Server;

  constructor() {
    this.#servidor = createServer((req, res) => {
      const partes: Buffer[] = [];
      req.on("data", (d: Buffer) => partes.push(d));
      req.on("end", () => {
        const url = new URL(req.url ?? "/", "http://x");
        const crudo = Buffer.concat(partes).toString("utf8");
        const p: Peticion = { metodo: req.method ?? "GET", ruta: decodeURIComponent(url.pathname.slice(1)), consulta: url.searchParams, cuerpo: crudo ? (JSON.parse(crudo) as Json) : {}, cabeceras: req.headers };
        this.peticiones.push(p);
        const responder = (estado: number, c?: unknown, cabeceras: Record<string, string> = {}) => res.writeHead(estado, { "content-type": "application/json", ...cabeceras }).end(c === undefined ? undefined : JSON.stringify(c));
        const negar = (estado: number, clave: string, mensaje = clave, codigo?: number, cabeceras?: Record<string, string>) =>
          responder(estado, { error: { code: clave, message: mensaje, ...(codigo ? { details: { metaCode: codigo } } : {}) } }, cabeceras);
        const f = this.falla(p);
        if (f) return negar(f.estado, f.clave, f.mensaje, f.codigo, f.cabeceras);
        if (p.cabeceras.authorization !== `Bearer ${this.llave}`) return negar(401, "invalid_api_key");
        const [que = "", id, parte] = p.ruta.split("/");
        if (que === "me") return responder(200, { organization: { id: "org_1", name: "Equipos de prueba" }, key: { id: "k1", name: "Remarketing", scopes: this.permisos, channelIds: this.soloAlgunos }, access: "full" });
        if (que === "channels") return responder(200, { data: this.canales });
        if (que === "templates") return responder(200, { data: this.plantillas });
        if (que === "messages" && p.metodo === "POST") {
          const unica = String(p.cabeceras["idempotency-key"] ?? "");
          const ya = this.#hechos.get(unica);
          if (ya) return responder(201, ya);
          const nuevo = { id: `msg_${++this.#n}`, direction: "outbound", type: p.cuerpo.template ? "template" : "text", status: "sent", channelId: p.cuerpo.channelId };
          if (unica) this.#hechos.set(unica, nuevo);
          return responder(201, nuevo);
        }
        if (que === "messages" && parte === "media") {
          const a = this.archivos[id!];
          return a ? res.writeHead(200, { "content-type": a.mime }).end(a.bytes) : negar(404, "not_found");
        }
        if (que === "webhooks") {
          if (p.metodo === "POST") {
            const w = { id: `wh_${++this.#n}`, isActive: true, ...p.cuerpo };
            this.webhooks.push(w);
            return responder(201, { ...w, secret: this.secreto });
          }
          const w = this.webhooks.find((x) => x.id === id);
          if (!w) return negar(404, "not_found");
          if (p.metodo === "DELETE") {
            this.webhooks = this.webhooks.filter((x) => x !== w);
            return responder(204);
          }
          return responder(200, Object.assign(w, p.cuerpo));
        }
        return negar(404, "not_found");
      });
    });
  }

  /** Un aviso como lo mandaría Colibly: cuerpo y firma. */
  aviso(type: string, data: Json, o: { canal?: string | null; telefono?: string; nombre?: string; grupo?: boolean; prueba?: boolean; secreto?: string; hace?: number } = {}): { cuerpo: string; firma: string } {
    const canal = o.canal === undefined ? CANAL : o.canal;
    const cuerpo = JSON.stringify({
      id: `evt_${++this.#n}`, type, version: 1, test: o.prueba ?? false, occurredAt: new Date().toISOString(), organization: { id: "org_1", name: "Equipos de prueba" },
      channel: canal ? { id: canal, name: "Ventas Norte", phone: "+525540000011", kind: "coexistence" } : null,
      contact: o.telefono ? { id: `c_${o.telefono}`, name: null, whatsappName: o.nombre ?? "Nombre de WhatsApp", phone: `+52${o.telefono}`, marketingOptOut: false } : null,
      conversation: o.telefono ? { id: `cv_${o.telefono}`, canSendText: true, isGroup: o.grupo ?? false } : null, data,
    });
    const t = Math.floor(Date.now() / 1000) - (o.hace ?? 0);
    return { cuerpo, firma: `t=${t},v1=${createHmac("sha256", o.secreto ?? this.secreto).update(`${t}.${cuerpo}`).digest("hex")}` };
  }

  mensaje(id: string, o: Json = {}): Json {
    const ahora = new Date().toISOString();
    return { message: { id, direction: "inbound", type: "text", text: "Hola", status: null, origin: null, sentBy: null, media: null, transcript: null, selection: null, replyTo: null, pricing: null, error: null, sentAt: ahora, createdAt: ahora, ...o } };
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
