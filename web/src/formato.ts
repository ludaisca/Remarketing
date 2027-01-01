const ZONA = "America/Mexico_City";
const N = new Intl.NumberFormat("es-MX");
const COMPACTO = new Intl.NumberFormat("es-MX", { notation: "compact", maximumFractionDigits: 1 });
const DIA = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short", year: "numeric" });
const DIA_HORA = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const CALENDARIO = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
const MES = new Intl.DateTimeFormat("es-MX", { timeZone: "UTC", month: "long", year: "numeric" });

export const numero = (n: number) => N.format(n);
export const compacto = (n: number) => (n < 1000 ? N.format(n) : COMPACTO.format(n).replace(/\s/g, ""));
export const fecha = (iso: string | null) => (iso ? DIA.format(new Date(iso)) : "—");
const ANIO = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, year: "numeric" });
/** El año solo se escribe si no es el actual: "31 dic, 17:55" o "31 dic 2024, 17:55". */
export function fechaHora(iso: string | null): string {
  if (!iso) return "—";
  const f = new Date(iso);
  const anio = ANIO.format(f);
  return anio === ANIO.format(new Date()) ? DIA_HORA.format(f) : DIA_HORA.format(f).replace(",", ` ${anio},`);
}
/** Un día de calendario ("2026-12-30"), sin zona horaria. */
export const diaCalendario = (dia: string) => CALENDARIO.format(new Date(`${dia}T00:00:00Z`));
/** "31 de enero de 2027". */
export const diaLargo = (dia: string) => new Date(`${dia}T00:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** "1 dic – 31 dic 2026"; el primer año solo se escribe si es otro. */
export function periodo(desde: string, hasta: string): string {
  if (desde === hasta) return diaCalendario(desde);
  const inicio = diaCalendario(desde);
  return `${desde.slice(0, 4) === hasta.slice(0, 4) ? inicio.slice(0, -5) : inicio} – ${diaCalendario(hasta)}`;
}
export const nombreMes = (mes: string) => {
  const t = MES.format(new Date(`${mes}-01T00:00:00Z`));
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const diasDelMes = (mes: string) => new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();

export function sumarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function duracion(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return "menos de 1 min";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

export function telefono(t: string | null): string {
  const d = (t ?? "").replace(/\D/g, "");
  if (d.length !== 10) return t || "—";
  // Solo CDMX, Guadalajara y Monterrey tienen lada de dos dígitos.
  return /^(55|56|33|81)/.test(d) ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

const MENORES = new Set(["de", "del", "la", "las", "los", "y", "e", "en"]);

/** Limenka guarda nombres y esferas mezclando mayúsculas y minúsculas. Una palabra con las dos, como "McAllister", se respeta. */
export function titulo(t: string | null | undefined): string {
  const palabras = (t ?? "").split(/\s+/).filter(Boolean).map((p, i) => {
    const baja = p.toLowerCase();
    if (i > 0 && MENORES.has(baja)) return baja;
    return p === baja || p === p.toUpperCase() ? baja.replace(/(^|[(/.-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : p;
  });
  return palabras.join(" ") || "—";
}
export const frase = (t: string | null | undefined): string => {
  if (!t) return "—";
  const limpio = t.trim();
  const base = limpio === limpio.toUpperCase() ? limpio.toLowerCase() : limpio;
  return base.charAt(0).toUpperCase() + base.slice(1);
};

export const cuantos = (n: number, uno: string, varios: string) => `${numero(n)} ${n === 1 ? uno : varios}`;

const HORA = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DIA_CORTO = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short" });
const SEMANA = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, weekday: "long" });
const CLAVE_DIA = new Intl.DateTimeFormat("sv-SE", { timeZone: ZONA });
export const hora = (iso: string) => HORA.format(new Date(iso));
/** El día en la Ciudad de México: "2027-01-31". */
export const diaDe = (iso: string | number) => CLAVE_DIA.format(new Date(iso));
/** "Hoy", "Ayer", "Lunes" o la fecha. */
export function cualDia(iso: string): string {
  const dias = Math.round((Date.parse(diaDe(Date.now())) - Date.parse(diaDe(iso))) / 86_400_000);
  if (dias === 0) return "Hoy";
  if (dias === 1) return "Ayer";
  const d = new Date(iso);
  if (dias > 1 && dias < 7) return frase(SEMANA.format(d));
  return ANIO.format(d) === ANIO.format(new Date()) ? DIA_CORTO.format(d) : DIA.format(d);
}
/** En una lista: la hora si fue hoy, el día si fue antes. */
export const momento = (iso: string) => (diaDe(iso) === diaDe(Date.now()) ? hora(iso) : cualDia(iso));
/** "ahora", "5 min", "3 h" o el día. */
export function haceCuanto(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "ahora";
  if (min < 60) return `${min} min`;
  return min < 24 * 60 ? `${Math.floor(min / 60)} h` : cualDia(iso);
}
