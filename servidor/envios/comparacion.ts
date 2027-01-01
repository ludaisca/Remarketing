import { createHash } from "node:crypto";

/** Quien entra al grupo de comparación no recibe mensaje durante estos días: lo que se espera una venta. */
export const DIAS_COMPARACION = 60;

/**
 * El sorteo del grupo de comparación. Para el mismo teléfono contesta siempre
 * lo mismo, y no depende de nada que se sepa de la persona.
 */
export const sorteo = (sal: string, porcentaje: number) => (telefono: string): boolean =>
  porcentaje > 0 && (createHash("sha256").update(`${sal}:${telefono}`).digest().readUInt32BE(0) / 2 ** 32) * 100 < porcentaje;
