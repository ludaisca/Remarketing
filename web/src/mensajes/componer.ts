import { ErrorApi } from "../api";
import { urlImagen } from "./comun";

// Dibuja el arte. Los dos formatos salen de la misma receta; solo cambia dónde
// va cada cosa.

export interface Receta {
  titulo: string; apoyo: string; nota: string;
  /** Qué precio se ve. Se toma del equipo: no se escribe a mano. */
  precio: "promo" | "lista" | "ninguno";
  foto: string | null; recortar: boolean;
  /** Tamaño del equipo: 1 llena su espacio. */
  escala: number;
  fondo: string | null; oscuro: boolean;
}
type Caja = { x: number; y: number; ancho: number; alto: number };
type Pieza = CanvasImageSource & { width: number; height: number };
export interface Insumos { receta: Receta; color: string; logo: Pieza | null; foto: Pieza | null; fondo: Pieza | null; precio: { grande: string; moneda: string; antes: string | null } | null }

interface Formato { ancho: number; alto: number; margen: number; logo: number; texto: number; titulo: [max: number, min: number, lineas: number]; apoyo: number; precio: [max: number, ancho: number]; nota: number; foto: Caja; limite: number }
export const FORMATOS = {
  cuadrado: { ancho: 1080, alto: 1080, margen: 64, logo: 76, texto: 952, titulo: [92, 52, 3], apoyo: 38, precio: [84, 400], nota: 24, foto: { x: 440, y: 400, ancho: 580, alto: 600 }, limite: 540 },
  horizontal: { ancho: 1200, alto: 628, margen: 48, logo: 54, texto: 580, titulo: [64, 36, 3], apoyo: 28, precio: [68, 420], nota: 19, foto: { x: 660, y: 56, ancho: 490, alto: 500 }, limite: 628 },
} satisfies Record<string, Formato>;
export type Forma = keyof typeof FORMATOS;

const LETRA = '"Geist Variable", sans-serif';
const fuente = (peso: number, tam: number) => `${peso} ${tam}px ${LETRA}`;
export const cargarLetra = () => Promise.all([400, 600, 700].map((p) => document.fonts.load(fuente(p, 40))));

const cache = new Map<string, Promise<ImageBitmap>>();
export function abrirImagen(id: string): Promise<ImageBitmap> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(urlImagen(id)).then(async (r) => {
      if (!r.ok) throw new ErrorApi(0, "No se pudo abrir una de las imágenes.");
      return createImageBitmap(await r.blob());
    });
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

/**
 * Quita el fondo blanco de una foto de producto: borra lo blanco que toca la
 * orilla, así que lo blanco del equipo se queda. Devuelve null si la foto no
 * tiene fondo blanco.
 */
