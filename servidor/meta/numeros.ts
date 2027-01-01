import type { Bd } from "../bd.js";
import type { Cifrado } from "../cifrado.js";
import { type ClienteMeta, leer, MetaRechazo } from "./cliente.js";

const { objeto, texto } = leer;
const PERMISOS = ["whatsapp_business_management", "whatsapp_business_messaging"] as const;

export interface App { id: number; app_id: string; secreto: string; token: string }

export async function abrirApp(bd: Bd, cifrado: Cifrado, id: number): Promise<App | null> {
  const [a] = await bd<{ app_id: string; secreto_cifrado: string; token_cifrado: string }[]>`select app_id, secreto_cifrado, token_cifrado from meta_apps where id = ${id}`;
  return a ? { id, app_id: a.app_id, secreto: cifrado.descifrar(a.secreto_cifrado), token: cifrado.descifrar(a.token_cifrado) } : null;
}

export interface TokenRevisado { nombre: string; vence: Date | null; wabas: string[] }

/** Comprueba de una vez que el identificador, el secreto y el token son de la misma App y que alcanzan para lo que hace falta. */
export async function revisarToken(meta: ClienteMeta, a: { appId: string; secreto: string; token: string }): Promise<TokenRevisado> {
  let d: Record<string, unknown>;
  try {
    d = objeto((await meta.pedir("GET", "debug_token", { token: `${a.appId}|${a.secreto}`, consulta: { input_token: a.token } })).data);
  } catch (error) {
    if (error instanceof MetaRechazo) throw new MetaRechazo("Meta no reconoce ese identificador de la App con esa clave secreta. Cópialos otra vez de Configuración de la app, Básica.", error.codigo);
    throw error;
  }
  if (d.is_valid !== true) throw new MetaRechazo("Meta dice que el token no es válido: está incompleto, venció o fue revocado.", 190);
  if (String(d.app_id) !== a.appId) throw new MetaRechazo("Ese token es de otra App de Meta. Genera uno eligiendo esta App.", 190);
  const alcances = Array.isArray(d.scopes) ? d.scopes : [];
  const faltan = PERMISOS.filter((p) => !alcances.includes(p));
  if (faltan.length) throw new MetaRechazo(`Al token le falta permiso: ${faltan.join(" y ")}. Genera otro marcando los dos permisos de WhatsApp.`, 200);
  const granular = (Array.isArray(d.granular_scopes) ? d.granular_scopes : []).map(objeto).find((g) => g.scope === PERMISOS[0]);
  return {
    nombre: texto(d.application) ?? "App de Meta",
    vence: typeof d.expires_at === "number" && d.expires_at > 0 ? new Date(d.expires_at * 1000) : null,
    wabas: Array.isArray(granular?.target_ids) ? granular.target_ids.map(String) : [],
  };
}

const CAMPOS = "id,display_phone_number,verified_name,quality_rating,status,name_status";
export interface NumeroDeMeta { id: string; telefono: string; nombre: string | null; calidad: string | null; estado: string | null; estado_nombre: string | null }

const deMeta = (n: Record<string, unknown>): NumeroDeMeta => ({
  id: String(n.id), telefono: texto(n.display_phone_number) ?? "", nombre: texto(n.verified_name), calidad: texto(n.quality_rating), estado: texto(n.status),
  estado_nombre: texto(n.name_status),
});

export const numerosDe = async (meta: ClienteMeta, token: string, waba: string): Promise<NumeroDeMeta[]> =>
  (await meta.lista(`${waba}/phone_numbers`, { token, consulta: { fields: CAMPOS } })).map(deMeta);

export async function cuentaDe(meta: ClienteMeta, a: App, waba: string): Promise<{ id: string; nombre: string | null; otrasApps: string[]; suscrita: boolean; numeros: NumeroDeMeta[] }> {
  const [cuenta, numeros, apps] = await Promise.all([
    meta.pedir("GET", waba, { token: a.token, consulta: { fields: "id,name" } }),
    numerosDe(meta, a.token, waba),
    meta.lista(`${waba}/subscribed_apps`, { token: a.token }),
  ]);
  const suscritas = apps.map((x) => objeto(x.whatsapp_business_api_data));
  return {
    id: waba, nombre: texto(cuenta.name), numeros, suscrita: suscritas.some((x) => String(x.id) === a.app_id),
    otrasApps: suscritas.filter((x) => String(x.id) !== a.app_id).map((x) => texto(x.name) ?? String(x.id)),
  };
}

/** Lee de Meta cómo está el número y lo guarda. */
export async function revisarNumero(o: { bd: Bd; meta: ClienteMeta }, token: string, id: string): Promise<void> {
  const n = deMeta(await o.meta.pedir("GET", id, { token, consulta: { fields: CAMPOS } }));
  // Aparte: si Meta cambia este campo, lo demás se sigue leyendo.
  const limite = await o.meta.pedir("GET", id, { token, consulta: { fields: "whatsapp_business_manager_messaging_limit" } }).then(
    (r) => texto(r.whatsapp_business_manager_messaging_limit), (e: unknown) => {
      if (e instanceof MetaRechazo) return null;
      throw e;
    });
  await o.bd`
    update numeros set telefono = ${n.telefono}, nombre = ${n.nombre}, calidad = ${n.calidad}, estado = ${n.estado}, estado_nombre = ${n.estado_nombre},
      limite = coalesce(${limite}, limite), revisado_en = now(), problema = null where id = ${id}`;
}
