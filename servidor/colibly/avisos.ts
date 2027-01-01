import { z } from "zod";
import type { Bd } from "../bd.js";
import { anotarEnChat, tocarChat } from "../chats/guardar.js";
import { anotarEnvios, type CambioDeEstado, ponerEstado, telefonoDe } from "../meta/avisos.js";
import { pideBaja } from "../meta/bajas.js";
import { anunciarCambio, comoEsta } from "../meta/vigilante.js";
import { bloquear } from "../seleccion/bloqueos.js";
import { ahoraEnMexico } from "../tiempo.js";
import { ESTADO_DE_CANAL } from "./cuenta.js";

// Los avisos de Colibly, guardados en las mismas tablas que los de Meta: para
// el resto de la app un chat es un chat, venga por donde venga.

const t = z.string().nullish();
const mensaje = z.object({
  id: z.string().min(1).max(100), direction: z.enum(["inbound", "outbound"]), type: z.string(), text: t, status: t, origin: t,
  sentBy: z.object({ name: t }).nullish(), apiKey: z.object({ name: t }).nullish(),
  media: z.object({ filename: t, status: t, ready: z.boolean().optional() }).nullish(), transcript: z.union([z.string(), z.object({ text: t })]).nullish(),
  selection: z.object({ id: t, title: t }).nullish(), replyTo: z.union([z.string(), z.object({ id: t })]).nullish(),
  pricing: z.object({ category: t }).nullish(), error: z.object({ code: z.coerce.number().nullish().catch(null), title: t, message: t }).nullish(),
  sentAt: t, deliveredAt: t, readAt: t, createdAt: t,
});
type Mensaje = z.output<typeof mensaje>;
const sobre = z.object({
  type: z.string(), test: z.boolean().optional(),
  channel: z.object({ id: z.string() }).nullish(),
  contact: z.object({ id: z.string(), name: t, whatsappName: t, phone: t }).nullish(),
  conversation: z.object({ isGroup: z.boolean().nullish() }).nullish(),
  data: z.record(z.string(), z.unknown()).default({}),
});

const TIPO: Record<string, string> = { voice: "audio", file: "document" };
const ESTADOS: Record<string, string> = { sent: "enviado", delivered: "entregado", read: "leido", failed: "fallido" };
const ORIGEN = { phone: "Teléfono", api: "Colibly", ai: "IA de Colibly", automation: "Automatización", broadcast: "Difusión" } as const;
/** Lo que sale de Colibly sin que nadie lo escriba. */
export const SIN_PERSONA: string[] = [ORIGEN.ai, ORIGEN.automation, ORIGEN.broadcast];
// Lo que Colibly pone en lugar de un archivo sin texto: «📷 Foto», «🎤 Nota de voz».
const RELLENO = /^\p{Extended_Pictographic}\uFE0F? ?(foto|imagen|video|audio|nota de voz|documento|archivo|sticker|ubicaci[oó]n|contacto)s?$/iu;

// En segundos, como Meta: así lo que entra y lo que sale se ordenan igual.
const fechaDe = (x: string | null | undefined): Date | null => {
  const ms = Date.parse(x ?? "");
  return Number.isNaN(ms) ? null : new Date(Math.floor(ms / 1000) * 1000);
};
const limpio = (x: string | null | undefined) => x?.replaceAll("\u0000", "").trim().slice(0, 4096) || null;
const textoDe = (m: Mensaje) => {
  const texto = limpio(m.text);
  return m.media && texto && RELLENO.test(texto) ? null : texto;
};
const transcripcionDe = (m: Mensaje) => limpio(typeof m.transcript === "string" ? m.transcript : m.transcript?.text);
const errorDe = (m: Mensaje) => limpio(m.error?.message ?? m.error?.title);

async function anotarCambio(bd: Bd, numero: string, tipo: string, data: Record<string, unknown>): Promise<void> {
  const texto = (v: unknown) => limpio(typeof v === "string" ? v : null);
  if (tipo === "channel.quality_changed") {
    await bd`update numeros set calidad = coalesce(${texto(data.quality)?.toUpperCase() ?? null}, calidad), limite = coalesce(${texto(data.messagingLimit)?.toUpperCase() ?? null}, limite) where id = ${numero}`;
    return;
  }
  const estado = ESTADO_DE_CANAL[String(data.status)] ?? "ERROR";
  await bd`update numeros set estado = ${estado}, problema = ${estado === "CONNECTED" ? null : texto(data.reason)} where id = ${numero}`;
}

