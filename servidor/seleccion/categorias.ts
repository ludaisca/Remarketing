const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().trim();

// Por inicio del nombre: Limenka usa "ULTRASONIDOS", "ULTRASONIDOS PORTÁTILES",
// "RAYOS X", "RAYOS X FIJO", etcétera.
const PLAN = [
  { familia: "Ultrasonido", prioridad: 1, patron: /^ULTRASONIDO/ },
  { familia: "Arco en C", prioridad: 1, patron: /^ARCO EN C\b/ },
  { familia: "Tomógrafo", prioridad: 1, patron: /^TOMOGRAF/ },
  { familia: "Rayos X", prioridad: 1, patron: /^RAYOS X\b/ },
  { familia: "Mesa de operaciones", prioridad: 1, patron: /^MESA DE OPERACIONES/ },
  { familia: "Lámpara de quirófano", prioridad: 1, patron: /^LAMPARA DE QUIROFANO/ },
  { familia: "Anestesia", prioridad: 1, patron: /^ANESTESIA/ },
  { familia: "Colposcopio", prioridad: 2, patron: /^COLPOSCOPIO/ },
  { familia: "Electrocirugía", prioridad: 2, patron: /^ELECTROCIRUGIA/ },
  { familia: "Monitor de paciente", prioridad: 2, patron: /^MONITOR DE PACIENTE/ },
  { familia: "Electrocardiógrafo", prioridad: 2, patron: /^ELECTROCARDIOGRAFO/ },
] as const;

export const FAMILIAS: readonly string[] = PLAN.map((p) => p.familia);

export interface Categoria {
  categoria: string | null;
  /** Equipo del plan al que pertenece; null si no está en el plan. */
  familia: string | null;
  prioridad: 1 | 2 | null;
}

/** De varias categorías, la de mayor prioridad. */
export function mejorCategoria(categorias: readonly (string | null)[]): Categoria {
  let mejor: Categoria = { categoria: categorias[0] ?? null, familia: null, prioridad: null };
  for (const categoria of categorias) {
    if (!categoria) continue;
    const nombre = sinAcentos(categoria);
    const p = PLAN.find((x) => x.patron.test(nombre));
    if (p && (mejor.prioridad === null || p.prioridad < mejor.prioridad)) mejor = { categoria, familia: p.familia, prioridad: p.prioridad };
  }
  return mejor;
}
