import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export class Cifrado {
  readonly #llave: Buffer;

  constructor(secreto: string) {
    this.#llave = Buffer.from(hkdfSync("sha256", secreto, "remarketing", "token-limenka", 32));
  }

  cifrar(texto: string): string {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.#llave, iv);
    const datos = Buffer.concat([c.update(texto, "utf8"), c.final()]);
    return [iv, c.getAuthTag(), datos].map((b) => b.toString("base64url")).join(".");
  }

  descifrar(cifrado: string): string {
    const [iv, sello, datos] = cifrado.split(".").map((p) => Buffer.from(p, "base64url"));
    if (!iv || !sello || !datos) throw new Error("El token guardado está dañado.");
    const d = createDecipheriv("aes-256-gcm", this.#llave, iv, { authTagLength: 16 });
    d.setAuthTag(sello);
    return Buffer.concat([d.update(datos), d.final()]).toString("utf8");
  }
}

export const huella = (texto: string | Uint8Array): string => createHash("sha256").update(texto).digest("hex");

export function iguales(a: string, b: string): boolean {
  return timingSafeEqual(Buffer.from(huella(a)), Buffer.from(huella(b)));
}

/** La firma con la que Meta acompaña cada aviso: "sha256=<hex>" del cuerpo tal como llegó. */
export function firmaValida(cuerpo: Uint8Array, secreto: string, cabecera: string | undefined): boolean {
  return cabecera !== undefined && iguales(cabecera, `sha256=${createHmac("sha256", secreto).update(cuerpo).digest("hex")}`);
}

const derivar = (clave: string, sal: Buffer) =>
  new Promise<Buffer>((listo, falla) => scrypt(clave, sal, 32, { N: 32_768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, h) => (e ? falla(e) : listo(h))));

export async function guardarClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString("base64url")}.${(await derivar(clave, sal)).toString("base64url")}`;
}

/** Con `guardada` en null tarda lo mismo: así no se sabe si el usuario existe. */
export async function claveCoincide(clave: string, guardada: string | null): Promise<boolean> {
  const [sal, h] = (guardada ?? "").split(".").map((p) => Buffer.from(p, "base64url"));
  const obtenida = await derivar(clave, sal?.length ? sal : Buffer.alloc(16));
  return h?.length === 32 && timingSafeEqual(obtenida, h);
}
