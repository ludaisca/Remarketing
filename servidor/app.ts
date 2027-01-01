import { readFile } from "node:fs/promises";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { z } from "zod";
import type { Ayudante } from "./chats/ayudante.js";
import type { Config } from "./config.js";
import type { IA } from "./ia/ia.js";
import type { Motor } from "./limenka/motor.js";
import type { Cartero } from "./envios/cartero.js";
import type { Vigilante } from "./meta/vigilante.js";
import { rutasArtes } from "./rutas/artes.js";
import { rutasAvisos, rutasAvisosDeColibly } from "./rutas/avisos.js";
import { leerCuerpo } from "./rutas/comun.js";
import { rutasBajas } from "./rutas/bajas.js";
import { rutasChats, rutasEtiquetas } from "./rutas/chats.js";
import { rutasConexion } from "./rutas/conexion.js";
import { rutasCopys, rutasPlantillas } from "./rutas/copys.js";
import { rutasDatos } from "./rutas/datos.js";
import { rutasDescargas } from "./rutas/descargas.js";
import { rutasEmpresas, rutasEquipos, rutasImagenes } from "./rutas/equipos.js";
import { rutasEnvios } from "./rutas/envios.js";
import { rutasIA } from "./rutas/ia.js";
import { rutasInicio } from "./rutas/inicio.js";
import { rutasNumeros } from "./rutas/numeros.js";
import { rutasNovedades, rutasPreferencias } from "./rutas/novedades.js";
import { rutasResultados } from "./rutas/resultados.js";
import { rutasSeleccion } from "./rutas/seleccion.js";
import { rutasUsuarios } from "./rutas/usuarios.js";
import type { Conexiones } from "./salida.js";
import type { Calculadora } from "./seleccion/calculadora.js";
import { type Entorno, Sesiones } from "./sesion.js";

export interface Partes extends Conexiones {
  motor: Motor; calculadora: Calculadora; vigilante: Vigilante; ayudante: Ayudante; cartero: Cartero; ia: IA; config: Config; carpetaWeb: string | null;
  ahora?: () => Date;
}

const COMUN = 32 * 1024;
// Estas rutas reciben archivos y ponen su propio límite.
const CON_ARCHIVO = /^\/api\/(bajas\/importar|imagenes|chats\/adjuntos)$/;

