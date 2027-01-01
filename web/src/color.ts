// El color principal se calcula, no se elige de una lista: con cualquier tono
// queda del contraste necesario para leer texto blanco encima (modo claro) o
// para leerse sobre el fondo (modo oscuro).

export interface Color { l: number; c: number; h: number }

function rgb({ l, c, h }: Color): [number, number, number] {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const L = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const M = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const S = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S, -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S, -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S];
}
const luz = (x: Color) => rgb(x).reduce((t, v, i) => t + Math.min(1, Math.max(0, v)) * [0.2126, 0.7152, 0.0722][i]!, 0);
export function contraste(a: Color, b: Color): number {
  const [x, y] = [luz(a), luz(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** El punto entre a y b donde deja de cumplirse. */
function hasta(a: number, b: number, cumple: (x: number) => boolean): number {
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (cumple(m)) a = m;
    else b = m;
  }
  return a;
}
const cabe = (x: Color) => rgb(x).every((v) => v >= -0.0005 && v <= 1.0005);
/** El tono con la viveza pedida (0 a 100) de lo que la pantalla puede mostrar con esa luz. */
const conLuz = (l: number, h: number, viveza: number): Color => ({ l, h, c: Math.min(0.19, hasta(0, 0.4, (c) => cabe({ l, c, h }))) * (viveza / 100) });

const BLANCO: Color = { l: 1, c: 0, h: 0 };
const NOCHE: Color = { l: 0.2, c: 0, h: 0 };
export const paraClaro = (h: number, viveza: number): Color => conLuz(hasta(0.2, 0.9, (l) => contraste(conLuz(l, h, viveza), BLANCO) >= 5.9), h, viveza);
/** De noche los colores vivos cansan: se usa algo menos. */
export const paraOscuro = (h: number, viveza: number): Color => conLuz(hasta(0.95, 0.4, (l) => contraste(conLuz(l, h, viveza * 0.8), NOCHE) >= 7.8), h, viveza * 0.8);
export const enCss = ({ l, c, h }: Color) => `oklch(${l.toFixed(4)} ${c.toFixed(4)} ${h})`;
export function enHex(x: Color): string {
  return `#${rgb(x).map((v) => {
    const u = Math.min(1, Math.max(0, v));
    return Math.round(255 * (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055)).toString(16).padStart(2, "0");
  }).join("")}`;
}
