import type { Bd } from "../bd.js";

export interface AjustesDeEnvios {
  encendido: boolean; encendido_por: string | null; encendido_en: Date | null; hora_desde: number; hora_hasta: number; max_fallas: number; sin_nombre: string;
  /** A cuántas de cada 100 personas no se les manda, para comparar. */
  comparacion: number;
}

export const leerAjustesDeEnvios = async (bd: Bd): Promise<AjustesDeEnvios> =>
  (await bd<AjustesDeEnvios[]>`select encendido, encendido_por, encendido_en, hora_desde, hora_hasta, max_fallas, sin_nombre, comparacion from ajustes_envios`)[0]!;
