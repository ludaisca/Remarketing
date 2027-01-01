import { SIN_WHATSAPP } from "../envios/codigos.js";
import { DIAS_COMPARACION } from "../envios/comparacion.js";
import { sumarDias } from "../tiempo.js";
import { type Categoria, mejorCategoria } from "./categorias.js";
import { leerNota, type Senal, simplificar } from "./notas.js";
import type { ProblemaTelefono } from "./telefono.js";

// Las reglas de la metodología, sin base de datos ni reloj: reciben todo lo
// que se sabe de un teléfono y el día, y devuelven la decisión con su porqué.
// Todas las fechas son días de la Ciudad de México ("AAAA-MM-DD").

export type Tipo = "lead" | "oportunidad" | "cliente";

export const MOTIVOS = {
  sin_telefono: "telefono", telefono_invalido: "telefono", telefono_sospechoso: "telefono",
  numero_inexistente: "telefono",
  no_contactar: "exclusion", no_es_del_ramo: "exclusion", lead_inactivo: "exclusion",
  pedido_en_curso: "exclusion", compra_reciente: "exclusion", ya_compro: "exclusion", no_interesa: "exclusion",
  actividad_reciente: "plazo", plantilla_reciente: "plazo", campana_reciente: "plazo", envio_fallido: "plazo", comparacion: "plazo", registro_reciente: "plazo",
  fuera_del_plan: "plan",
} as const;
export type Motivo = keyof typeof MOTIVOS;

export interface Ajustes {
  /** Meses que se respeta la nota. null = siempre; 0 = no se toma en cuenta. */
  mesesYaCompro: number | null;
  mesesNoInteresa: number | null;
  /** Leads con más de estos meses van al final de la fila. null = orden de la metodología. */
  mesesLeadViejo: number | null;
}

export interface Contacto {
  id: string; nombre: string | null; es_cliente: boolean; fase: string | null; categoria: string | null; perfil: string | null;
  dia: string | null; esfera: string | null; ejecutivo: string | null;
}
export interface Cotizacion {
  id: string; contacto_id: string; folio: string | null; fase: string | null; categorias: string[]; cerrada: boolean; descartada: boolean; estado: string | null;
  dia: string | null; esfera: string | null; ejecutivo: string | null;
}
export interface Pedido {
  id: string; contacto_id: string; folio: string | null; estatus: string | null; estatus_salida: string | null; es_demo: boolean; categorias: string[];
  dia: string | null; dia_aprobado: string | null; esfera: string | null; ejecutivo: string | null;
}
export interface Seguimiento { dia: string | null; canal: string | null; motivo: string | null; observaciones: string | null }

/**
 * Marca de No contactar guardada en la app: es permanente aunque la nota ya no
 * exista. Si una persona la quitó, solo cuentan las notas posteriores.
 */
export interface Bloqueo { activo: boolean; detalle: string; nota: string | null; dia: string }

export interface Expediente {
  problema: ProblemaTelefono | null;
  bloqueo: Bloqueo | null;
  /** Día del último mensaje de campaña que recibió. */
  campana: string | null;
  /** El último mensaje de campaña, si WhatsApp no lo entregó. */
  fallo?: { dia: string; codigo: number | null } | null;
  /** Día en que entró al grupo de comparación. */
  comparacion?: string | null;
  /** La última vez que escribió a uno de nuestros números, o que una persona le contestó desde ahí. */
  chat?: { dia: string; entra: boolean } | null;
  contactos: Contacto[]; cotizaciones: Cotizacion[]; pedidos: Pedido[]; seguimientos: Seguimiento[];
}

export interface Razon {
  motivo: Motivo;
  detalle: string;
  /** Texto del seguimiento que la causó. */
  nota: string | null;
  /** Primer día en que deja de aplicar; null si no caduca. */
  libre: string | null;
}

/** El registro que representa al teléfono: define la categoría, la esfera y el mensaje. */
export interface Registro extends Categoria {
  tipo: Tipo; id: string; contacto_id: string; fase: string | null;
  esfera: string | null; ejecutivo: string | null; dia: string | null;
}

