import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

// Imita las partes de la API de Graph que usa la app, con cuentas inventadas.
type Json = Record<string, unknown>;
export interface Peticion { metodo: string; ruta: string; consulta: URLSearchParams; cuerpo: Json; crudo: Buffer; cabeceras: Record<string, string | string[] | undefined> }

export class MetaFalso {
  appId = "900000000000001";
  secreto = "secreto-de-prueba-0123456789abcdef";
  token = "EAAtoken-de-prueba-0123456789";
  permisos = ["whatsapp_business_management", "whatsapp_business_messaging"];
  /** Cuentas que el token dice alcanzar; vacío si no lo dice. */
  alcance: string[] = ["100000000000001", "100000000000002"];
  cuentas: Record<string, { nombre: string; apps: Set<string>; numeros: Record<string, Json> }> = {
    "100000000000001": {
      nombre: "Clínica Norte", apps: new Set(["800000000000009"]),
      numeros: { "200000000000001": { display_phone_number: "+52 1 55 4000 0001", verified_name: "Equipos Norte", quality_rating: "GREEN", status: "CONNECTED", name_status: "APPROVED" } },
    },
    "100000000000002": {
      nombre: "Clínica Sur", apps: new Set(),
      numeros: { "200000000000002": { display_phone_number: "+52 1 55 4000 0002", verified_name: "Equipos Sur", quality_rating: "NA", status: "PENDING", name_status: "PENDING_REVIEW" } },
    },
  };
  plantillas: Json[] = [];
  /** Lo que manda la gente: identificador → archivo. */
  archivos: Record<string, { mime: string; bytes: Buffer }> = {};
  peticiones: Peticion[] = [];
  /** Devuelve un error de Meta para fallar a propósito. */
  falla: (p: Peticion) => { estado: number; codigo: number; mensaje: string } | undefined = () => undefined;
  #n = 0;
  #servidor: Server;

