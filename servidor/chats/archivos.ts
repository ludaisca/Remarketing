import type { Bd } from "../bd.js";
import { medir } from "../imagenes.js";

const MB = 1024 * 1024;
/** Lo más que se guarda de lo que manda una persona. */
export const MAXIMO_RECIBIDO = 20 * MB;
export const MAXIMO_ENVIADO = 16 * MB;

/** Lo que se puede mandar, reconocido por el propio archivo y no por su nombre. */
export function reconocer(b: Buffer): { mime: string; tipo: "image" | "video" | "document"; maximo: number } | null {
  const imagen = medir(b);
  if (imagen) return { mime: imagen.mime, tipo: "image", maximo: 5 * MB };
  if (b.toString("latin1", 0, 5) === "%PDF-") return { mime: "application/pdf", tipo: "document", maximo: MAXIMO_ENVIADO };
  if (b.toString("latin1", 4, 8) === "ftyp" && !/^(hei|mif|avif|M4A)/.test(b.toString("latin1", 8, 12))) return { mime: "video/mp4", tipo: "video", maximo: MAXIMO_ENVIADO };
  return null;
}

export async function guardarAdjunto(bd: Bd, a: { mime: string; nombre: string | null; bytes: Buffer }): Promise<string> {
  const [f] = await bd<{ id: string }[]>`insert into adjuntos (mime, nombre, bytes) values (${a.mime}, ${a.nombre}, ${a.bytes}) returning id`;
  return f!.id;
}

// Lo demás se baja como archivo: lo mandó un desconocido y no se abre aquí.
const SE_VE = /^(image\/(jpeg|png|webp|gif)|audio\/(ogg|mpeg|mp4|aac|amr|opus|webm)|video\/(mp4|3gpp|webm))$/;

/** La respuesta con el archivo, entera o el pedazo que pide el reproductor. */
export function responderAdjunto(a: { mime: string; nombre: string | null; bytes: Buffer<ArrayBuffer> }, rango: string | undefined, bajar = false): Response {
  const mime = a.mime.split(";")[0]!.trim().toLowerCase();
  const seVe = !bajar && SE_VE.test(mime);
  const nombre = encodeURIComponent(a.nombre ?? "archivo").replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
  const cabeceras: Record<string, string> = {
    "Content-Type": seVe ? mime : "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=31536000, immutable",
    "Content-Disposition": seVe ? "inline" : `attachment; filename*=UTF-8''${nombre}`,
  };
  const total = a.bytes.length;
  const pedazo = /^bytes=(\d*)-(\d*)$/.exec(rango ?? "");
  if (!pedazo || (!pedazo[1] && !pedazo[2])) return new Response(a.bytes, { headers: { ...cabeceras, "Content-Length": String(total) } });
  const desde = pedazo[1] ? Number(pedazo[1]) : Math.max(0, total - Number(pedazo[2]));
  const hasta = pedazo[1] && pedazo[2] ? Math.min(Number(pedazo[2]), total - 1) : total - 1;
  if (desde > hasta) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  return new Response(a.bytes.subarray(desde, hasta + 1), { status: 206, headers: { ...cabeceras, "Content-Length": String(hasta - desde + 1), "Content-Range": `bytes ${desde}-${hasta}/${total}` } });
}