export interface Decision {
  tipo: Tipo;
  registro: Registro;
  /** Vacío si puede recibir el mensaje. La primera es la principal. */
  razones: Razon[];
  libre: string | null;
  turno: number | null;
}

const DIAS_PLANTILLA = 15;
export const DIAS_CAMPANA = 30;
const DIAS_FALLO = 7;
const DIAS_PLAZO: Record<Tipo, number> = { lead: 30, oportunidad: 30, cliente: 90 };
const DIAS_COMPRA = 90;
const DIAS_PEDIDO_VIGENTE = 365;
const DIAS_MES = 30;

const EN_CURSO = new Set([
  "en ruta", "importacion", "embarque", "apartado con stock", "por surtir", "proceso de compra", "proceso de compra / importacion", "pedido nuevo",
  "levantamiento", "parcialmente surtido", "anticipo", "surtido", "en piso",
]);
const ANULADO = new Set(["cancelado", "rechazado"]);
const SIN_VENTA = new Set(["cancelado", "devolucion total"]);

const entre = (dia: string, hoy: string) => Math.round((Date.parse(hoy) - Date.parse(dia)) / 86_400_000);
const hace = (n: number) => (n <= 0 ? "hoy" : n === 1 ? "ayer" : `hace ${n} días`);
const ultimo = (dias: (string | null)[]) => dias.reduce<string | null>((a, d) => (d && (!a || d > a) ? d : a), null);

const abierta = (q: Cotizacion) =>
  !q.cerrada && !q.descartada && (q.estado ?? "no_asignado") === "no_asignado" && !["no concretado", "vendido", "cierre"].includes(simplificar(q.fase));
const vigente = (p: Pedido) => !ANULADO.has(simplificar(p.estatus)) && !SIN_VENTA.has(simplificar(p.estatus_salida));

export const TEXTO_SENAL: Record<Senal, string> = {
  no_contactar: "Pidió no ser contactado o bloqueó al ejecutivo",
  numero_inexistente: "El número está mal, no existe o es de otra persona",
  no_es_del_ramo: "No es del ramo",
  ya_compro: "Dijo que ya compró el equipo",
  no_interesa: "Dijo que no le interesa",
};

const TEXTO_TELEFONO: Record<ProblemaTelefono, string> = {
  sin_telefono: "No tiene teléfono",
  telefono_invalido: "Su teléfono no es un número de México de 10 dígitos",
  telefono_sospechoso: "Su teléfono parece inventado: tiene 3 dígitos distintos o menos",
};

