// Con qué nombre se saluda. En Limenka el nombre lo escribe cada ejecutivo:
// "DRA. LAURA PÉREZ", "clínica san josé", "Dr 5512345678". Saludar mal es peor
// que no usar el nombre, así que ante la duda no se usa.

const TITULOS = new Set(["dr", "dra", "drs", "doctor", "doctora", "doc", "lic", "licenciado", "licenciada", "ing", "ingeniero", "ingeniera", "mtro", "mtra", "maestro", "maestra", "mvz", "vet", "enf", "enfermera", "enfermero",
  "sr", "sra", "srta", "srita", "don", "dona", "c", "med", "tec", "tecnico", "arq", "prof", "profesor", "profesora", "psic", "odont", "cd", "qfb", "biol", "cap", "esp", "gine"]);
const EMPRESAS = /^(clinic|hospital|centro|laborator|consultori|farmaci|sanatori|unidad|grupo|medic|servici|equip|imagen|imageno|diagnostic|radiolog|veterinari|institut|fundacion|comerciali|distribuid|importador|universi|secretari|imss|issste|salud|dental|ultrasonid|rayos|sociedad|asociaci|corporativ|materni|policlinic|torre$|quirurgic|especialidad|gobiern|municipi|dif$|sapi$|srl$|cv$|sa$|health|care|group|studio|spa$|estetic|rehabilitaci|fisioterap|escuela|colegio|compras|almacen|administra|recepcion|ventas|soporte)/;
const NO_ES_NOMBRE = new Set(["sin", "no", "na", "nombre", "cliente", "prueba", "test", "usuario", "paciente", "desconocido", "anonimo", "particular", "publico", "whatsapp", "facebook", "instagram", "google", "contacto", "prospecto",
  "lead", "hola", "buenas", "buenos", "buen", "gracias", "pendiente", "nuevo", "nueva", "hermano", "hermana", "esposo", "esposa", "hijo", "hija", "asistente", "secretaria", "el", "la", "los", "las", "de", "del", "san", "santa", "y", "e", "por", "para",
  "info", "ginecologo", "ginecologa", "pediatra", "cirujano", "cirujana", "general", "interesado", "interesada", "mexico"]);

const llano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** El primer nombre, escrito como se escribe; null si no hay uno que se pueda usar. */
export function nombreCorto(completo: string | null): string | null {
  if (!completo || /[\d@]/.test(completo)) return null;
  const palabras = completo.replace(/\(.*?\)/g, " ").split(/[^\p{L}\p{M}'’]+/u).filter(Boolean);
  if (/\bcruz roja\b/.test(llano(completo)) || palabras.some((p) => EMPRESAS.test(llano(p)))) return null;
  // Se quitan los títulos del principio y las iniciales sueltas: "Dr. J. Jesús".
  while (palabras.length && (TITULOS.has(llano(palabras[0]!)) || llano(palabras[0]!).length === 1)) palabras.shift();
  const primero = palabras[0];
  if (!primero) return null;
  const p = llano(primero);
  if (["ma", "mar"].includes(p) && palabras.length > 1) return "María";
  if (NO_ES_NOMBRE.has(p) || p.length < 3 || p.length > 14 || !/[aeiouy]/.test(p) || /(.)\1\1/.test(p)) return null;
  const minusculas = primero.toLocaleLowerCase("es-MX");
  return minusculas.charAt(0).toLocaleUpperCase("es-MX") + minusculas.slice(1);
}

/** Cómo se dice cada equipo del plan dentro de una frase. */
const EQUIPO: Record<string, string> = {
  Ultrasonido: "ultrasonido", "Arco en C": "arco en C", Tomógrafo: "tomógrafo", "Rayos X": "equipo de rayos X", "Mesa de operaciones": "mesa de operaciones", "Lámpara de quirófano": "lámpara de quirófano",
  Anestesia: "máquina de anestesia", Colposcopio: "colposcopio", Electrocirugía: "equipo de electrocirugía", "Monitor de paciente": "monitor de paciente", Electrocardiógrafo: "electrocardiógrafo",
};
export const equipoEnFrase = (familia: string | null): string => EQUIPO[familia ?? ""] ?? "equipo médico";
