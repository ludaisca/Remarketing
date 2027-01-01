// Comprobaciones que no dependen de la IA: se hacen cada vez que se lee un
// copy, así que un precio que cambia o una promoción que vence se nota sola.

export const SEGMENTOS = ["lead", "cotizado", "negociacion", "cliente"] as const;
export const ENFOQUES = ["precio", "uso", "pregunta"] as const;
export type Segmento = (typeof SEGMENTOS)[number];
export type Enfoque = (typeof ENFOQUES)[number];

/** Va al pie de todos los mensajes y no se puede quitar. */
export const PIE = "Responde BAJA y no te escribimos más";
export const VARIABLE = "{{nombre}}";
export const MAX_CUERPO = 1024;
export const MAX_BOTON = 25;
const COMODO = 600;
const MINIMO = 40;
const DIAS_DE_AVISO = 5;

export interface Hallazgo { grave: boolean; texto: string }
export interface Equipo {
  nombre: string; familia: string | null; moneda: string; precio: number | null; promo_precio: number | null; promo_texto: string | null; promo_hasta: string | null;
  se_puede_decir: string; no_decir: string; activo: boolean;
}
/** `precio` es el que se ve en la imagen, si lleva una con precio. */
export interface Texto { cuerpo: string; botones: string[]; precio?: number | null }

const llano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const dinero = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
export const enDinero = (n: number, moneda: string) => `$${dinero.format(n)} ${moneda}`;
export const promocionVigente = (e: Equipo, hoy: string): boolean => e.promo_hasta !== null && e.promo_hasta >= hoy;

/** Por qué ya no vale el precio que muestra una imagen; null si vale o no muestra ninguno. */
export function precioDeImagen(precio: number | null | undefined, e: Equipo, hoy: string): string | null {
  if (precio === null || precio === undefined || precio === e.precio) return null;
  if (precio === e.promo_precio) return promocionVigente(e, hoy) ? null : "La imagen muestra una promoción que ya venció.";
  return `La imagen muestra ${enDinero(precio, e.moneda)} y ese ya no es el precio.`;
}

const N = String.raw`\d[\d,.]*\d|\d`;
const MONTOS = new RegExp(String.raw`\$\s*(?<a>${N})(?<am>\s*mil\b)?|(?<b>${N})(?<bm>\s*mil)?\s*(?:pesos|mxn|usd|dolares|dlls)\b|(?<c>\d{1,3}(?:,\d{3})+)|(?<d>${N})(?<dm>\s*mil)\b`, "g");

/** Todas las cantidades de dinero de un texto: "$189,900", "189 mil pesos", "9,500 USD". */
export function montos(texto: string): number[] {
  return [...llano(texto).matchAll(MONTOS)].map((m) => {
    const g = m.groups!;
    const crudo = (g.a ?? g.b ?? g.c ?? g.d)!;
    const n = Number(/^\d{1,3}(\.\d{3})+$/.test(crudo) ? crudo.replaceAll(".", "") : crudo.replaceAll(",", ""));
    return g.am || g.bm || g.dm ? n * 1000 : n;
  });
}
const porcentajes = (t: string) => [...t.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|por ciento)/g)].map((m) => Number(m[1]));

// Lo que suena a compromiso de la empresa: solo se dice si está en el equipo.
// «¿Se la envío?» es el verbo, no una promesa.
const PROMESAS: [RegExp, string][] = [
  [/\bgratis\b|\bsin costo\b|\bde regalo\b|\bregalamos\b/, "algo gratis"], [/\bmeses sin intereses\b|\bmsi\b/, "meses sin intereses"], [/\bfinanciamiento\b|\bcredito\b|\benganche\b/, "financiamiento"],
  [/\bgarantia\b/, "garantía"], [/(?<!\b(?:se|te|les?|l[ao]s?|yo) )\benvio\b|\bentrega\b/, "envío o entrega"], [/\binstalacion\b/, "instalación"], [/\bcapacitacion\b/, "capacitación"],
  [/\bcofepris\b|\bregistro sanitario\b|\bcertificad/, "un registro o certificado"], [/\bultimas? (piezas?|unidades?|equipos?)\b|\bpocas piezas\b|\bhasta agotar\b/, "que quedan pocas piezas"],
];

