import { z } from "zod";
import type { Bd } from "../bd.js";
import { bloquear, type BloqueoNuevo } from "../seleccion/bloqueos.js";
import { sinLada } from "../seleccion/telefono.js";
import { ahoraEnMexico } from "../tiempo.js";
import { pideBaja, RESPUESTA_BAJA } from "./bajas.js";

// Los avisos que manda Meta. Cada parte se lee por separado: una que cambie de
// forma se salta y las demás se guardan.

const t = z.string().optional();
const boton = z.object({ title: t, id: t }).optional();
const conPie = z.object({ caption: t, filename: t }).optional();
const mensaje = z.object({
  id: z.string().min(1), from: t, from_user_id: t, timestamp: z.coerce.number(), type: z.string(),
  context: z.object({ id: t }).nullish(),
  text: z.object({ body: t }).optional(), button: z.object({ text: t, payload: t }).optional(),
  interactive: z.object({ button_reply: boton, list_reply: boton }).optional(),
  image: conPie, video: conPie, document: conPie, reaction: z.object({ emoji: t }).optional(),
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
const ESTADOS: Record<string, string> = { sent: "enviado", delivered: "entregado", read: "leido", played: "leido", failed: "fallido" };

const leidos = <T extends z.ZodType>(forma: T, v: unknown): z.output<T>[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const r = forma.safeParse(x);
    if (!r.success) console.warn("[avisos] parte sin reconocer:", r.error.issues[0]?.path.join("."), r.error.issues[0]?.message);
    return r.success ? [r.data] : [];
  });

// Quien escribe por WhatsApp tiene un número real aunque parezca inventado: no
// se descarta ninguno. Si alguien oculta su teléfono llega un identificador.
const telefonoDe = (crudo: string): string => (/^\+?\d+$/.test(crudo) ? sinLada(crudo) : crudo);

const limpio = (x: string | undefined) => x?.replaceAll("\u0000", "").trim().slice(0, 4096) || null;
function textoDe(m: z.output<typeof mensaje>): string | null {
  return limpio(m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m.reaction?.emoji
    ?? m.image?.caption ?? m.video?.caption ?? m.document?.caption ?? m.document?.filename);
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
          const baja = m.button?.payload === RESPUESTA_BAJA || (["text", "button", "interactive"].includes(m.type) && pideBaja(texto));
          const r = await tx`
            insert into mensajes (id, numero_id, telefono, nombre, entra, tipo, texto, responde_a, baja, fecha)
            values (${m.id}, ${numeroId}, ${telefono}, ${nombres.get(quien) ?? null}, true, ${m.type}, ${texto}, ${m.context?.id ?? null}, ${baja}, ${new Date(m.timestamp * 1000)})
            on conflict (id) do nothing`;
          // Un aviso repetido no vuelve a bloquear a quien una persona ya liberó.
          if (r.count && baja) bajas.push({ telefono, origen: "respuesta", detalle: `Pidió la baja al contestarle a ${n.nombre}`, nota: texto });
        }
        for (const s of leidos(estado, value.statuses)) {
          const nuevo = ESTADOS[s.status];
          if (!nuevo) continue;
          const cuando = new Date(s.timestamp * 1000);
          const e = s.errors?.[0];
          const error = nuevo === "fallido" ? (e?.error_data?.details ?? e?.message ?? e?.title ?? "Meta no dijo por qué") : null;
          const r = await tx`
            update mensajes set
              estado = case when array_position(${ORDEN}::text[], ${nuevo}) > coalesce(array_position(${ORDEN}::text[], estado), 0) then ${nuevo} else estado end,
              error = coalesce(${error}, error),
              entregado_en = case when ${nuevo} in ('entregado', 'leido') then least(coalesce(entregado_en, ${cuando}), ${cuando}) else entregado_en end,
              leido_en = case when ${nuevo} = 'leido' then least(coalesce(leido_en, ${cuando}), ${cuando}) else leido_en end
            where id = ${s.id} and not entra`;
          // Lo mandó otro sistema por el mismo número: cuenta para no escribirle dos veces en 30 días.
          if (!r.count && s.recipient_id && s.pricing?.category === "marketing" && nuevo !== "fallido") {
            await anotarEnvios(tx, [{ telefono: telefonoDe(s.recipient_id), dia: ahoraEnMexico(cuando).dia }]);
          }
        }
        await bloquear(tx, hoy, bajas);
      });
    }
  }
  return [...porRevisar];
}

type Sql = Parameters<typeof bloquear>[0];
export async function anotarEnvios(bd: Sql, envios: { telefono: string; dia: string }[]): Promise<void> {
  await bd`
    insert into envios_previos (telefono, dia)
    select telefono, max(dia) from jsonb_to_recordset(${bd.json(envios)}::jsonb) as x(telefono text, dia date) group by telefono
    on conflict (telefono) do update set dia = greatest(envios_previos.dia, excluded.dia)`;
}