/** Guarda lo que trae un aviso de Colibly. Devuelve si conviene volver a leer la cuenta. */
export async function recibirAvisoDeColibly(bd: Bd, cuerpo: unknown, ahora = new Date()): Promise<boolean> {
  const leido = sobre.safeParse(cuerpo);
  if (!leido.success || leido.data.test) return false;
  const { type, channel, contact, conversation, data } = leido.data;
  const hoy = ahoraEnMexico(ahora).dia;
  const telefono = contact ? (contact.phone ? telefonoDe(contact.phone) : contact.id) : null;

  if (type.startsWith("template.")) return true;
  if (type === "contact.marketing_changed") {
    if (data.optedOut === true && telefono) {
      const suyo = data.by === "customer";
      await bloquear(bd, hoy, [{ telefono, origen: suyo ? "respuesta" : "persona", detalle: suyo ? "Pidió en WhatsApp no recibir publicidad" : "En Colibly lo marcaron para no recibir publicidad", nota: null }]);
    }
    return false;
  }
  const [n] = channel ? await bd<{ id: string; nombre: string }[]>`select id, coalesce(alias, nombre, telefono) as nombre from numeros where id = ${channel.id} and via = 'colibly' and activo` : [];
  if (!n) return false;

  if (type === "channel.status_changed" || type === "channel.quality_changed") {
    const antes = await comoEsta(bd, n.id);
    await anotarCambio(bd, n.id, type, data);
    await anunciarCambio(bd, n.id, antes, await comoEsta(bd, n.id));
    return false;
  }
  // Aquí no hay grupos: un mensaje de campaña va a una persona.
  const r = mensaje.safeParse(data.message);
  if (!r.success || !telefono || conversation?.isGroup) {
    if (!r.success) console.warn("[colibly] aviso sin reconocer:", type, r.error.issues[0]?.path.join("."), r.error.issues[0]?.message);
    return false;
  }
  const m = r.data;
  const nombre = limpio(contact!.whatsappName) ?? limpio(contact!.name);

  if (type === "message.reaction") {
    if (data.by !== "customer") return false;
    const x = await bd`update mensajes set reaccion = ${limpio(typeof data.emoji === "string" ? data.emoji : null)} where id = ${m.id} and numero_id = ${n.id}`;
    if (x.count) await tocarChat(bd, n.id, telefono);
    return false;
  }

  await bd.begin(async (tx) => {
    const entra = m.direction === "inbound";
    const tipo = TIPO[m.type] ?? m.type;
    const fecha = fechaDe(m.sentAt) ?? fechaDe(m.createdAt) ?? ahora;
    const texto = textoDe(m);
    const responde = typeof m.replyTo === "string" ? m.replyTo : (m.replyTo?.id ?? null);
    const baja = entra && ["text", "button", "interactive"].includes(tipo) && pideBaja(texto);
    const medio = m.media && !["failed", "too_large"].includes(m.media.status ?? "") ? m.id : null;
    const autor = entra ? null : (limpio(m.sentBy?.name) ?? ORIGEN[m.origin as keyof typeof ORIGEN] ?? "Colibly");
    const nuevo = await tx`
      insert into mensajes (id, numero_id, telefono, nombre, entra, tipo, texto, responde_a, baja, estado, fecha, autor, medio, archivo, transcripcion)
      values (${m.id}, ${n.id}, ${telefono}, ${entra ? nombre : null}, ${entra}, ${tipo}, ${texto}, ${responde}, ${baja}, ${entra ? null : "aceptado"}, ${fecha}, ${autor}, ${medio},
        ${limpio(m.media?.filename)}, ${transcripcionDe(m)})
      on conflict (id) do nothing`;
    if (nuevo.count) await anotarEnChat(tx, { id: m.id, numero: n.id, telefono, nombre, entra, fecha });
    else if (type === "message.updated") {
      // El archivo ya se puede bajar, llegó la transcripción o la persona corrigió lo que escribió.
      await tx`
        update mensajes set texto = coalesce(${texto}, texto), transcripcion = coalesce(${transcripcionDe(m)}, transcripcion), medio = coalesce(medio, ${medio}),
          intentos = case when adjunto is null and ${m.media?.ready ?? false} then 0 else intentos end where id = ${m.id}`;
      await tocarChat(tx, n.id, telefono);
    }
    if (nuevo.count && baja) await bloquear(tx, hoy, [{ telefono, origen: "respuesta", detalle: `Pidió la baja al contestarle a ${n.nombre}`, nota: texto }]);

    const estado = entra ? undefined : ESTADOS[m.status ?? ""];
    if (estado) {
      const cambio: CambioDeEstado = {
        id: m.id, estado, entregado: fechaDe(m.deliveredAt) ?? (estado === "entregado" ? ahora : null), leido: fechaDe(m.readAt) ?? (estado === "leido" ? ahora : null),
        codigo: m.error?.code || null, error: estado === "fallido" ? (errorDe(m) ?? "WhatsApp no dijo por qué") : null,
      };
      if (await ponerEstado(tx, cambio)) await tocarChat(tx, n.id, telefono);
    }
    // Una campaña mandada desde Colibly también cuenta para no escribirle dos veces en 30 días.
    if (!entra && tipo === "template" && estado !== "fallido" && m.pricing?.category?.toLowerCase() === "marketing") {
      const [nuestro] = await tx`
        select 1 from envios where mensaje = ${m.id} or (telefono = ${telefono} and numero_id = ${n.id} and estado = 'apartado') union all select 1 from mensajes where id = ${m.id} and prueba`;
      if (!nuestro) await anotarEnvios(tx, [{ telefono, dia: ahoraEnMexico(fecha).dia }]);
    }
  });
  return false;
}
