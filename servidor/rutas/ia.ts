import { Hono } from "hono";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { FallaDeIA } from "../ia/google.js";
import type { IA } from "../ia/ia.js";
import type { Entorno } from "../sesion.js";
import { leerCuerpo } from "./comun.js";

export function rutasIA({ bd, ia }: { bd: Bd; ia: IA }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  const ver = async () => ({
    ...(await ia.estado()),
    consumos: await bd`select id, fecha, uso, costo_usd::float8 as costo, usuario from consumos_ia order by id desc limit 50`,
  });
  app.get("/", async (c) => c.json(await ver()));

  // Se comprueba con Google antes de guardarse, sin generar nada.
  app.put("/llave", async (c) => {
    const { llave } = await leerCuerpo(c, z.object({ llave: z.string().trim().min(20, "Pega la llave completa.").max(300).regex(/^[\x21-\x7e]+$/, "La llave no lleva espacios.") }));
    try {
      await ia.guardarLlave(llave);
    } catch (error) {
      if (error instanceof FallaDeIA) return c.json({ error: error.message }, error.llaveMala ? 422 : 502);
      throw error;
    }
    return c.json(await ver());
  });
  app.delete("/llave", async (c) => {
    await bd`update ajustes_ia set llave_cifrada = null`;
    return c.json(await ver());
  });
  app.put("/tope", async (c) => {
    const { tope } = await leerCuerpo(c, z.object({ tope: z.number("Escribe una cantidad en dólares.").min(0).max(10_000) }));
    await bd`update ajustes_ia set tope_usd = ${tope}`;
    return c.json(await ver());
  });
  return app;
}
