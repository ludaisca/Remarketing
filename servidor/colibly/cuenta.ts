import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Bd } from "../bd.js";
import type { Cifrado } from "../cifrado.js";
import { MetaRechazo } from "../meta/cliente.js";
import { type ClienteColibly, ColiblyRechazo } from "./cliente.js";

export interface Partes { bd: Bd; cifrado: Cifrado; colibly: ClienteColibly }
export interface Cuenta { llave: string; ruta: string; webhook: string | null }

export async function abrirColibly(bd: Bd, cifrado: Cifrado): Promise<Cuenta | null> {
  const [c] = await bd<{ llave_cifrada: string; ruta: string; webhook: string | null }[]>`select llave_cifrada, ruta, webhook from colibly`;
  return c ? { llave: cifrado.descifrar(c.llave_cifrada), ruta: c.ruta, webhook: c.webhook } : null;
}

const PERMISOS: Record<string, string> = { "conversations:read": "leer conversaciones", "messages:send": "enviar mensajes", "webhooks:manage": "administrar webhooks" };
const yo = z.object({
  organization: z.object({ name: z.string() }), key: z.object({ scopes: z.array(z.string()), channelIds: z.array(z.string()).nullish() }), access: z.string().optional(),
});

/** Comprueba que la llave sirve para todo lo que hace falta y dice de qué cuenta es. */
export async function revisarLlave(colibly: ClienteColibly, llave: string): Promise<string> {
  const r = yo.safeParse(await colibly.pedir("GET", "me", { llave }));
  if (!r.success) throw new MetaRechazo("Colibly contestó algo que no se reconoce. Inténtalo más tarde.", 0);
  const { organization, key, access } = r.data;
  const faltan = Object.entries(PERMISOS).filter(([p]) => !key.scopes.includes(p)).map(([p, n]) => `${n} (${p})`);
  if (faltan.length) throw new ColiblyRechazo(`A la llave le falta permiso para: ${faltan.join(", ")}. Crea otra en Colibly con esos permisos.`, 0, "insufficient_scope");
  if (key.channelIds) throw new ColiblyRechazo("Esa llave solo alcanza algunos números y así no se pueden recibir los avisos. Crea una en Colibly para todos los números.", 0, "forbidden");
  if (access && access !== "full") throw new ColiblyRechazo("La cuenta de Colibly está en solo lectura: revisa su suscripción.", 0, "read_only");
  return organization.name;
}

const canal = z.object({ id: z.string().min(1).max(64), name: z.string().nullish(), phone: z.string().nullish(), kind: z.string(), status: z.string(), templates: z.boolean().optional() });
export interface Canal { id: string; nombre: string | null; telefono: string; tipo: string; estado: string; plantillas: boolean }

/** Los números de WhatsApp que pueden mandar plantillas: los de código QR, Messenger e Instagram no sirven aquí. */
export async function leerCanales(colibly: ClienteColibly, llave: string): Promise<Canal[]> {
  const { data } = await colibly.pedir("GET", "channels", { llave });
  return (Array.isArray(data) ? data : []).flatMap((x) => {
    const r = canal.safeParse(x);
    if (!r.success || !r.data.phone || !["api", "coexistence"].includes(r.data.kind)) return [];
    const { id, name, phone, kind, status, templates } = r.data;
    return [{ id, nombre: name ?? null, telefono: phone, tipo: kind, estado: ESTADO_DE_CANAL[status] ?? "ERROR", plantillas: templates !== false }];
  });
}
/** Con los mismos nombres que usa Meta, para no tener dos juegos de estados. */
export const ESTADO_DE_CANAL: Record<string, string> = { active: "CONNECTED", disconnected: "DISCONNECTED", error: "ERROR" };

const plantilla = z.object({
  id: z.string().min(1), name: z.string().min(1), language: z.string(), category: z.string().nullish(), channelIds: z.array(z.string()).default([]), body: z.string().nullish(),
  fields: z.array(z.object({ key: z.string().min(1), label: z.string().nullish(), kind: z.string().nullish(), example: z.string().nullish() })).default([]), sendable: z.boolean().default(true),
});

