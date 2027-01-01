import { Hono } from "hono";
import { z } from "zod";
import type { Bd } from "../bd.js";
import { guardarClave } from "../cifrado.js";
import { type Entorno, PERMISOS } from "../sesion.js";
import { leerCuerpo, numeroDeRuta } from "./comun.js";

const clave = z.string().min(10, "La contraseña lleva al menos 10 caracteres.").max(200);
const datos = {
  nombre: z.string().trim().min(1, "Escribe el nombre.").max(100),
  permiso: z.enum(PERMISOS, "Elige un permiso."),
};

export function rutasUsuarios({ bd, adminUsuario }: { bd: Bd; adminUsuario: string }): Hono<Entorno> {
  const app = new Hono<Entorno>();
  const lista = () => bd`
    select u.id, u.usuario, u.nombre, u.permiso, u.activo, u.creado_en, max(s.creada_en) as ultima_entrada
    from usuarios u left join sesiones s on s.usuario_id = u.id group by u.id order by u.activo desc, u.nombre`;

  app.get("/", async (c) => c.json({ usuarios: await lista() }));

  app.post("/", async (c) => {
    const d = await leerCuerpo(c, z.object({
      usuario: z.string().trim().toLowerCase().min(3, "El usuario lleva al menos 3 caracteres.").max(100).regex(/^[a-z0-9._@+-]+$/, "El usuario lleva letras sin acento, números, punto, guion o arroba."),
      clave, ...datos,
    }));
    const ocupado = { error: "Ya existe ese usuario." };
    if (d.usuario === adminUsuario.toLowerCase()) return c.json(ocupado, 409);
    const r = await bd`
      insert into usuarios (usuario, nombre, clave, permiso) values (${d.usuario}, ${d.nombre}, ${await guardarClave(d.clave)}, ${d.permiso}) on conflict do nothing`;
    return r.count ? c.json({ usuarios: await lista() }, 201) : c.json(ocupado, 409);
  });

  app.put("/:id", async (c) => {
    const id = numeroDeRuta(c, "id");
    const d = await leerCuerpo(c, z.object({ ...datos, activo: z.boolean(), clave: clave.nullable() }));
    const nueva = d.clave === null ? null : await guardarClave(d.clave);
    const r = await bd`
      update usuarios set nombre = ${d.nombre}, permiso = ${d.permiso}, activo = ${d.activo}, clave = coalesce(${nueva}, clave) where id = ${id}`;
    if (!r.count) return c.json({ error: "No existe ese usuario." }, 404);
    if (nueva !== null || !d.activo) await bd`delete from sesiones where usuario_id = ${id}`;
    return c.json({ usuarios: await lista() });
  });

  return app;
}
