import type { Tono } from "../piezas";
import type { Tipo } from "../api";

export interface App {
  id: number; app_id: string; nombre: string; vence_en: string | null; verificada_en: string | null; ultimo_aviso_en: string | null; problema: string | null;
  ruta?: string; verificacion?: string;
}
export interface Numero {
  id: string; app: number; waba_id: string; waba: string | null; telefono: string; nombre: string | null; alias: string | null; segmentos: Tipo[]; estado: string | null;
  calidad: string | null; estado_nombre: string | null; limite: string | null; problema: string | null; revisado_en: string | null; ultima_respuesta: string | null;
}
export interface Conectado { apps: App[]; numeros: Numero[] }

export const nombreDe = (n: Numero) => n.alias ?? n.nombre ?? n.telefono;

export const CALIDAD: Record<string, [string, Tono]> = { GREEN: ["Calidad alta", "bien"], YELLOW: ["Calidad media", "ojo"], RED: ["Calidad baja", "mal"] };
export const ESTADO: Record<string, [string, Tono]> = {
  CONNECTED: ["Conectado", "bien"], PENDING: ["Falta activarlo", "ojo"], UNVERIFIED: ["Falta verificarlo en Meta", "ojo"], DISCONNECTED: ["Desconectado en Meta", "mal"],
  FLAGGED: ["Señalado por calidad", "ojo"], RESTRICTED: ["Restringido por Meta", "mal"], RATE_LIMITED: ["Detenido por exceso de envíos", "ojo"], BANNED: ["Bloqueado por Meta", "mal"],
};
export const NOMBRE: Record<string, string> = {
  PENDING_REVIEW: "Meta todavía revisa el nombre que se muestra.", DECLINED: "Meta rechazó el nombre que se muestra: corrígelo en el Administrador de WhatsApp.",
  EXPIRED: "Venció la revisión del nombre que se muestra: pídela otra vez en el Administrador de WhatsApp.",
};

/** "TIER_2K" → "2,000 personas al día". Es de todo el portafolio, no de cada número. */
export function limite(t: string | null): string {
  if (!t) return "—";
  if (t === "TIER_UNLIMITED") return "Sin límite";
  const [, n, mil] = /^TIER_(\d+)(K?)$/.exec(t) ?? [];
  return n ? `${new Intl.NumberFormat("es-MX").format(Number(n) * (mil ? 1000 : 1))} personas al día` : "Sin definir";
}

const TIPOS: Record<string, string> = {
  image: "Imagen", video: "Video", audio: "Audio", document: "Documento", sticker: "Sticker", location: "Ubicación", contacts: "Contacto", reaction: "Reacción", unsupported: "Mensaje que WhatsApp no comparte",
};
export const contenido = (m: { tipo: string; texto: string | null }) => (TIPOS[m.tipo] ? `${TIPOS[m.tipo]}${m.texto ? `: ${m.texto}` : ""}` : (m.texto ?? "Mensaje sin texto"));

export const ENTREGA: Record<string, [string, Tono]> = {
  aceptado: ["Aceptado por Meta", "azul"], enviado: ["Enviado", "azul"], entregado: ["Entregado", "bien"], leido: ["Leído", "bien"], fallido: ["No se entregó", "mal"],
};