export function recortarFondo(foto: ImageBitmap): HTMLCanvasElement | null {
  const { width: w, height: h } = foto;
  const lienzo = document.createElement("canvas");
  lienzo.width = w;
  lienzo.height = h;
  const c = lienzo.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(foto, 0, 0);
  const img = c.getImageData(0, 0, w, h);
  const d = img.data;
  const menor = (i: number) => Math.min(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!);
  const esFondo = (i: number) => d[i * 4 + 3]! < 16 || (menor(i) >= 236 && Math.max(d[i * 4]!, d[i * 4 + 1]!, d[i * 4 + 2]!) - menor(i) <= 14);
  const fuera = new Uint8Array(w * h);
  const cola = new Int32Array(w * h);
  let n = 0;
  const ver = (i: number) => {
    if (!fuera[i] && esFondo(i)) {
      fuera[i] = 1;
      cola[n++] = i;
    }
  };
  for (let x = 0; x < w; x++) { ver(x); ver((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { ver(y * w); ver(y * w + w - 1); }
  for (let k = 0; k < n; k++) {
    const i = cola[k]!;
    const x = i % w;
    if (x > 0) ver(i - 1);
    if (x < w - 1) ver(i + 1);
    if (i >= w) ver(i - w);
    if (i < w * (h - 1)) ver(i + w);
  }
  if (n < w * h * 0.08) return null;
  let [x0, y0, x1, y1] = [w, h, -1, -1];
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    const y = (i - x) / w;
    if (fuera[i]) {
      d[i * 4 + 3] = 0;
      continue;
    }
    // La orilla mezcla equipo y blanco: entre más clara, más transparente.
    const orilla = (x > 0 && fuera[i - 1]) || (x < w - 1 && fuera[i + 1]) || (y > 0 && fuera[i - w]) || (y < h - 1 && fuera[i + w]);
    if (orilla) d[i * 4 + 3] = Math.min(d[i * 4 + 3]!, Math.max(60, Math.min(255, (255 - menor(i)) * 4)));
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < x0) return null;
  c.putImageData(img, 0, 0);
  const justo = document.createElement("canvas");
  justo.width = x1 - x0 + 1;
  justo.height = y1 - y0 + 1;
  justo.getContext("2d")!.drawImage(lienzo, -x0, -y0);
  return justo;
}

/** Quita el aire transparente o blanco que rodea a un logo. */
export function sinOrilla(logo: ImageBitmap): HTMLCanvasElement | ImageBitmap {
  const lienzo = document.createElement("canvas");
  lienzo.width = logo.width;
  lienzo.height = logo.height;
  const c = lienzo.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(logo, 0, 0);
  const d = c.getImageData(0, 0, logo.width, logo.height).data;
  let [x0, y0, x1, y1] = [logo.width, logo.height, -1, -1];
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 16 || Math.min(d[i]!, d[i + 1]!, d[i + 2]!) > 246) continue;
    const x = (i / 4) % logo.width;
    const y = (i / 4 - x) / logo.width;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < x0) return logo;
  const justo = document.createElement("canvas");
  justo.width = x1 - x0 + 1;
  justo.height = y1 - y0 + 1;
  justo.getContext("2d")!.drawImage(lienzo, -x0, -y0);
  return justo;
}

const canales = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
const mezclar = (hex: string, con: number, cuanto: number) => `rgb(${canales(hex).map((v) => Math.round(v + (con - v) * cuanto)).join(" ")})`;
/** Blanco o casi negro, lo que se lea mejor encima. */
const sobre = (hex: string) => {
  const [r, g, b] = canales(hex).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? "#101820" : "#ffffff";
};

function renglones(c: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  return texto.split("\n").flatMap((parrafo) => {
    const salida: string[] = [];
    let linea = "";
    for (const p of parrafo.split(/\s+/).filter(Boolean)) {
      const nueva = linea ? `${linea} ${p}` : p;
      if (linea && c.measureText(nueva).width > ancho) {
        salida.push(linea);
        linea = p;
      } else linea = nueva;
    }
    return linea ? [...salida, linea] : salida;
  });
}

/** El tamaño de letra más grande con el que el texto cabe. */
function ajustar(c: CanvasRenderingContext2D, texto: string, peso: number, ancho: number, max: number, min: number, lineas: number): { tam: number; partes: string[] } {
  for (let tam = max; ; tam -= 2) {
    c.font = fuente(peso, tam);
    const partes = renglones(c, texto, ancho);
    if (tam <= min || (partes.length <= lineas && partes.every((p) => c.measureText(p).width <= ancho))) return { tam, partes };
  }
}

const caber = (p: Pieza, c: Caja, escala = 1): Caja => {
  const k = Math.min(c.ancho / p.width, c.alto / p.height) * escala;
  return { ancho: p.width * k, alto: p.height * k, x: c.x + (c.ancho - p.width * k) / 2, y: c.y + c.alto - p.height * k };
};

/** Los mismos renglones con largos parecidos, para no dejar una palabra sola al final. */
function parejos(c: CanvasRenderingContext2D, texto: string, ancho: number): string[] {
  const partes = renglones(c, texto, ancho);
  let mejor = partes;
  for (let a = ancho * 0.96; partes.length > 1 && a > ancho * 0.5; a *= 0.96) {
    const otras = renglones(c, texto, a);
    if (otras.length > partes.length || otras.some((p) => c.measureText(p).width > ancho)) break;
    mejor = otras;
  }
  return mejor;
}

/**
 * Logo, título, apoyo, precio y nota. Primero se llama sin pintar, para saber
 * cuánto espacio le queda al equipo.
 */
