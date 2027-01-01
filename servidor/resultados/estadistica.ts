// Cuándo una diferencia es real y cuándo puede ser casualidad. Funciones puras.

/** «x» de «n» personas lo hicieron. */
export interface Parte { x: number; n: number }
export interface Rango { desde: number; hasta: number }

export const tasa = (p: Parte): number => (p.n ? p.x / p.n : 0);

const SEGURO = 1.96;
// Al comparar muchos renglones a la vez, alguno saldría distinto por pura suerte: se pide más.
const MUY_SEGURO = 2.576;

/** Entre qué valores puede estar la tasa verdadera (Wilson). Sirve aunque haya muy pocos casos. */
export function rango({ x, n }: Parte, z = SEGURO): Rango {
  if (!n) return { desde: 0, hasta: 1 };
  const p = x / n;
  const medio = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const lado = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return { desde: x === 0 ? 0 : Math.max(0, medio - lado), hasta: x === n ? 1 : Math.min(1, medio + lado) };
}

/** Entre qué valores puede estar la diferencia a − b (Newcombe). */
export function diferencia(a: Parte, b: Parte, z = SEGURO): Rango {
  const [p, q, ra, rb] = [tasa(a), tasa(b), rango(a, z), rango(b, z)];
  return { desde: p - q - Math.hypot(p - ra.desde, rb.hasta - q), hasta: p - q + Math.hypot(ra.hasta - p, q - rb.desde) };
}

export type Veredicto = "pocos" | "parejo" | "arriba" | "abajo";
const MINIMO_PERSONAS = 30;
const MINIMO_CASOS = 5;

function juzgar(a: Parte, b: Parte, z: number): Veredicto {
  if (Math.min(a.n, b.n) < MINIMO_PERSONAS || a.x + b.x < MINIMO_CASOS) return "pocos";
  const d = diferencia(a, b, z);
  if (d.desde > 0) return "arriba";
  if (d.hasta < 0) return "abajo";
  // «Parejo» solo si del lado más chico ya deberían verse varios casos: antes de eso no se sabe.
  return (Math.min(a.n, b.n) * (a.x + b.x)) / (a.n + b.n) < MINIMO_CASOS ? "pocos" : "parejo";
}

/** El rango de un renglón, con la misma exigencia que su veredicto. */
export const franja = (p: Parte): Rango => rango(p, MUY_SEGURO);
/** Un renglón contra todos los demás juntos. */
export const contraElResto = (uno: Parte, todos: Parte): Veredicto => juzgar(uno, { x: todos.x - uno.x, n: todos.n - uno.n }, MUY_SEGURO);
/** A quienes se les escribió contra a quienes no. */
export const contraSinMensaje = (con: Parte, sin: Parte): Veredicto => juzgar(con, sin, SEGURO);
