// Qué hacer con cada respuesta de WhatsApp. Lo que no está aquí detiene el
// número: es mejor parar y que alguien mire que seguir sobre un error que no se
// conoce.

/** El teléfono no lo recibió. Los demás pueden seguir. */
const DE_LA_PERSONA = new Set([131026, 131047, 131049, 131050, 131051, 131021, 131030, 130472, 131056]);
/** Algo anda mal con la plantilla o su imagen: se deja de usar. */
const DE_LA_PLANTILLA = (c: number) => (c >= 132000 && c < 133000) || c === 131052 || c === 131053;
/** WhatsApp pide ir más despacio o está fallando. No salió nada. */
const PASAJEROS = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131057]);

export type Culpa = "persona" | "plantilla" | "espera" | "numero";
export const culpaDe = (codigo: number): Culpa =>
  (DE_LA_PERSONA.has(codigo) ? "persona" : DE_LA_PLANTILLA(codigo) ? "plantilla" : PASAJEROS.has(codigo) ? "espera" : "numero");

export const SIN_WHATSAPP = 131026;
export const NO_QUIERE_PUBLICIDAD = 131050;
