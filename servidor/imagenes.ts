import type { Bd } from "./bd.js";
import { huella } from "./cifrado.js";

export const MAXIMO_IMAGEN = 8 * 1024 * 1024;

/** Lee el tipo y las medidas del propio archivo; null si no es un JPG o PNG. */
export function medir(b: Buffer): { mime: "image/jpeg" | "image/png"; ancho: number; alto: number } | null {
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString("latin1", 12, 16) === "IHDR") {
    return { mime: "image/png", ancho: b.readUInt32BE(16), alto: b.readUInt32BE(20) };
  }
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) return null;
    const marca = b[i + 1]!;
    if (marca === 0xff) {
      i++;
      continue;
    }
    // Las marcas SOF traen las medidas; C4, C8 y CC no son SOF.
    if (marca >= 0xc0 && marca <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marca)) return { mime: "image/jpeg", alto: b.readUInt16BE(i + 5), ancho: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** Guarda la imagen una sola vez, aunque se suba repetida. */
export async function guardarImagen(bd: Bd, b: Buffer): Promise<{ id: string; ancho: number; alto: number } | null> {
  const m = medir(b);
  if (!m || m.ancho < 1 || m.alto < 1 || m.ancho > 6000 || m.alto > 6000) return null;
  const [f] = await bd<{ id: string }[]>`
    insert into imagenes (mime, ancho, alto, bytes, huella) values (${m.mime}, ${m.ancho}, ${m.alto}, ${b}, ${huella(b)})
    on conflict (huella) do update set mime = excluded.mime returning id`;
  return { id: f!.id, ancho: m.ancho, alto: m.alto };
}

export async function leerImagen(bd: Bd, id: string): Promise<{ mime: string; ancho: number; alto: number; bytes: Buffer<ArrayBuffer> } | null> {
  const [f] = await bd<{ mime: string; ancho: number; alto: number; bytes: Buffer<ArrayBuffer> }[]>`select mime, ancho, alto, bytes from imagenes where id = ${id}`;
  return f ?? null;
}
