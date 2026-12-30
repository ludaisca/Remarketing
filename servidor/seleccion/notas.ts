export type Clase = "sistema" | "plantilla" | "persona";
export type Senal = "no_contactar" | "numero_inexistente" | "no_es_del_ramo" | "ya_compro" | "no_interesa";

export interface Nota {
  clase: Clase;
  senal: Senal | null;
}

/** Minúsculas, sin acentos y con espacios sencillos: así se escriben todos los patrones. */
export const simplificar = (t: string | null) =>
  (t ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

const PLANTILLA = /^\W*se envio mensaje whatsapp el d/;

// Lo que Limenka escribe solo. "Seguimiento automático" como motivo no basta:
// con esa misma etiqueta guarda notas que sí escribió una persona.
const SISTEMA =
  /^(prospecto:? .*\bcreado\b|prospecto nuevo\b|el pedido\b|se reasigno|certeza de la oportunidad|cotizado con certeza|oportunidad convertida|la cotizacion \S+ se marco|la fase ha sido cambiada|nuevo pendiente asignado|se completo el pendiente "seguimiento autom)/;
const CAMBIO_DE_CAMPO = /^[\p{L} .#/()]{2,40}: ?.*->/u;

// Mensajes y conversaciones pegadas en la nota: hablan en primera persona del
// ejecutivo ("si no desea recibir mensajes...") y confundirían las señales.
const TEXTO_PEGADO = /^\W*(hola|buen|disculp|que tal|estimad|mi nombre es|doctora?\(a\)|(dra?\.?|doctora?),)|^\[/;

// Motivos de lista fija que Limenka agrega al descartar o no concretar.
const MOTIVO_FIJO = /(?:se descarto el prospecto .* por|motivo de no concretado:) ?([^·.]+)/;
const FIJOS: Record<string, Senal> = {
  "no es del ramo": "no_es_del_ramo",
  "busca estudio": "no_es_del_ramo",
  "numero incorrecto": "numero_inexistente",
  "datos incorrectos": "numero_inexistente",
  "no interesado": "no_interesa",
};

const PRONOMBRE = "(?:se |lo |la |le |los |las |les |me )*";
const BUSCAR: [Senal, RegExp, RegExp?][] = [
  [
    "no_contactar",
    new RegExp(
      [
        "\\b(me|nos) (ha |han |hubiera |haya |tiene |tienen )?bloque(o|a|an|aron|ado|ados)\\b",
        "\\bbloqueo (mis?|los|las|el) (llamadas?|msj|mensajes?|numero|contacto|whats\\w*)|\\bya bloqueo\\b",
        "\\b(demandar|denunciar)(nos|me)?\\b|\\bpor acoso\\b",
      ].join("|"),
    ),
  ],
  [
    "no_contactar",
    new RegExp(
      [
        `\\bno (quiere|quieren|desea|desean) (ya )?que (ya )?(no )?${PRONOMBRE}(vuelva\\w* a )?(contact|molest|llam|marqu|marc|escrib|insist)`,
        `\\bno (quiere|desea) ser (contactad|molestad)`,
        `\\bno ${PRONOMBRE}(vuelva\\w*|volver) a (llamar|marcar|contactar|escribir|molestar|buscar)`,
        `\\bno (se |lo |la |le |los |las )+(contacte|moleste|llame|marque|escriba)(n|mos|s)?\\b`,
        "\\bno (contactar|molestar|volver a contactar)\\b",
        "\\bdej(ar|en|emos|e) de (contactar|escribir|llamar|marcar|molestar|mandar|enviar)",
        "\\b(respondio|contesto|pidio|puso|escribio|solicito|solicita|pide)[: \"']*(la |darse de |dar de )?baja\\b",
        "\\bdar(lo|la|se) de baja\\b",
      ].join("|"),
    ),
    // Pedir que le escriban en vez de llamarle no es una baja.
    /\b(solo|mejor|prefiere|sea|unicamente) .{0,25}(mensaj|msj|whats|wsp|correo)/,
  ],
  [
    "numero_inexistente",
    /\b(numero|num|telefono|tel|celular|linea)\.?( de telefono| marcado| telefonico)?( ya| al parecer)?( es| esta)? ?(no existe|inexistente|equivocado|incorrecto|erroneo|fuera de servicio|no esta asignado|(sale )?dado de baja)|^\W*fuera de servicio\b|\bse equivoco de numero\b|\bno existe (el |este |ese )?(num|tel)/,
    /\b(whats\w*|wsp|wa|mensajes?)\b.{0,25}\bsi\b.{0,15}\b(lleg|entr|tien)/,
  ],
  [
    "no_es_del_ramo",
    /\bno (es|son|pertenece|pertenecen|se dedica|se dedican)( al| a| del| de)?( la)? (ramo|medio|giro|sector|area) ?(medic|de la salud|salud|$|[^ ]|y |se |pero |por|solo|que|ni|busca|quer)/,
    // Quien cotiza para sí o para otra persona sí puede recibir mensajes.
    /\b(creo|tal vez|quiza\w*|no se si|confirmar)\b.{0,40}\bno (es|son|pertenece|se dedica)|\bpara (el |ella )?(uso|su|sus|mi|un familiar|una? amig\w+)\b|\bregalo\b|\bpero (su|sus) (hij|espos|herman|padre|madre|jef|soci)/,
  ],
  [
    "ya_compro",
    new RegExp(
      `\\bya ${PRONOMBRE}(compro|compraron|adquirio|adquirieron|consiguio|consiguieron)\\b|\\b(compro|adquirio|consiguio)\\b.{0,40}\\b(con|en) otr[oa]\\b`,
    ),
    /\bnos (compro|compraron)\b|\bcon nosotros\b|\b(pero|aunque|aun|todavia|sigue|tambien)\b.{0,60}\b(?<!no )(interes|busca|requiere|quiere|cotiz)|\b(?<!no )(busca|buscan|van? a requerir)\b|\bqueda pendiente\b|\ben pie\b|\b(saber|confirmar|pregunt\w+|checar|verificar|validar|ver) si (ya|aun|no)\b/,
  ],
  [
    "no_interesa",
    new RegExp(
      [
        "\\bno (le |les |se )?(interesa|intereso|interesaba|interesan)\\b",
        "\\bno ((esta|estaba|estan|se encuentra|se muestra) )?((muy|tan|realmente|ya) )?interesad[oa]s?\\b(?! en (financ|credit|factur))",
        "\\bno es de su interes\\b|\\b(sin|no hay|no tiene|no muestra|perdio el) interes\\b",
        `\\bya no ${PRONOMBRE}(interesa|busca|requiere|requieren|necesita|necesitan)\\b`,
        "\\bya no (lo |la )?quieren?( nada| el| la| un| una| comprar| equipo| cotiz|[.,;]|$)",
        "\\bno (quiere|desea|va a|van a|piensa) (comprar|adquirir) (nada|el|la|un|una|ningun\\w*|equipos?)\\b",
        "\\bno desea (nada|el equipo|ningun\\w*|comprar)\\b",
        "\\bno (quiere|requiere|necesita|quieren|requieren) (nada|ningun)(?! de (credit|financ|factur))",
      ].join("|"),
    ),
    /\b(pero|aunque)\b.{0,60}\b(si |esta |le |sigue )+interes/,
  ],
];

/** Clasifica un seguimiento y detecta si dice algo que impida escribirle a la persona. */
export function leerNota(s: { motivo: string | null; observaciones: string | null }): Nota {
  const motivo = simplificar(s.motivo);
  let texto = simplificar(s.observaciones);
  const nada = { senal: null };
  if (PLANTILLA.test(motivo) || PLANTILLA.test(texto)) return { clase: "plantilla", ...nada };
  const automatico = motivo.startsWith("seguimiento autom");
  if (SISTEMA.test(texto) || motivo === "reasignado" || (automatico && (!texto || CAMBIO_DE_CAMPO.test(texto)))) {
    return { clase: "sistema", ...nada };
  }

  const fijo = MOTIVO_FIJO.exec(texto)?.[1]?.trim();
  if (fijo && FIJOS[fijo]) return { clase: "persona", senal: FIJOS[fijo] };

  // De un pendiente completado solo cuenta el resultado, no el título.
  if (texto.startsWith("se completo el pendiente")) texto = texto.slice(texto.lastIndexOf('" con:') + 6).trim();
  if (TEXTO_PEGADO.test(texto)) return { clase: "persona", ...nada };
  for (const [senal, patron, salvo] of BUSCAR) {
    if (patron.test(texto) && !salvo?.test(texto)) return { clase: "persona", senal };
  }
  return { clase: "persona", ...nada };
}