export function decidir(x: Expediente, hoy: string, ajustes: Ajustes): Decision {
  const reales = x.pedidos.filter((p) => simplificar(p.estatus) === "aprobado" && !p.es_demo && vigente(p));
  const abiertas = x.cotizaciones.filter(abierta);
  const tipo: Tipo = reales.length || x.contactos.some((c) => c.es_cliente) ? "cliente" : abiertas.length ? "oportunidad" : "lead";
  const plazo = DIAS_PLAZO[tipo];

  const razones: Razon[] = [];
  const poner = (motivo: Motivo, detalle: string, libre: string | null = null, nota: string | null = null) => {
    if (!razones.some((r) => r.motivo === motivo)) razones.push({ motivo, detalle, libre, nota });
  };

  // Se leen de la más reciente a la más antigua.
  const notas = x.seguimientos
    .filter((s): s is Seguimiento & { dia: string } => s.dia !== null)
    .sort((a, b) => (a.dia < b.dia ? 1 : a.dia > b.dia ? -1 : 0))
    .map((s) => ({ ...s, ...leerNota(s), texto: (s.observaciones?.trim() || s.motivo) ?? null }));
  const ultimaCotizacion = ultimo(x.cotizaciones.map((q) => q.dia));
  const ultimoRegistro = ultimo([ultimaCotizacion, ...x.contactos.map((c) => c.dia)]);

  // Una negativa deja de contar si después la persona volvió a cotizar o a
  // registrarse. Pedir que no se le contacte no caduca nunca.
  const senal = (cual: Senal, despuesDe: string | null, meses: number | null = null) => {
    if (meses === 0) return;
    const n = notas.find((x) => x.senal === cual && (!despuesDe || x.dia >= despuesDe));
    if (!n) return;
    const libre = meses === null ? null : sumarDias(n.dia, meses * DIAS_MES);
    if (libre && libre <= hoy) return;
    poner(cual, `${TEXTO_SENAL[cual]}, nota de ${hace(entre(n.dia, hoy))}`, libre, n.texto);
  };

  // --- Exclusiones, de la más definitiva a la más pasajera ---
  if (x.problema) poner(x.problema, TEXTO_TELEFONO[x.problema]);
  senal("no_contactar", x.bloqueo && !x.bloqueo.activo ? sumarDias(x.bloqueo.dia, 1) : null);
  if (x.bloqueo?.activo) poner("no_contactar", x.bloqueo.detalle, null, x.bloqueo.nota);
  senal("numero_inexistente", ultimaCotizacion);
  if (x.fallo?.codigo === SIN_WHATSAPP && (!ultimaCotizacion || x.fallo.dia >= ultimaCotizacion)) {
    poner("numero_inexistente", `WhatsApp dice que ese teléfono no puede recibir mensajes, envío de ${hace(entre(x.fallo.dia, hoy))}`);
  }
  if (x.contactos.some((c) => simplificar(c.fase) === "numero equivocado")) poner("numero_inexistente", "La fase del contacto es Número equivocado");
  // El perfil no médico que cotiza o compra para sí o para otra persona no se excluye.
  if (tipo === "lead" && x.contactos.some((c) => simplificar(c.perfil) === "no es del ramo")) poner("no_es_del_ramo", "Su perfil en Limenka es No es del ramo");
  senal("no_es_del_ramo", ultimaCotizacion);
  if (tipo === "lead" && x.contactos.some((c) => simplificar(c.fase) === "inactivo")) poner("lead_inactivo", "Está en fase Inactivo");

  for (const p of x.pedidos) {
    if (!vigente(p) || !p.dia) continue;
    const salida = simplificar(p.estatus_salida);
    const edad = entre(p.dia, hoy);
    const nombre = p.es_demo ? "Demo" : "Pedido";
    if (EN_CURSO.has(salida) && edad <= DIAS_PEDIDO_VIGENTE) {
      poner("pedido_en_curso", `${nombre} ${p.folio ?? ""} en curso: ${p.estatus_salida ?? p.estatus}`.replace(/ +/g, " "));
    }
    const dia = p.es_demo ? p.dia : simplificar(p.estatus) === "aprobado" ? (p.dia_aprobado ?? p.dia) : null;
    if (dia && entre(dia, hoy) < DIAS_COMPRA) {
      poner("compra_reciente", `${p.es_demo ? "Tuvo una demo" : "Compró"} ${hace(entre(dia, hoy))}`, sumarDias(dia, DIAS_COMPRA));
    }
  }
  senal("ya_compro", ultimoRegistro, ajustes.mesesYaCompro);
  senal("no_interesa", ultimoRegistro, ajustes.mesesNoInteresa);

  // --- Plazos ---
  const persona = notas.find((n) => n.clase === "persona");
  if (x.chat && entre(x.chat.dia, hoy) < plazo && (!persona || x.chat.dia >= persona.dia)) {
    poner("actividad_reciente", `${x.chat.entra ? "Escribió por WhatsApp" : "Se le contestó por WhatsApp"} ${hace(entre(x.chat.dia, hoy))}; se esperan ${plazo} días`, sumarDias(x.chat.dia, plazo));
  }
  if (persona && entre(persona.dia, hoy) < plazo) {
    poner("actividad_reciente", `${persona.canal ?? "Nota"} de una persona ${hace(entre(persona.dia, hoy))}; se esperan ${plazo} días`, sumarDias(persona.dia, plazo), persona.texto);
  }
  const plantilla = notas.find((n) => n.clase === "plantilla");
  if (plantilla && entre(plantilla.dia, hoy) < DIAS_PLANTILLA) {
    poner("plantilla_reciente", `El ejecutivo le envió una plantilla ${hace(entre(plantilla.dia, hoy))}; se esperan ${DIAS_PLANTILLA} días`, sumarDias(plantilla.dia, DIAS_PLANTILLA), plantilla.texto);
  }
  if (x.campana && entre(x.campana, hoy) < DIAS_CAMPANA) {
    poner("campana_reciente", `Recibió un mensaje de campaña ${hace(entre(x.campana, hoy))}; se esperan ${DIAS_CAMPANA} días`, sumarDias(x.campana, DIAS_CAMPANA));
  }
  if (x.fallo && x.fallo.codigo !== SIN_WHATSAPP && entre(x.fallo.dia, hoy) < DIAS_FALLO) {
    poner("envio_fallido", `WhatsApp no le entregó el mensaje de ${hace(entre(x.fallo.dia, hoy))}; se esperan ${DIAS_FALLO} días`, sumarDias(x.fallo.dia, DIAS_FALLO));
  }
  if (x.comparacion && entre(x.comparacion, hoy) < DIAS_COMPARACION) {
    poner("comparacion", `Está en el grupo de comparación desde ${hace(entre(x.comparacion, hoy))}; no se le escribe durante ${DIAS_COMPARACION} días`, sumarDias(x.comparacion, DIAS_COMPARACION));
  }
  if (ultimoRegistro) {
    const espera = persona ? DIAS_PLAZO.lead : plazo;
    if (entre(ultimoRegistro, hoy) < espera) {
      poner("registro_reciente", `${ultimoRegistro === ultimaCotizacion ? "Cotizó" : "Se registró"} ${hace(entre(ultimoRegistro, hoy))}; se esperan ${espera} días`, sumarDias(ultimoRegistro, espera));
    }
  }

  // --- Registro que representa al teléfono: fase, prioridad y el más reciente ---
  const candidatos: { orden: number; registro: Registro }[] = [
    ...abiertas.map((q) => ({
      orden: { negociacion: 0, "decision en proceso": 1 }[simplificar(q.fase)] ?? 2,
      registro: { tipo: "oportunidad" as const, id: q.id, contacto_id: q.contacto_id, fase: q.fase, ...mejorCategoria(q.categorias), esfera: q.esfera, ejecutivo: q.ejecutivo, dia: q.dia },
    })),
    ...reales.map((p) => ({
      orden: 3,
      registro: { tipo: "cliente" as const, id: p.id, contacto_id: p.contacto_id, fase: "cliente", ...mejorCategoria(p.categorias), esfera: p.esfera, ejecutivo: p.ejecutivo, dia: p.dia },
    })),
    ...x.contactos.map((c) => ({
      orden: c.es_cliente ? 3 : 4,
      registro: { tipo: c.es_cliente ? ("cliente" as const) : ("lead" as const), id: c.id, contacto_id: c.id, fase: c.fase, ...mejorCategoria([c.categoria]), esfera: c.esfera, ejecutivo: c.ejecutivo, dia: c.dia },
    })),
  ];
  candidatos.sort((a, b) =>
    a.orden - b.orden
    || (a.registro.prioridad ?? 9) - (b.registro.prioridad ?? 9)
    || (b.registro.dia ?? "").localeCompare(a.registro.dia ?? "")
    || a.registro.id.localeCompare(b.registro.id));
  const registro = candidatos[0]!.registro;
  if (registro.prioridad === null) {
    poner("fuera_del_plan", registro.categoria ? `Su categoría, ${registro.categoria.toLowerCase()}, no está en el plan` : "No tiene categoría de equipo");
  }

  const permanente = razones.some((r) => r.libre === null);
  return {
    tipo, registro, razones,
    libre: permanente ? null : ultimo(razones.map((r) => r.libre)),
    turno: razones.length ? null : turnoDe(registro, hoy, ajustes),
  };
}

/**
 * 1 a 3: oportunidades, clientes y leads de prioridad 1. 4 a 6: lo mismo en
 * prioridad 2. 7 y 8: leads viejos, solo si se eligió mandarlos al final.
 */
export function turnoDe(r: Registro, hoy: string, ajustes: Ajustes): number {
  const p2 = r.prioridad === 2;
  if (r.tipo === "lead" && ajustes.mesesLeadViejo !== null && r.dia && entre(r.dia, hoy) > ajustes.mesesLeadViejo * DIAS_MES) return p2 ? 8 : 7;
  return { oportunidad: 1, cliente: 2, lead: 3 }[r.tipo] + (p2 ? 3 : 0);
}
