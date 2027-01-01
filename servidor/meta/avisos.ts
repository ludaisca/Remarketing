import { z } from "zod";
import type { Bd } from "../bd.js";
import { anotarEnChat, type Sql, tocarChat } from "../chats/guardar.js";
import { bloquear, type BloqueoNuevo } from "../seleccion/bloqueos.js";
import { sinLada } from "../seleccion/telefono.js";
import { ahoraEnMexico } from "../tiempo.js";
import { explicar } from "./cliente.js";
import { pideBaja, RESPUESTA_BAJA } from "./bajas.js";

// Los avisos que manda Meta. Cada parte se lee por separado: una que cambie de
// forma se salta y las demás se guardan.

const t = z.string().optional();
const boton = z.object({ title: t, id: t }).optional();
const archivo = z.object({ id: t, caption: t, filename: t, mime_type: t }).optional();
const mensaje = z.object({
  id: z.string().min(1), from: t, from_user_id: t, timestamp: z.coerce.number(), type: z.string(),
  context: z.object({ id: t }).nullish(),
  text: z.object({ body: t }).optional(), button: z.object({ text: t, payload: t }).optional(),
  interactive: z.object({ button_reply: boton, list_reply: boton }).optional(),
  image: archivo, video: archivo, document: archivo, audio: archivo, sticker: archivo, reaction: z.object({ message_id: t, emoji: t }).optional(),
  location: z.object({ latitude: z.number(), longitude: z.number(), name: t, address: t }).optional(),
  contacts: z.array(z.object({ name: z.object({ formatted_name: t }).optional(), phones: z.array(z.object({ phone: t })).optional() })).optional(),
});
const estado = z.object({
  id: z.string().min(1), status: z.string(), timestamp: z.coerce.number(), recipient_id: t,
  errors: z.array(z.object({ code: z.number().optional(), title: t, message: t, error_data: z.object({ details: t }).optional() })).optional(),
  pricing: z.object({ category: t }).optional(),
});
const preferencia = z.object({ wa_id: t, category: t, value: z.string() });
const sobre = z.object({
  entry: z.array(z.object({
    id: z.coerce.string(),
    changes: z.array(z.object({ field: z.string(), value: z.record(z.string(), z.unknown()) })).default([]),
  })).default([]),
});

// Con cualquiera de estos se vuelve a leer la cuenta completa.
const CAMBIOS = new Set([
  "phone_number_quality_update", "phone_number_name_update", "account_update", "account_review_update", "account_alerts", "business_capability_update",
  "message_template_status_update", "message_template_quality_update", "message_template_components_update", "template_category_update",
]);

const ORDEN = ["aceptado", "enviado", "entregado", "leido", "fallido"];
export interface CambioDeEstado { id: string; estado: string; entregado: Date | null; leido: Date | null; codigo: number | null; error: string | null }

/** Anota cómo va un mensaje que salió. Los avisos llegan en desorden: nunca retrocede. Devuelve el teléfono, o null si no salió de aquí. */
export async function ponerEstado(bd: Sql, x: CambioDeEstado): Promise<string | null> {
  const entregado = x.entregado ?? x.leido;
  const [m] = await bd<{ telefono: string }[]>`
    update mensajes set
      estado = case when array_position(${ORDEN}::text[], ${x.estado}) > coalesce(array_position(${ORDEN}::text[], estado), 0) then ${x.estado} else estado end,
      error = coalesce(${x.error ? explicar(x.codigo ?? 0, x.error) : null}, error), codigo = coalesce(${x.codigo}, codigo),
      entregado_en = least(entregado_en, ${entregado}), leido_en = least(leido_en, ${x.leido})
    where id = ${x.id} and not entra returning telefono`;
  return m?.telefono ?? null;
}
const ESTADOS: Record<string, string> = { sent: "enviado", delivered: "entregado", read: "leido", played: "leido", failed: "fallido" };

const leidos = <T extends z.ZodType>(forma: T, v: unknown): z.output<T>[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const r = forma.safeParse(x);
    if (!r.success) console.warn("[avisos] parte sin reconocer:", r.error.issues[0]?.path.join("."), r.error.issues[0]?.message);
    return r.success ? [r.data] : [];
  });

// Quien escribe por WhatsApp tiene un número real aunque parezca inventado: no
// se descarta ninguno. Si alguien oculta su teléfono llega un identificador.
export const telefonoDe = (crudo: string): string => (/^\+?\d+$/.test(crudo) ? sinLada(crudo) : crudo);

const limpio = (x: string | undefined) => x?.replaceAll("\u0000", "").trim().slice(0, 4096) || null;
function textoDe(m: z.output<typeof mensaje>): string | null {
  const lugar = m.location && [m.location.name, m.location.address, `${m.location.latitude}, ${m.location.longitude}`].filter(Boolean).join("\n");
  const contactos = m.contacts?.map((c) => [c.name?.formatted_name, c.phones?.[0]?.phone].filter(Boolean).join(" ")).join("\n");
  return limpio(m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.reaction?.emoji
    ?? m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? lugar ?? contactos);
}