  constructor() {
    this.#servidor = createServer((req, res) => {
      const partes: Buffer[] = [];
      req.on("data", (d: Buffer) => partes.push(d));
      req.on("end", () => {
        const url = new URL(req.url ?? "/", "http://x");
        const crudo = Buffer.concat(partes);
        let cuerpo: Json = {};
        try {
          cuerpo = JSON.parse(crudo.toString("utf8")) as Json;
        } catch { /* no era JSON */ }
        const p: Peticion = { metodo: req.method ?? "GET", ruta: decodeURIComponent(url.pathname.slice(1)), consulta: url.searchParams, cuerpo, crudo, cabeceras: req.headers };
        this.peticiones.push(p);
        const responder = (estado: number, c: unknown) => res.writeHead(estado, { "content-type": "application/json" }).end(JSON.stringify(c));
        const negar = (codigo: number, mensaje: string, estado = 400) => responder(estado, { error: { message: mensaje, type: "OAuthException", code: codigo, fbtrace_id: "x" } });
        const f = this.falla(p);
        if (f) return negar(f.codigo, f.mensaje, f.estado);
        const acceso = String(p.cabeceras.authorization ?? "").replace(/^(Bearer|OAuth) /, "");
        if (p.ruta === "debug_token") {
          if (acceso !== `${this.appId}|${this.secreto}`) return negar(190, "Invalid OAuth access token signature.");
          const bien = p.consulta.get("input_token") === this.token;
          return responder(200, { data: bien
            ? { app_id: this.appId, application: "App de prueba", is_valid: true, expires_at: 0, scopes: this.permisos, granular_scopes: this.permisos.map((scope) => ({ scope, ...(this.alcance.length ? { target_ids: this.alcance } : {}) })) }
            : { is_valid: false, error: { code: 190, message: "Malformed access token" } } });
        }
        if (acceso !== this.token) return negar(190, "Error validating access token", 401);
        const [id = "", parte] = p.ruta.split("/");
        const archivo = this.archivos[id === "bajar" ? parte! : id];
        if (archivo && id === "bajar") return res.writeHead(200, { "content-type": archivo.mime }).end(archivo.bytes);
        if (archivo) return responder(200, { messaging_product: "whatsapp", id, url: `http://${p.cabeceras.host as string}/bajar/${id}`, mime_type: archivo.mime, file_size: String(archivo.bytes.length), sha256: "x" });
        const cuenta = this.cuentas[id];
        if (cuenta) {
          if (!parte) return responder(200, { id, name: cuenta.nombre });
          if (parte === "phone_numbers") return responder(200, { data: Object.entries(cuenta.numeros).map(([n, x]) => ({ id: n, ...x })) });
          if (parte === "subscribed_apps") {
            if (p.metodo === "POST") cuenta.apps.add(this.appId);
            else if (p.metodo === "DELETE") cuenta.apps.delete(this.appId);
            else return responder(200, { data: [...cuenta.apps].map((a) => ({ whatsapp_business_api_data: { id: a, name: a === this.appId ? "App de prueba" : "La otra app", link: "https://x" } })) });
            return responder(200, { success: true });
          }
          if (parte === "message_templates") return this.#plantillas(p, id, responder, negar);
        }
        if (parte === "uploads" && id === this.appId) return responder(200, { id: `upload:sesion${++this.#n}` });
        if (id.startsWith("upload:")) return responder(200, { h: `4::manija${crudo.length}` });
        const numero = Object.values(this.cuentas).flatMap((c) => Object.entries(c.numeros)).find(([n]) => n === id)?.[1];
        if (numero) {
          if (!parte) {
            if (p.consulta.get("fields") === "whatsapp_business_manager_messaging_limit") return responder(200, { id, whatsapp_business_manager_messaging_limit: "TIER_2K" });
            return responder(200, { id, ...numero });
          }
          if (parte === "register") {
            numero.status = "CONNECTED";
            return responder(200, { success: true });
          }
          if (parte === "media") return responder(200, { id: `medio${++this.#n}` });
          if (parte === "messages") return responder(200, { messaging_product: "whatsapp", contacts: [{ input: cuerpo.to, wa_id: cuerpo.to }], messages: [{ id: `wamid.salida${++this.#n}` }] });
        }
        return negar(100, `Unsupported request. Object ${id} does not exist`);
      });
    });
  }

  #plantillas(p: Peticion, waba: string, responder: (e: number, c: unknown) => unknown, negar: (codigo: number, m: string) => unknown): unknown {
    if (p.metodo === "GET") return responder(200, { data: this.plantillas.filter((x) => x.waba === waba && (p.consulta.get("name") ?? x.name) === x.name).map(({ waba: _w, ...x }) => x) });
    if (this.plantillas.some((x) => x.waba === waba && x.name === p.cuerpo.name)) return negar(100, "There is already Spanish (MEX) content for this template.");
    const nueva = { id: String(300000000000000 + ++this.#n), status: "PENDING", ...p.cuerpo };
    this.plantillas.push({ waba, ...nueva });
    return responder(200, { id: nueva.id, status: "PENDING", category: p.cuerpo.category });
  }

  /** Un aviso tal como lo mandaría Meta: cuerpo y firma. */
  aviso(field: string, value: Json, waba = "100000000000001", secreto = this.secreto): { cuerpo: string; firma: string } {
    const cuerpo = JSON.stringify({ object: "whatsapp_business_account", entry: [{ id: waba, time: 1, changes: [{ field, value }] }] });
    return { cuerpo, firma: `sha256=${createHmac("sha256", secreto).update(cuerpo).digest("hex")}` };
  }

  mensajes(...lista: Json[]): Json {
    return {
      messaging_product: "whatsapp", metadata: { display_phone_number: "5215540000001", phone_number_id: "200000000000001" },
      contacts: lista.map((m) => ({ profile: { name: "Nombre de WhatsApp" }, wa_id: m.from })), messages: lista,
    };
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