/** Los precios, promociones y promesas de un texto que no coinciden con los datos del equipo. */
export function afirmaciones(texto: string, e: Equipo, hoy: string): Hallazgo[] {
  const h: Hallazgo[] = [];
  const grave = (motivo: string) => h.push({ grave: true, texto: motivo });
  const detalle = (motivo: string) => h.push({ grave: false, texto: motivo });
  const plano = llano(texto);
  const vigente = promocionVigente(e, hoy);
  const datos = [e.se_puede_decir, vigente ? (e.promo_texto ?? "") : ""].join("\n");
  const validos = new Set([e.precio, vigente ? e.promo_precio : null, ...montos(datos)].filter((n) => n !== null));
  const dichos = montos(texto);
  for (const m of new Set(dichos)) {
    if (validos.has(m)) continue;
    const esPromo = m === e.promo_precio;
    grave(esPromo ? `$${dinero.format(m)} era el precio de una promoción que venció.` : `$${dinero.format(m)} no es un precio de ${e.nombre}${e.precio === null ? ", que no tiene precio guardado" : ""}.`);
  }
  if (dichos.length && e.moneda === "USD" && !/\busd\b|dolar|dlls/.test(plano)) grave("El precio es en dólares y el mensaje no lo dice.");
  if (vigente && e.precio !== null && dichos.includes(e.precio) && e.promo_precio !== null && !dichos.includes(e.promo_precio)) detalle(`Dice el precio de lista y hoy hay promoción en ${enDinero(e.promo_precio, e.moneda)}.`);
  const rebaja = vigente && e.precio && e.promo_precio ? Math.round((1 - e.promo_precio / e.precio) * 100) : null;
  const conocidos = new Set([rebaja, ...porcentajes(llano(datos))]);
  for (const p of new Set(porcentajes(plano))) if (!conocidos.has(p)) grave(`${p} % no aparece en los datos de ${e.nombre}.`);
  if (/\bpromocion|\bdescuento|\boferta|\brebaja|\bprecio especial/.test(plano) && !vigente) grave(e.promo_hasta ? "Habla de una promoción que ya venció." : `Habla de una promoción y ${e.nombre} no tiene.`);
  else if (vigente && (dichos.includes(e.promo_precio ?? -1) || /\bpromocion|\bdescuento|\boferta/.test(plano))) {
    const quedan = Math.round((Date.parse(e.promo_hasta!) - Date.parse(hoy)) / 86_400_000);
    if (quedan <= DIAS_DE_AVISO) detalle(quedan === 0 ? "La promoción vence hoy." : `La promoción vence en ${quedan} ${quedan === 1 ? "día" : "días"}, y Meta puede tardar uno en revisar.`);
  }
  const respaldo = llano(datos);
  for (const [patron, nombre] of PROMESAS) if (patron.test(plano) && !patron.test(respaldo)) grave(`Promete ${nombre} y no está en lo que se puede decir de ${e.nombre}.`);
  return h;
}

export function revisar(t: Texto, e: Equipo, hoy: string): Hallazgo[] {
  const h: Hallazgo[] = [];
  const grave = (texto: string) => h.push({ grave: true, texto });
  const detalle = (texto: string) => h.push({ grave: false, texto });
  const cuerpo = t.cuerpo.trim();
  const plano = llano(cuerpo);

  if (!e.activo) grave(`${e.nombre} está desactivado en Equipos.`);
  if (cuerpo.length < MINIMO) grave("El mensaje es demasiado corto: Meta suele rechazarlos.");
  if (cuerpo.length > MAX_CUERPO) grave(`Meta acepta hasta ${MAX_CUERPO} caracteres y lleva ${cuerpo.length}.`);
  else if (cuerpo.length > COMODO) detalle("Es largo: en el teléfono queda cortado con «Leer más».");

  const veces = cuerpo.split(VARIABLE).length - 1;
  if (/[{}]/.test(cuerpo.replaceAll(VARIABLE, ""))) grave(`Solo se puede usar ${VARIABLE}, escrito así.`);
  if (veces > 1) grave("Usa el nombre una sola vez.");
  if (cuerpo.startsWith(VARIABLE) || cuerpo.endsWith(VARIABLE)) grave("Meta no acepta que el mensaje empiece o termine con el nombre: pon un «Hola» antes.");
  if (/\n{3,}/.test(cuerpo)) grave("Hay más de un renglón vacío seguido: Meta lo rechaza.");
  if (/https?:\/\/|www\.|wa\.me|\b[a-z0-9-]+\.(com|mx|net|org)\b/.test(plano)) grave("Lleva una liga. Quítala: el equipo responde en el mismo chat.");
  if (/\d(?:[\s-]?\d){9,}/.test(cuerpo)) grave("Parece llevar un teléfono. Quítalo: la persona contesta en el mismo chat.");

  h.push(...afirmaciones(cuerpo, e, hoy));
  const deImagen = precioDeImagen(t.precio, e, hoy);
  if (deImagen) grave(deImagen);

  // Botones
  const botones = t.botones.map((b) => b.trim());
  if (botones.length < 1 || botones.length > 3) grave("Lleva de uno a tres botones.");
  for (const b of botones) {
    if (!b) grave("Hay un botón sin texto.");
    else if (b.length > MAX_BOTON) grave(`El botón «${b}» pasa de ${MAX_BOTON} caracteres.`);
    if (/[{}\n]|\p{Extended_Pictographic}/u.test(b)) grave(`El botón «${b}» no puede llevar emojis, variables ni saltos de línea.`);
    if (/^(si|no|ok|info|informacion|mas informacion|quiero informacion|me interesa|ver mas)$/.test(llano(b))) detalle(`El botón «${b}» no dice de qué equipo se habla. Quien responde solo ve ese texto.`);
  }
  if (new Set(botones.map(llano)).size < botones.length) grave("Hay dos botones iguales.");

  const senas = [...new Set(llano(`${e.nombre} ${e.familia ?? ""}`).split(/[^a-z0-9]+/).filter((p) => p.length >= 4 || /\d/.test(p)))];
  if (!senas.some((s) => plano.includes(s))) detalle("El mensaje no nombra el equipo.");
  const letras = cuerpo.replace(/[^\p{L}]/gu, "");
  if (letras.length > 40 && letras.replace(/[^\p{Lu}]/gu, "").length / letras.length > 0.3) detalle("Hay demasiadas mayúsculas.");
  return h;
}