/** Guarda lo que trae el aviso y devuelve las cuentas de WhatsApp que conviene volver a leer. */
export async function recibirAviso(bd: Bd, app: number, cuerpo: unknown, ahora = new Date()): Promise<string[]> {
  const leido = sobre.safeParse(cuerpo);
  if (!leido.success) return [];
  const hoy = ahoraEnMexico(ahora).dia;
  const porRevisar = new Set<string>();
  for (const entrada of leido.data.entry) {
    for (const { field, value } of entrada.changes) {
      if (CAMBIOS.has(field)) porRevisar.add(entrada.id);
      if (field !== "messages" && field !== "user_preferences") continue;
      const numeroId = z.object({ phone_number_id: z.string() }).safeParse(value.metadata).data?.phone_number_id;
      // Solo lo de números conectados aquí; los demás de la cuenta no nos tocan.
      const [n] = numeroId ? await bd<{ nombre: string }[]>`select coalesce(alias, nombre, telefono) as nombre from numeros where id = ${numeroId} and app = ${app} and activo` : [];
      if (!numeroId || !n) continue;

      const bajas: BloqueoNuevo[] = [];
      if (field === "user_preferences") {
        for (const p of leidos(preferencia, value.user_preferences)) {
          if (p.value === "stop" && p.wa_id) bajas.push({ telefono: telefonoDe(p.wa_id), origen: "respuesta", detalle: `Pidió en WhatsApp no recibir publicidad de ${n.nombre}`, nota: null });
        }
        await bloquear(bd, hoy, bajas);
        continue;
      }

      const nombres = new Map(leidos(z.object({ wa_id: t, user_id: t, profile: z.object({ name: t }).optional() }), value.contacts ?? []).flatMap((c) => {
        const nombre = limpio(c.profile?.name);
        return [c.wa_id, c.user_id].flatMap((k): [string, string | null][] => (k ? [[k, nombre]] : []));
      }));
      await bd.begin(async (tx) => {
        for (const m of leidos(mensaje, value.messages)) {
          const quien = m.from ?? m.from_user_id;
          if (!quien) continue;
          const telefono = telefonoDe(quien);
          const texto = textoDe(m);
          if (m.reaction) {
            // Se pinta sobre el mensaje al que reaccionó; sin emoji es que la quitó.
            const r = await tx`update mensajes set reaccion = ${texto} where id = ${m.reaction.message_id ?? ""} and numero_id = ${numeroId} and telefono = ${telefono}`;
            if (r.count) await tocarChat(tx, numeroId, telefono);
            if (r.count || !texto) continue;
          }
          const medio = m.image ?? m.video ?? m.document ?? m.audio ?? m.sticker;
          const fecha = new Date(m.timestamp * 1000);
          const nombre = nombres.get(quien) ?? null;
          const baja = m.button?.payload === RESPUESTA_BAJA || (["text", "button", "interactive"].includes(m.type) && pideBaja(texto));
          const r = await tx`
            insert into mensajes (id, numero_id, telefono, nombre, entra, tipo, texto, responde_a, baja, fecha, medio, archivo)
            values (${m.id}, ${numeroId}, ${telefono}, ${nombre}, true, ${m.type}, ${texto}, ${m.context?.id ?? null}, ${baja}, ${fecha}, ${medio?.id ?? null}, ${limpio(medio?.filename)})
            on conflict (id) do nothing`;
          if (r.count) await anotarEnChat(tx, { id: m.id, numero: numeroId, telefono, nombre, entra: true, fecha });
          // Un aviso repetido no vuelve a bloquear a quien una persona ya liberó.
          if (r.count && baja) bajas.push({ telefono, origen: "respuesta", detalle: `Pidió la baja al contestarle a ${n.nombre}`, nota: texto });
        }
        for (const s of leidos(estado, value.statuses)) {
          const nuevo = ESTADOS[s.status];
          if (!nuevo) continue;
          const cuando = new Date(s.timestamp * 1000);
          const e = s.errors?.[0];
          const telefono = await ponerEstado(tx, {
            id: s.id, estado: nuevo, entregado: nuevo === "entregado" ? cuando : null, leido: nuevo === "leido" ? cuando : null, codigo: e?.code ?? null,
            error: nuevo === "fallido" ? (e?.error_data?.details ?? e?.message ?? e?.title ?? "Meta no dijo por qué") : null,
          });
          if (telefono) await tocarChat(tx, numeroId, telefono);
          // Lo mandó otro sistema por el mismo número: cuenta para no escribirle dos veces en 30 días.
          if (!telefono && s.recipient_id && s.pricing?.category === "marketing" && nuevo !== "fallido") {
            await anotarEnvios(tx, [{ telefono: telefonoDe(s.recipient_id), dia: ahoraEnMexico(cuando).dia }]);
          }
        }
        await bloquear(tx, hoy, bajas);
      });
    }
  }
  return [...porRevisar];
}

export async function anotarEnvios(bd: Sql, envios: { telefono: string; dia: string }[]): Promise<void> {
  await bd`
    insert into envios_previos (telefono, dia)
    select telefono, max(dia) from jsonb_to_recordset(${bd.json(envios)}::jsonb) as x(telefono text, dia date) group by telefono
    on conflict (telefono) do update set dia = greatest(envios_previos.dia, excluded.dia)`;
}
