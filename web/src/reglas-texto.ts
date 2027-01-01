import type { Motivo } from "./api";

export const TURNOS: Record<number, string> = {
  1: "Oportunidades de prioridad 1", 2: "Clientes de prioridad 1", 3: "Leads de prioridad 1", 4: "Oportunidades de prioridad 2", 5: "Clientes de prioridad 2",
  6: "Leads de prioridad 2", 7: "Leads antiguos de prioridad 1", 8: "Leads antiguos de prioridad 2",
};

export const MOTIVOS: Record<Motivo, string> = {
  sin_telefono: "Sin teléfono", telefono_invalido: "Teléfono inválido", telefono_sospechoso: "Teléfono sospechoso", numero_inexistente: "Número equivocado o inexistente",
  no_contactar: "No contactar", no_es_del_ramo: "No es del ramo", lead_inactivo: "Lead inactivo", pedido_en_curso: "Pedido o demo en curso",
  compra_reciente: "Compró hace menos de 90 días", ya_compro: "Ya compró el equipo", no_interesa: "No le interesa",
  actividad_reciente: "Con seguimiento reciente", plantilla_reciente: "Plantilla del ejecutivo reciente", campana_reciente: "Campaña de WhatsApp reciente", envio_fallido: "WhatsApp no le entregó el mensaje", comparacion: "En el grupo de comparación", registro_reciente: "Registro o cotización reciente",
  fuera_del_plan: "Equipo fuera del plan",
};

export const GRUPOS: { titulo: string; motivos: Motivo[] }[] = [
  { titulo: "El teléfono no sirve", motivos: ["sin_telefono", "telefono_invalido", "telefono_sospechoso", "numero_inexistente"] },
  { titulo: "No se le debe escribir", motivos: ["no_contactar", "no_es_del_ramo", "lead_inactivo", "pedido_en_curso", "compra_reciente", "ya_compro", "no_interesa"] },
  { titulo: "Hay que esperar", motivos: ["actividad_reciente", "plantilla_reciente", "campana_reciente", "envio_fallido", "comparacion", "registro_reciente"] },
  { titulo: "El equipo no está en el plan", motivos: ["fuera_del_plan"] },
];

export const TIPOS = { lead: "Lead", oportunidad: "Oportunidad", cliente: "Cliente" } as const;