function textos(c: CanvasRenderingContext2D, f: Formato, i: Insumos, medida: number, pintar: boolean): { fin: number; tope: number; derecha: number } {
  const { receta: r } = i;
  const ancha = f.ancho > f.alto;
  const tinta = r.oscuro ? "#ffffff" : "#101820";
  const suave = r.oscuro ? "rgb(255 255 255 / .82)" : "rgb(16 24 32 / .74)";
  const escribir = (t: string, x: number, y: number) => pintar && c.fillText(t, x, y);
  const placa = (x: number, y: number, ancho: number, alto: number, radio: number, color: string) => {
    if (!pintar) return;
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, ancho, alto, radio);
    c.fill();
  };

  let y = f.margen;
  c.textBaseline = "top";
  if (i.logo) {
    const k = Math.min(f.logo / i.logo.height, (f.logo * 4.5) / i.logo.width);
    const [lw, lh] = [i.logo.width * k, i.logo.height * k];
    // Sobre una placa blanca se lee en cualquier fondo.
    const aire = r.oscuro || i.fondo ? 16 : 0;
    if (aire) placa(f.margen, y, lw + aire * 2, lh + aire * 2, 14, "#ffffff");
    if (pintar) c.drawImage(i.logo, f.margen + aire, y + aire, lw, lh);
    y += lh + aire * 2 + f.margen * 0.55;
  }
  const [max, min, lineas] = f.titulo;
  const t = ajustar(c, r.titulo, 700, f.texto, max * medida, min * medida, lineas);
  c.fillStyle = tinta;
  for (const p of parejos(c, r.titulo, f.texto)) {
    escribir(p, f.margen, y);
    y += t.tam * 1.08;
  }
  if (r.apoyo.trim()) {
    const tam = f.apoyo * medida;
    y += tam * 0.45;
    c.font = fuente(400, tam);
    c.fillStyle = suave;
    for (const p of parejos(c, r.apoyo, ancha ? f.texto : f.texto * 0.86)) {
      escribir(p, f.margen, y);
      y += tam * 1.32;
    }
  }

  // Precio y nota, de abajo hacia arriba
  c.textBaseline = "alphabetic";
  let base = f.alto - f.margen;
  let derecha = 0;
  if (r.nota.trim()) {
    c.font = fuente(400, f.nota);
    c.fillStyle = suave;
    for (const p of parejos(c, r.nota, ancha ? f.texto : f.precio[1]).reverse()) {
      escribir(p, f.margen, base);
      derecha = Math.max(derecha, f.margen + c.measureText(p).width);
      base -= f.nota * 1.3;
    }
    base -= f.nota * 0.3;
  }
  if (i.precio) {
    const [tamMax, ancho] = f.precio;
    const moneda = (tam: number) => Math.round(tam * 0.36);
    const largo = (tam: number) => {
      c.font = fuente(700, tam);
      const grande = c.measureText(i.precio!.grande).width;
      c.font = fuente(600, moneda(tam));
      return [grande, grande + c.measureText(i.precio!.moneda).width + 68] as const;
    };
    let tam = tamMax;
    while (tam > 30 && largo(tam)[1] > ancho) tam -= 2;
    const [grande, todo] = largo(tam);
    const alto = tam * 1.42;
    placa(f.margen, base - alto, todo, alto, 18, i.color);
    c.fillStyle = sobre(i.color);
    c.font = fuente(700, tam);
    const pie = base - alto / 2 + tam * 0.355;
    escribir(i.precio.grande, f.margen + 28, pie);
    c.font = fuente(600, moneda(tam));
    escribir(i.precio.moneda, f.margen + 28 + grande + 12, pie);
    derecha = Math.max(derecha, f.margen + todo);
    base -= alto;
    if (i.precio.antes) {
      const chico = Math.round(tam * 0.42);
      c.font = fuente(400, chico);
      c.fillStyle = suave;
      const yAntes = base - chico * 0.55;
      escribir("Antes ", f.margen, yAntes);
      const x = f.margen + c.measureText("Antes ").width;
      escribir(i.precio.antes, x, yAntes);
      if (pintar) c.fillRect(x - 2, yAntes - chico * 0.33, c.measureText(i.precio.antes).width + 4, Math.max(2, chico * 0.07));
      base = yAntes - chico;
    }
  }
  return { fin: y, tope: base, derecha };
}

