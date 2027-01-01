// Reconoce a quien pide que ya no se le escriba. Las expresiones salen de leer
// cómo lo piden de verdad: "no gracias" o "no me interesa" no es una baja, y
// "baja" a secas engaña ("Baja California", "espalda baja", "di de baja el
// equipo"). Ante la duda no se marca: la respuesta queda a la vista.

const LARGO_MAXIMO = 300;
export const RESPUESTA_BAJA = "BAJA";

const SOLA = /^(quiero (la |mi )?)?(baja|stop|alto|unsubscribe)( por favor| porfavor| gracias)?$/;
const MANDAR = "(mand(e|es|en)|envi(e|es|en|aran|ar)|escrib(a|as|an|ir)|molest(e|es|en|ar)|contact(e|es|en)|hable(n|s)?)";
const PATRONES = [
  // "den de baja mi número", "solicito mi baja", "me pueden dar de baja"
  /\b(dar|darme|den|denme|de|deme|dame|dan|damos|solicito|pido|quiero|causar)( me)?( la| mi| de)? baja\b(?! (california|el|la|los|las|un|una|de precio)\b)/,
  // "no me manden mensajes", "ya no me escriban", "favor de ya no enviar publicidad"
  // (pedir que no lo llamen no es lo mismo que pedir que no le escriban)
  new RegExp(`\\bno (me|nos) (vuelvan? a )?${MANDAR}\\b(?!.*factura)`),
  /\bno (vuelvan? a|quiero que me) (me )?(mand|envi|escrib|molest|contact|habl)/,
  /\bya no (mandar|mand(e|es|en)|enviar|envi(e|es|en)|escrib(ir|an|as)|molest(ar|e|es|en))\b/,
  /\bno molest(ar|es|en)\b/,
  /\bno envi(e|es|en) mas\b/, /\bno mand(e|es|en) mas\b/,
  /\bno (quiero|deseo) (ya |mas )?recibir\b/, /\bya no (quiero |deseo )?recibir\b/, /\bno mas mensajes\b/,
  // "deje de mandar mensaje", "dejen de molestar"
  /\bdej(a|e|en|es) de (estar )?(mand|envi|escrib|molest|insist|chinga|jod|hosti)/,
  /\bdejar de (mandar|enviar|escribir|molestar)/,
  // "podrían borrar mi número", "quitarme de su lista", "solo elimina mi contacto"
  /\b(borr|elimin|quit)(a|e|en|ar|arian)\b( por favor)? mis? (numero|contacto|telefono|registro|datos)\b/,
  /\beliminarme\b/,
  /\b(borr|elimin|quit|sac)\w*( \w+){0,2} de (su|sus|tu|tus|la|las|esta) (lista|listas|red|base|contactos|grupo|envios)\b/,
  // "te voy a bloquear", "bloquea este número"
  /(?<!no (te|los|las|la|lo) )\b(voy a|tendre que|pena de) bloquear/, /\bbloque(a|e|en) (este|mi) (numero|contacto)\b/,
];

const limpiar = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export function pideBaja(texto: string | null): boolean {
  if (!texto || texto.length > LARGO_MAXIMO) return false;
  const t = limpiar(texto);
  return SOLA.test(t) || PATRONES.some((p) => p.test(t));
}