/** Vuelve a leer de Colibly cómo están los números conectados y qué plantillas tienen aprobadas. */
export async function refrescarColibly({ bd, colibly }: Partes, llave: string): Promise<void> {
  const canales = await leerCanales(colibly, llave);
  await bd`
    update numeros n set telefono = coalesce(x.telefono, n.telefono), nombre = coalesce(x.nombre, n.nombre), estado = coalesce(x.estado, 'DISCONNECTED'),
      problema = case when x.id is null then 'Ese número ya no está en Colibly.' when x.estado = 'CONNECTED' then null else n.problema end, revisado_en = now()
    from numeros q left join jsonb_to_recordset(${bd.json(canales as never)}::jsonb) as x(id text, telefono text, nombre text, estado text) on x.id = q.id
    where q.id = n.id and n.via = 'colibly' and n.activo`;
  const { data } = await colibly.pedir("GET", "templates", { llave });
  const filas = (Array.isArray(data) ? data : []).flatMap((x) => {
    const r = plantilla.safeParse(x);
    if (!r.success) return [];
    const t = r.data;
    return [{
      id: t.id, nombre: t.name, idioma: t.language, categoria: t.category ?? null, cuerpo: t.body ?? "", canales: t.channelIds, enviable: t.sendable,
      campos: t.fields.map((f) => ({ key: f.key, label: f.label ?? f.key, tipo: f.kind ?? "body", ejemplo: f.example ?? null })),
    }];
  });
  // Si el texto cambió, alguien tiene que volver a elegirla: lo que se aprobó era otro.
  await bd`
    insert into plantillas_colibly as p (id, nombre, idioma, categoria, cuerpo, campos, canales, enviable)
    select id, nombre, idioma, categoria, cuerpo, campos, array(select jsonb_array_elements_text(canales)), enviable
    from jsonb_to_recordset(${bd.json(filas as never)}::jsonb) as x(id text, nombre text, idioma text, categoria text, cuerpo text, campos jsonb, canales jsonb, enviable boolean)
    on conflict (id) do update set nombre = excluded.nombre, idioma = excluded.idioma, categoria = excluded.categoria, canales = excluded.canales, enviable = excluded.enviable, vigente = true,
      leida_en = now(), usar_desde = case when p.cuerpo = excluded.cuerpo and p.campos = excluded.campos and excluded.enviable then p.usar_desde end, cuerpo = excluded.cuerpo, campos = excluded.campos`;
  await bd`update plantillas_colibly set vigente = false, usar_desde = null where not id = any(${filas.map((f) => f.id)}::text[]) and vigente`;
}

export const EVENTOS = [
  "message.received", "message.sent", "message.status_changed", "message.updated", "message.reaction", "contact.marketing_changed", "channel.status_changed", "channel.quality_changed",
  "template.status_changed", "template.category_changed",
];

/**
 * Le dice a Colibly a dónde mandar los avisos de los números conectados aquí. Es un webhook propio:
 * los que ya tenga la cuenta no se tocan. Sin números se borra, porque una lista vacía significa «todos».
 */
export async function ponerWebhook({ bd, cifrado, colibly }: Partes, cuenta: Cuenta, direccion: string): Promise<void> {
  const canales = (await bd<{ id: string }[]>`select id from numeros where via = 'colibly' and activo order by id`).map((n) => n.id);
  const { llave, webhook } = cuenta;
  const siExiste = (error: unknown) => {
    if (error instanceof ColiblyRechazo && error.clave === "not_found") return null;
    throw error;
  };
  if (!canales.length) {
    if (webhook) await colibly.pedir("DELETE", `webhooks/${encodeURIComponent(webhook)}`, { llave }).catch(siExiste);
    await bd`update colibly set webhook = null, secreto_cifrado = null`;
    return;
  }
  const cuerpo = { url: `${direccion}/avisos/colibly/${cuenta.ruta}`, events: EVENTOS, channelIds: canales, waitForMedia: true, description: "Remarketing" };
  if (webhook && (await colibly.pedir("PATCH", `webhooks/${encodeURIComponent(webhook)}`, { llave, cuerpo: { ...cuerpo, isActive: true } }).catch(siExiste))) return;
  const r = z.object({ id: z.string().min(1), secret: z.string().min(10) }).safeParse(await colibly.pedir("POST", "webhooks", { llave, cuerpo, unica: randomUUID() }));
  if (!r.success) throw new MetaRechazo("Colibly no devolvió el secreto de los avisos. Inténtalo otra vez.", 0);
  await bd`update colibly set webhook = ${r.data.id}, secreto_cifrado = ${cifrado.cifrar(r.data.secret)}`;
}
