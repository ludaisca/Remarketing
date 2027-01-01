export class ErrorApi extends Error {
  readonly estado: number;
  constructor(estado: number, mensaje: string) {
    super(mensaje);
    this.estado = estado;
  }
}

export const SESION_TERMINADA = "sesion-terminada";

export const api = <T>(ruta: string, opciones: { metodo?: string; cuerpo?: unknown; senal?: AbortSignal } = {}): Promise<T> =>
  pedir(ruta, {
    method: opciones.metodo ?? "GET",
    ...(opciones.cuerpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(opciones.cuerpo) }),
    ...(opciones.senal ? { signal: opciones.senal } : {}),
  });

/** Manda un archivo tal cual. */
export const subir = <T>(ruta: string, archivo: Blob, tipo = archivo.type): Promise<T> => pedir(ruta, { method: "POST", headers: { "Content-Type": tipo }, body: archivo });

async function pedir<T>(ruta: string, opciones: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${ruta}`, opciones);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ErrorApi(0, "No hay conexión con el servidor. Se volverá a intentar.");
  }
  const datos = (await r.json().catch(() => null)) as { error?: string } | null;
  if (!r.ok) {
    if (r.status === 401 && ruta !== "/sesion") window.dispatchEvent(new Event(SESION_TERMINADA));
    throw new ErrorApi(r.status, datos?.error ?? "El servidor no respondió como se esperaba.");
  }
  return datos as T;
}

export interface Conexion {
  conectada: boolean;
  token_guardado_en: string | null;
  usuario: string | null;
  rol: string | null;
  esferas: string[];
  vence_en: string | null;
  problema: string | null;
  auto_activa: boolean;
  auto_hora: number;
  auto_desde: string;
  auto_dias_notas: number;
}

export type EstadoDescarga = "pendiente" | "en_curso" | "terminada" | "con_fallas" | "fallida" | "cancelada";

export interface Descarga {
  id: number;
  origen: "manual" | "automatica";
  estado: EstadoDescarga;
  desde: string;
  hasta: string;
  notas_desde: string | null;
  creado_en: string;
  iniciado_en: string | null;
  terminado_en: string | null;
  cancelar: boolean;
  consultas: number;
  ausentes: number | null;
  error: string | null;
  tramos: number;
  listos: number;
  fallidos: number;
  contactos: number;
  cotizaciones: number;
  seguimientos: number;
  pedidos: number;
}

export interface Mes {
  contactos?: number;
  cotizaciones?: number;
  seguimientos?: number;
  pedidos?: number;
  diasNotas?: number;
  pendientes?: number;
  fallidos?: number;
}

export interface Cobertura {
  totales: { contactos: number; cotizaciones: number; seguimientos: number; pedidos: number };
  meses: Record<string, Mes>;
}

export const viva = (d: Descarga | undefined): boolean => d?.estado === "pendiente" || d?.estado === "en_curso";

export type Tipo = "lead" | "oportunidad" | "cliente";
export type Motivo =
  | "sin_telefono" | "telefono_invalido" | "telefono_sospechoso" | "numero_inexistente" | "no_contactar" | "no_es_del_ramo" | "lead_inactivo" | "pedido_en_curso"
  | "compra_reciente" | "ya_compro" | "no_interesa" | "actividad_reciente" | "plantilla_reciente" | "campana_reciente" | "envio_fallido" | "comparacion" | "registro_reciente" | "fuera_del_plan";
export interface Razon { motivo: Motivo; detalle: string; nota: string | null; libre: string | null }
export interface Registro {
  tipo: Tipo; id: string; fase: string | null; categoria: string | null; familia: string | null; prioridad: 1 | 2 | null; esfera: string | null;
  ejecutivo: string | null; dia: string | null;
}
export interface Decision { tipo: Tipo; registro: Registro; razones: Razon[]; libre: string | null; turno: number | null }

export interface Ajustes {
  por_dia: number;
  meses_ya_compro: number | null;
  meses_no_interesa: number | null;
  meses_lead_viejo: number | null;
  enfoque: string[];
}

export interface EstadoSeleccion {
  hoy: string;
  familias: string[];
  ajustes: Ajustes;
  calculo: {
    id: number; dia: string; contactos_desde: string | null; notas_desde: string | null; datos_hasta: string | null; terminado_en: string; ajustes: Ajustes;
    resumen: { contactos: number; telefonos: number; enFila: number; adelantados: number; motivos: Partial<Record<Motivo, number>>; turnos: Record<string, number> };
  } | null;
  ultimoIntento: { id: number; estado: "pendiente" | "en_curso" | "terminado" | "fallido"; avance: number; error: string | null } | null;
  descargando: boolean;
  lista: { dia: string; total: number } | null;
}