export function crearApp(o: Partes): Hono {
  const { bd, cifrado, calculadora, meta, colibly, ia, config } = o;
  const conexiones: Conexiones = { bd, cifrado, meta, colibly };
  const sesiones = new Sesiones(bd, config);
  const app = new Hono();

  app.use(secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'none'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'"],
      imgSrc: ["'self'", "data:"], mediaSrc: ["'self'"], manifestSrc: ["'self'"], connectSrc: ["'self'"], baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"],
    },
    xFrameOptions: "DENY",
    referrerPolicy: "no-referrer",
  }));
  app.use(async (c, sigue) => {
    await sigue();
    c.header("X-Robots-Tag", "noindex, nofollow");
  });
  app.use(compress());

  app.get("/salud", async (c) => {
    try {
      await bd`select 1`;
      return c.json({ ok: true });
    } catch {
      return c.json({ ok: false }, 503);
    }
  });

  const puerta = { bd, cifrado, vigilante: o.vigilante, ayudante: o.ayudante };
  app.route("/avisos/meta", rutasAvisos(puerta));
  app.route("/avisos/colibly", rutasAvisosDeColibly(puerta));

  const api = new Hono<Entorno>();
  api.use(async (c, sigue) => {
    c.header("Cache-Control", "no-store");
    // Otro sitio no puede mandar cambios con la sesión del usuario.
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      const origen = c.req.header("origin");
      const anfitrion = c.req.header("host");
      if (!origen || !anfitrion || URL.parse(origen)?.host !== anfitrion) return c.json({ error: "Solicitud de otro origen." }, 403);
    }
    await sigue();
  });
  const limite = bodyLimit({ maxSize: COMUN, onError: (c) => c.json({ error: "La solicitud es demasiado grande." }, 413) });
  api.use((c, sigue) => (CON_ARCHIVO.test(c.req.path) ? sigue() : limite(c, sigue)));

  api.get("/sesion", async (c) => {
    const quien = await sesiones.quien(c);
    const [p] = quien ? await bd<{ apariencia: object }[]>`select apariencia from preferencias where usuario = ${quien.usuario}` : [];
    return c.json({ activa: quien !== null, nombre: quien?.nombre ?? null, permiso: quien?.permiso ?? null, apariencia: p?.apariencia ?? null });
  });
  api.post("/sesion", async (c) => {
    const d = await leerCuerpo(c, z.object({ usuario: z.string().min(1).max(200), clave: z.string().min(1).max(500) }));
    const r = await sesiones.entrar(c, d.usuario, d.clave);
    if (r === "ok") return c.json({ activa: true });
    return r === "espera"
      ? c.json({ error: "Demasiados intentos. Espera 15 minutos." }, 429)
      : c.json({ error: "El usuario o la contraseña no coinciden." }, 401);
  });
  api.delete("/sesion", async (c) => {
    await sesiones.salir(c);
    return c.json({ activa: false });
  });

  // De aquí en adelante todo exige sesión.
  api.use(sesiones.exigir());
  api.route("/conexion", rutasConexion({ bd, cifrado, limenkaUrl: config.limenkaUrl }));
  api.route("/descargas", rutasDescargas({ bd, motor: o.motor }));
  api.route("/datos", rutasDatos({ bd }));
  api.route("/seleccion", rutasSeleccion({ bd, calculadora }));
  api.route("/usuarios", rutasUsuarios({ bd, adminUsuario: config.adminUsuario }));
  api.route("/numeros", rutasNumeros(conexiones));
  api.route("/empresas", rutasEmpresas({ bd }));
  api.route("/equipos", rutasEquipos({ bd }));
  api.route("/imagenes", rutasImagenes({ bd }));
  api.route("/copys", rutasCopys({ bd, ia }));
  api.route("/artes", rutasArtes({ bd, ia }));
  api.route("/plantillas", rutasPlantillas(conexiones));
  api.route("/ia", rutasIA({ bd, ia }));
  api.route("/chats", rutasChats({ ...conexiones, ia }));
  api.route("/etiquetas", rutasEtiquetas({ bd }));
  api.route("/envios", rutasEnvios({ ...conexiones, cartero: o.cartero, ahora: o.ahora ?? (() => new Date()) }));
  api.route("/resultados", rutasResultados({ bd, ahora: o.ahora ?? (() => new Date()) }));
  api.route("/inicio", rutasInicio({ bd }));
  api.route("/novedades", rutasNovedades({ bd }));
  api.route("/preferencias", rutasPreferencias({ bd }));
  api.route("/bajas", rutasBajas({ bd, calculadora }));
  api.all("*", (c) => c.json({ error: "No existe esa ruta." }, 404));
  app.route("/api", api);

  if (o.carpetaWeb) {
    const raiz = o.carpetaWeb;
    app.use("/assets/*", serveStatic({ root: raiz, onFound: (_r, c) => c.header("Cache-Control", "public, max-age=31536000, immutable") }));
    app.all("/assets/*", (c) => c.text("No encontrado", 404));
    // El icono y la ficha para instalarla en el teléfono.
    app.use("/:archivo{[\\w-]+\\.(?:png|js|webmanifest)}", serveStatic({ root: raiz, onFound: (_r, c) => c.header("Cache-Control", "public, max-age=3600") }));
    app.get("*", async (c) => {
      c.header("Cache-Control", "no-cache");
      return c.html(await readFile(`${raiz}/index.html`, "utf8"));
    });
  }

  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message }, error.status);
    console.error("[http]", c.req.method, c.req.path, error);
    return c.json({ error: "Ocurrió un error interno." }, 500);
  });
  return app;
}
