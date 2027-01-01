import type { Bd } from "../bd.js";
import { PIE, VARIABLE } from "../copys/revisar.js";
import { anunciar } from "../novedades.js";
import { ahoraEnMexico } from "../tiempo.js";
import { type ClienteMeta, leer, MetaNoDisponible } from "./cliente.js";
import type { App } from "./numeros.js";

const { objeto, texto } = leer;
export const IDIOMA = "es_MX";
const EJEMPLO = "Laura";
type Json = Record<string, unknown>;

interface Contenido { cuerpo: string; botones: string[] }
export interface Archivo { mime: string; bytes: Uint8Array<ArrayBuffer> }

const limpio = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
export const nombreDePlantilla = (c: { id: number; empresa: string; equipo: string; segmento: string }, vez: number): string =>
  ["rmk", limpio(c.empresa), limpio(c.equipo), c.segmento, c.id, ...(vez > 1 ? [vez] : [])].join("_");

const cuerpoCon = (c: Contenido) => c.cuerpo.includes(VARIABLE);

/** La imagen de muestra se sube aparte: Meta la pide para revisar la plantilla. */
async function subirMuestra(meta: ClienteMeta, a: App, i: Archivo): Promise<string> {
  const sesion = await meta.pedir("POST", `${a.app_id}/uploads`, { token: a.token, consulta: { file_name: i.mime === "image/png" ? "arte.png" : "arte.jpg", file_length: String(i.bytes.length), file_type: i.mime } });
  const id = texto(sesion.id);
  const r = id ? await meta.pedir("POST", id, { token: a.token, cuerpo: i.bytes, cabeceras: { Authorization: `OAuth ${a.token}`, file_offset: "0", "Content-Type": "application/octet-stream" } }) : {};
  const manija = texto(r.h);
  if (!manija) throw new MetaNoDisponible("Meta no aceptó la imagen. Inténtalo en unos minutos.");
  return manija;
}

export interface EstadoDePlantilla { meta_id: string; estado: string; categoria: string | null; motivo: string | null; calidad: string | null }
const CAMPOS = "id,name,language,status,category,rejected_reason,quality_score";
const deMeta = (t: Json): EstadoDePlantilla => {
  const motivo = texto(t.rejected_reason);
  return { meta_id: String(t.id), estado: texto(t.status) ?? "PENDING", categoria: texto(t.category), motivo: motivo === "NONE" ? null : motivo, calidad: texto(objeto(t.quality_score).score) };
};

/** La crea en Meta. Si un intento anterior sí llegó aunque aquí fallara, usa la que ya está. */
export async function crearPlantilla(meta: ClienteMeta, a: App, waba: string, nombre: string, c: Contenido, imagen: Archivo | null): Promise<EstadoDePlantilla> {
  const ya = (await meta.lista(`${waba}/message_templates`, { token: a.token, consulta: { name: nombre, fields: CAMPOS } })).find((t) => t.name === nombre && t.language === IDIOMA);
  if (ya) return deMeta(ya);
  const r = await meta.pedir("POST", `${waba}/message_templates`, {
    token: a.token,
    cuerpo: {
      name: nombre, language: IDIOMA, category: "MARKETING", parameter_format: "named",
      components: [
        ...(imagen ? [{ type: "HEADER", format: "IMAGE", example: { header_handle: [await subirMuestra(meta, a, imagen)] } }] : []),
        { type: "BODY", text: c.cuerpo, ...(cuerpoCon(c) ? { example: { body_text_named_params: [{ param_name: "nombre", example: EJEMPLO }] } } : {}) },
        { type: "FOOTER", text: PIE },
        { type: "BUTTONS", buttons: c.botones.map((text) => ({ type: "QUICK_REPLY", text })) },
      ],
    },
  });
  if (!r.id) throw new MetaNoDisponible("Meta no confirmó la plantilla. Inténtalo otra vez: si ya la tiene, no se repite.");
  return deMeta(r);
}

const DICHO: Record<string, ["bien" | "ojo" | "mal", string, string]> = {
  APPROVED: ["bien", "Meta aprobó una plantilla", "Ya se puede probar."],
  REJECTED: ["mal", "Meta rechazó una plantilla", "Abre el copy para ver el motivo."],
  PAUSED: ["ojo", "Meta puso en pausa una plantilla", "La gente la está bloqueando o reportando."],
  DISABLED: ["mal", "Meta desactivó una plantilla", "Ya no se puede usar: haz una distinta."],
};

/** Lee de Meta cómo van las plantillas de una cuenta. */
export async function refrescarPlantillas(bd: Bd, meta: ClienteMeta, token: string, waba: string): Promise<void> {
  const [hay] = await bd`select 1 from plantillas where waba_id = ${waba} and estado <> 'DELETED' limit 1`;
  if (!hay) return;
  const filas = (await meta.lista(`${waba}/message_templates`, { token, consulta: { fields: CAMPOS } })).map(deMeta);
  const cambiadas = await bd<{ id: number; nombre: string; antes: string; estado: string; motivo: string | null; copy: number }[]>`
    update plantillas p set estado = coalesce(x.estado, 'DELETED'), categoria = coalesce(x.categoria, p.categoria), motivo = x.motivo, calidad = x.calidad, revisada_en = now()
    from plantillas q left join jsonb_to_recordset(${bd.json(filas as never)}::jsonb) as x(meta_id text, estado text, categoria text, motivo text, calidad text) on x.meta_id = q.meta_id
    where q.id = p.id and p.waba_id = ${waba}
    returning p.id, p.nombre, q.estado as antes, p.estado, p.motivo, p.copy`;
  for (const p of cambiadas) {
    const que = p.antes === p.estado ? undefined : DICHO[p.estado];
    if (que) await anunciar(bd, { clave: `plantilla:${p.id}:${p.estado}:${ahoraEnMexico().dia}`, tono: que[0], titulo: que[1], texto: `${p.nombre}. ${que[2]}`, ruta: `/copys/${p.copy}` });
  }
}

/** Manda la plantilla aprobada a un solo teléfono. */
export async function enviarPlantilla(
  meta: ClienteMeta, token: string, o: { numero: string; telefono: string; plantilla: string; persona: string; contenido: Contenido; imagen: Archivo | null },
): Promise<Json> {
  const medio = o.imagen ? await meta.subir(token, o.numero, { ...o.imagen, nombre: o.imagen.mime === "image/png" ? "arte.png" : "arte.jpg" }) : null;
  return meta.pedir("POST", `${o.numero}/messages`, {
    token,
    cuerpo: {
      messaging_product: "whatsapp", recipient_type: "individual", to: `52${o.telefono}`, type: "template",
      template: {
        name: o.plantilla, language: { code: IDIOMA },
        components: [
          ...(medio ? [{ type: "header", parameters: [{ type: "image", image: { id: medio } }] }] : []),
          ...(cuerpoCon(o.contenido) ? [{ type: "body", parameters: [{ type: "text", parameter_name: "nombre", text: o.persona }] }] : []),
        ],
      },
    },
  });
}