export function dibujar(lienzo: HTMLCanvasElement, forma: Forma, i: Insumos): void {
  const f: Formato = FORMATOS[forma];
  const { receta: r } = i;
  lienzo.width = f.ancho;
  lienzo.height = f.alto;
  const c = lienzo.getContext("2d")!;
  c.imageSmoothingQuality = "high";
  const ancha = f.ancho > f.alto;

  // Fondo
  if (i.fondo) {
    const k = Math.max(f.ancho / i.fondo.width, f.alto / i.fondo.height);
    c.drawImage(i.fondo, (f.ancho - i.fondo.width * k) / 2, (f.alto - i.fondo.height * k) / 2, i.fondo.width * k, i.fondo.height * k);
    const velo = (a: number) => (r.oscuro ? `rgb(8 16 22 / ${a})` : `rgb(255 255 255 / ${a})`);
    const cubrir = (x: number, y: number, a: number, b: number) => {
      const g = c.createLinearGradient(0, 0, x, y);
      g.addColorStop(0, velo(a));
      g.addColorStop(0.45, velo(b));
      g.addColorStop(1, velo(0));
      c.fillStyle = g;
      c.fillRect(0, 0, f.ancho, f.alto);
    };
    if (ancha) cubrir(f.ancho * 0.85, 0, 0.94, 0.8);
    else {
      cubrir(0, f.alto * 0.75, 0.94, 0.72);
      cubrir(f.ancho * 0.7, 0, 0.7, 0.45);
    }
  } else {
    const g = c.createLinearGradient(0, 0, f.ancho, f.alto);
    g.addColorStop(0, r.oscuro ? mezclar(i.color, 0, 0.35) : "#ffffff");
    g.addColorStop(1, r.oscuro ? mezclar(i.color, 0, 0.1) : mezclar(i.color, 255, 0.78));
    c.fillStyle = g;
    c.fillRect(0, 0, f.ancho, f.alto);
  }

  // Si los textos largos chocan con el precio o aprietan al equipo, se achican.
  let medida = 1;
  let m = textos(c, f, i, medida, false);
  while (medida > 0.5 && m.fin > Math.min(f.limite, m.tope - 12)) m = textos(c, f, i, (medida -= 0.05), false);

  // Equipo
  if (i.foto) {
    const izquierda = ancha ? f.foto.x : Math.max(f.foto.x, m.derecha + 28);
    const arriba = ancha ? f.foto.y : Math.max(f.foto.y, m.fin + 24);
    const espacio = { x: izquierda, y: arriba, ancho: f.foto.x + f.foto.ancho - izquierda, alto: f.foto.y + f.foto.alto - arriba };
    if (r.recortar) {
      const lugar = caber(i.foto, espacio, r.escala);
      c.save();
      c.translate(lugar.x + lugar.ancho / 2, lugar.y + lugar.alto);
      c.scale(1, 0.09);
      const sombra = c.createRadialGradient(0, 0, 0, 0, 0, lugar.ancho * 0.52);
      sombra.addColorStop(0, "rgb(0 0 0 / .38)");
      sombra.addColorStop(1, "rgb(0 0 0 / 0)");
      c.fillStyle = sombra;
      c.fillRect(-lugar.ancho, -lugar.ancho, lugar.ancho * 2, lugar.ancho * 2);
      c.restore();
      c.drawImage(i.foto, lugar.x, lugar.y, lugar.ancho, lugar.alto);
    } else {
      const aire = 20;
      const lugar = caber(i.foto, { x: espacio.x + aire, y: espacio.y + aire, ancho: espacio.ancho - aire * 2, alto: espacio.alto - aire * 2 }, Math.min(1, r.escala));
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.roundRect(lugar.x - aire, lugar.y - aire, lugar.ancho + aire * 2, lugar.alto + aire * 2, 28);
      c.fill();
      c.drawImage(i.foto, lugar.x, lugar.y, lugar.ancho, lugar.alto);
    }
  }
  textos(c, f, i, medida, true);
}
