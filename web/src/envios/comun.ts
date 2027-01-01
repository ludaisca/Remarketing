import type { Segmento } from "../../../servidor/copys/revisar";
import type { Tipo } from "../api";
import type { Tono } from "../piezas";
import { ENTREGA } from "../whatsapp/comun";

export interface Ajustes { encendido: boolean; encendido_por: string | null; encendido_en: string | null; hora_desde: number; hora_hasta: number; max_fallas: number; sin_nombre: string }
export interface Cifras { mandados: number; entregados: number; leidos: number; respondieron: number; fallidos: number; bajas: number }
export interface NumeroQueEnvia extends Cifras {
  id: string; via: "meta" | "colibly"; nombre: string; telefono: string; calidad: string | null; por_dia: number; detenido: string | null; detenido_en: string | null; espera_hasta: string | null;
  tope: number; quedan: number; impide: string | null; le_tocan: number; segmentos: Tipo[]; esferas: string[];
}
export interface Siguiente {
  telefono: string; nombre: string | null; saludo: string | null; segmento: Segmento; familia: string | null; esfera: string | null; numero: string; mensaje: string; texto: string; botones: string[]; imagen: string | null;
}
export type Clave = "apagado" | "no_habil" | "fuera_de_horario" | "sin_lista" | "datos_viejos" | "sin_numeros" | "sin_mensajes" | "terminada" | "enviando";
export interface Envios {
  clave: Clave; traba: Clave | null; hoy: string; hora: number; ajustes: Ajustes; lista: { dia: string; datos_hasta: string | null; total: number } | null; pendientes: number; asignados: number; sin_cupo: number;
  faltas: { falta: "sin_numero" | "sin_mensaje"; segmento: Segmento; familia: string | null; esfera: string | null; personas: number }[];
  elegidos: number; revisados: number; dias: (Cifras & { dia: string })[]; numeros: NumeroQueEnvia[]; siguientes: Siguiente[];
}

export interface Campo { key: string; label: string; tipo: string; ejemplo: string | null }
export interface Valor { de: "nombre" | "equipo" | "texto"; texto?: string }
export interface MensajeDeEnvio {
  clave: string; via: "meta" | "colibly"; id: string; plantilla: string; usar: boolean; estorba: string | null; numeros: string[]; segmentos: Segmento[]; familia: string | null; cuerpo: string; botones: string[];
  imagen: string | null; categoria: string | null; calidad: string | null; copy: number | null; equipo: string | null; campos: Campo[]; valores: Record<string, Valor>; ejemplo: string;
  mandados: number; respondieron: number; fallidos: number;
}
export interface Mensajes { familias: string[]; numeros: { id: string; via: "meta" | "colibly"; nombre: string }[]; mensajes: MensajeDeEnvio[] }

export const CASOS = 100;
export const RESULTADO: Record<string, [string, Tono]> = { ...ENTREGA, incierto: ["Sin confirmar", "ojo"] };
export const hora = (h: number) => `${h}:00`;
export const porcentaje = (parte: number, todo: number) => (todo ? `${Math.round((parte / todo) * 100)}%` : "—");
