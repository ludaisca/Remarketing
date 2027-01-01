import { randomBytes } from "node:crypto";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Bd } from "./bd.js";
import { claveCoincide, huella, iguales } from "./cifrado.js";
import type { Config } from "./config.js";

const GALLETA = "sesion";
const DIAS = 14;
const VENTANA_MS = 15 * 60_000;
const INTENTOS_POR_IP = 5;
const INTENTOS_TOTALES = 50;

export const PERMISOS = ["administrador", "editor", "lectura"] as const;
export type Permiso = (typeof PERMISOS)[number];

/** Quién hizo la solicitud. `id` es null para la cuenta definida en el servidor. */
export interface Quien { id: number | null; usuario: string; nombre: string; permiso: Permiso }
export type Entorno = { Variables: { quien: Quien } };

// Lo que un editor puede cambiar. Todo lo que no esté aquí es del administrador.
const DE_EDITOR = /^\/api\/(seleccion\/(bloqueo|revisiones)|empresas|equipos|copys|artes|imagenes|chats|etiquetas|envios\/pausar)(\/|$)/;
// Lo propio de cada quien: cómo ve la app y qué avisos ya leyó.
const DE_TODOS = /^\/api\/(preferencias|novedades\/vistas)$/;
const SOLO_ADMINISTRADOR = /^\/api\/usuarios(\/|$)/;

export function alcanza(permiso: Permiso, metodo: string, ruta: string): boolean {
  if (permiso === "administrador") return true;
  if (SOLO_ADMINISTRADOR.test(ruta)) return false;
  return metodo === "GET" || metodo === "HEAD" || DE_TODOS.test(ruta) || (permiso === "editor" && DE_EDITOR.test(ruta));
}

type Cuenta = Pick<Config, "adminUsuario" | "adminClave" | "cookieSegura">;

export class Sesiones {
  readonly #bd: Bd;
  readonly #config: Cuenta;
  readonly #fallos = new Map<string, number[]>();

  constructor(bd: Bd, config: Cuenta) {
    this.#bd = bd;
    this.#config = config;
  }

  // La sesión queda ligada a la contraseña del servidor: cambiarla cierra las
  // sesiones abiertas. Las de un usuario se borran al cambiar su contraseña.
  #huella(galleta: string): string {
    return huella(`${galleta}:${huella(this.#config.adminClave)}`);
  }

  #recientes(llave: string, ahora: number): number[] {
    const vivos = (this.#fallos.get(llave) ?? []).filter((t) => ahora - t < VENTANA_MS);
    if (vivos.length) this.#fallos.set(llave, vivos);
    else this.#fallos.delete(llave);
    return vivos;
  }

  /** undefined si no coinciden; null si es la cuenta del servidor. */
  async #reconocer(usuario: string, clave: string): Promise<number | null | undefined> {
    if (usuario === this.#config.adminUsuario.toLowerCase()) return iguales(clave, this.#config.adminClave) ? null : undefined;
    const [u] = await this.#bd<{ id: number; clave: string }[]>`select id, clave from usuarios where usuario = ${usuario} and activo`;
    return (await claveCoincide(clave, u?.clave ?? null)) ? u!.id : undefined;
  }

  async entrar(c: Context, usuario: string, clave: string): Promise<"ok" | "incorrecta" | "espera"> {
    const ahora = Date.now();
    // El proxy agrega al final la dirección de quien se conectó; lo anterior
    // lo puede inventar el cliente.
    const ip = c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim() || "directa";
    if (this.#recientes(ip, ahora).length >= INTENTOS_POR_IP || this.#recientes("*", ahora).length >= INTENTOS_TOTALES) return "espera";

    // Se cuenta antes de comprobar: varias solicitudes a la vez no se saltan el freno.
    for (const llave of [ip, "*"]) this.#fallos.set(llave, [...this.#recientes(llave, ahora), ahora]);
    const id = await this.#reconocer(usuario.trim().toLowerCase(), clave);
    if (id === undefined) return "incorrecta";
    this.#fallos.delete(ip);
    this.#fallos.set("*", this.#recientes("*", ahora).slice(1));

    const galleta = randomBytes(32).toString("base64url");
    await this.#bd`delete from sesiones where vence_en < now()`;
    await this.#bd`insert into sesiones (huella, usuario_id, vence_en) values (${this.#huella(galleta)}, ${id}, now() + make_interval(days => ${DIAS}))`;
    setCookie(c, GALLETA, galleta, {
      httpOnly: true, secure: this.#config.cookieSegura, sameSite: "Lax", path: "/", maxAge: DIAS * 86_400,
    });
    return "ok";
  }

  async salir(c: Context): Promise<void> {
    const galleta = getCookie(c, GALLETA);
    if (galleta) await this.#bd`delete from sesiones where huella = ${this.#huella(galleta)}`;
    deleteCookie(c, GALLETA, { path: "/", secure: this.#config.cookieSegura });
  }

  async quien(c: Context): Promise<Quien | null> {
    const galleta = getCookie(c, GALLETA);
    if (!galleta) return null;
    const [s] = await this.#bd<{ usuario_id: number | null; usuario: string | null; nombre: string | null; permiso: Permiso | null; activo: boolean | null }[]>`
      select s.usuario_id, u.usuario, u.nombre, u.permiso, u.activo from sesiones s left join usuarios u on u.id = s.usuario_id
      where s.huella = ${this.#huella(galleta)} and s.vence_en > now()`;
    if (!s) return null;
    if (s.usuario_id === null) return { id: null, usuario: this.#config.adminUsuario, nombre: this.#config.adminUsuario, permiso: "administrador" };
    return s.activo ? { id: s.usuario_id, usuario: s.usuario!, nombre: s.nombre!, permiso: s.permiso! } : null;
  }

  exigir(): MiddlewareHandler<Entorno> {
    return async (c, sigue) => {
      const quien = await this.quien(c);
      if (!quien) return c.json({ error: "Inicia sesión para continuar." }, 401);
      if (!alcanza(quien.permiso, c.req.method, c.req.path)) return c.json({ error: "Tu usuario no tiene permiso para hacer esto." }, 403);
      c.set("quien", quien);
      await sigue();
    };
  }
}
