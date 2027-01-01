import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Bd } from "../bd.js";
import type { Ayudante } from "../chats/ayudante.js";
import { type Cifrado, firmaDeColiblyValida, firmaValida, iguales } from "../cifrado.js";
import { recibirAvisoDeColibly } from "../colibly/avisos.js";
import { recibirAviso } from "../meta/avisos.js";
import { COLIBLY, type Vigilante } from "../meta/vigilante.js";

interface Partes { bd: Bd; cifrado: Cifrado; vigilante: Vigilante; ayudante: Ayudante }
const LIMITE = bodyLimit({ maxSize: 4 * 1024 * 1024, onError: (c) => c.text("Demasiado grande", 413) });

function leerJson(crudo: Uint8Array): unknown {
  try {
    return JSON.parse(Buffer.from(crudo).toString("utf8"));
  } catch {
    return undefined;
  }
}

/** La puerta por la que entra Meta. No usa sesión: la dirección es secreta y cada aviso viene firmado. */
export function rutasAvisos({ bd, cifrado, vigilante, ayudante }: Partes): Hono {
  const app = new Hono();

  // Meta comprueba la dirección al guardarla en su panel.
  app.get("/:ruta", async (c) => {
    const [a] = await bd<{ id: number; verificacion: string }[]>`select id, verificacion from meta_apps where ruta = ${c.req.param("ruta")}`;
    const reto = c.req.query("hub.challenge");
    if (!a || !reto || c.req.query("hub.mode") !== "subscribe" || !iguales(c.req.query("hub.verify_token") ?? "", a.verificacion)) return c.text("No autorizado", 403);
    await bd`update meta_apps set verificada_en = now() where id = ${a.id}`;
    return c.text(reto);
  });

  // Meta manda hasta 3 MB. Si algo falla se responde 500 y Meta lo repite
  // durante días: por eso se guarda antes de contestar.
  app.post("/:ruta", LIMITE, async (c) => {
    const [a] = await bd<{ id: number; secreto_cifrado: string }[]>`select id, secreto_cifrado from meta_apps where ruta = ${c.req.param("ruta")}`;
    if (!a) return c.text("No autorizado", 403);
    const crudo = new Uint8Array(await c.req.arrayBuffer());
    if (!firmaValida(crudo, cifrado.descifrar(a.secreto_cifrado), c.req.header("x-hub-signature-256"))) return c.text("Firma incorrecta", 403);
    const cuerpo = leerJson(crudo);
    if (cuerpo === undefined) return c.text("No es JSON", 400);
    const revisar = await recibirAviso(bd, a.id, cuerpo);
    await bd`update meta_apps set ultimo_aviso_en = now() where id = ${a.id}`;
    vigilante.revisar(revisar);
    ayudante.despertar();
    return c.text("ok");
  });

  return app;
}

/** La puerta por la que entra Colibly, con las mismas reglas. Un aviso repetido no se guarda dos veces. */
export function rutasAvisosDeColibly({ bd, cifrado, vigilante, ayudante }: Partes): Hono {
  const app = new Hono();
  app.post("/:ruta", LIMITE, async (c) => {
    const [x] = await bd<{ secreto_cifrado: string | null }[]>`select secreto_cifrado from colibly where ruta = ${c.req.param("ruta")}`;
    if (!x?.secreto_cifrado) return c.text("No autorizado", 403);
    const crudo = new Uint8Array(await c.req.arrayBuffer());
    if (!firmaDeColiblyValida(crudo, cifrado.descifrar(x.secreto_cifrado), c.req.header("x-colibly-signature"))) return c.text("Firma incorrecta", 403);
    const cuerpo = leerJson(crudo);
    if (cuerpo === undefined) return c.text("No es JSON", 400);
    const releer = await recibirAvisoDeColibly(bd, cuerpo);
    await bd`update colibly set ultimo_aviso_en = now()`;
    if (releer) vigilante.revisar([COLIBLY]);
    ayudante.despertar();
    return c.text("ok");
  });
  return app;
}
