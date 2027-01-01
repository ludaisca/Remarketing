// Todas las fechas de negocio son de la Ciudad de México, igual que las que
// interpreta el endpoint. El contenedor corre en UTC, así que nunca se usa la
// zona del proceso.
export const ZONA = "America/Mexico_City";

const FORMATO = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});

export function ahoraEnMexico(instante: Date = new Date()): { dia: string; hora: number } {
  const p = Object.fromEntries(FORMATO.formatToParts(instante).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour) };
}

export function sumarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function finDeMes(dia: string): string {
  const [a, m] = dia.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
}

export function esDia(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const d = new Date(`${texto}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === texto;
}

// Los días de descanso de la Ley Federal del Trabajo. El 1 de octubre solo
// cuenta cuando cambia el gobierno.
function esFestivo(dia: string): boolean {
  const [a, m, d] = dia.split("-").map(Number) as [number, number, number];
  const lunes = new Date(`${dia}T00:00:00Z`).getUTCDay() === 1;
  const vez = Math.ceil(d / 7);
  return ["01-01", "05-01", "09-16", "12-25"].includes(dia.slice(5)) || (m === 10 && d === 1 && a % 6 === 2)
    || (lunes && ((m === 2 && vez === 1) || (m === 3 && vez === 3) || (m === 11 && vez === 3)));
}

/** El mismo día si se trabaja; si no, el siguiente que no es sábado, domingo ni festivo oficial. */
export function diaHabil(dia: string): string {
  let d = dia;
  while ([0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay()) || esFestivo(d)) d = sumarDias(d, 1);
  return d;
}
