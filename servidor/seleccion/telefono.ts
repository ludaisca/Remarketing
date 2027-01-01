export type ProblemaTelefono = "sin_telefono" | "telefono_invalido" | "telefono_sospechoso";
export type Telefono = { telefono: string; alterno: boolean } | { problema: ProblemaTelefono };

const SECUENCIA = 7;

function esSecuencia(d: string): boolean {
  let sube = 1;
  let baja = 1;
  for (let i = 1; i < d.length; i++) {
    const paso = d.charCodeAt(i) - d.charCodeAt(i - 1);
    sube = paso === 1 ? sube + 1 : 1;
    baja = paso === -1 ? baja + 1 : 1;
    if (sube >= SECUENCIA || baja >= SECUENCIA) return true;
  }
  return false;
}

/** Solo los dígitos, sin la lada de México. */
export function sinLada(crudo: string): string {
  const d = crudo.replace(/\D/g, "");
  return d.length === 13 && d.startsWith("521") ? d.slice(3) : d.length === 12 && d.startsWith("52") ? d.slice(2) : d;
}

function revisar(crudo: string | null): { telefono: string } | { problema: ProblemaTelefono } {
  const d = sinLada(crudo ?? "");
  if (!d) return { problema: "sin_telefono" };
  if (!/^[2-9]\d{9}$/.test(d) || /(\d)\1{5}/.test(d) || esSecuencia(d)) return { problema: "telefono_invalido" };
  if (new Set(d).size <= 3) return { problema: "telefono_sospechoso" };
  return { telefono: d };
}

/** La llave de envío: diez dígitos, sin lada de país. Usa el alterno si el principal no sirve. */
export function normalizar(principal: string | null, alterno: string | null): Telefono {
  const a = revisar(principal);
  if ("telefono" in a) return { telefono: a.telefono, alterno: false };
  const b = revisar(alterno);
  if ("telefono" in b) return { telefono: b.telefono, alterno: true };
  return a.problema === "sin_telefono" ? b : a;
}
