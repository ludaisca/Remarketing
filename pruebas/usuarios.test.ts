import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { alcanza } from "../servidor/sesion.js";
import { montar } from "./apoyo.js";
import { inventar } from "./limenka-falso.js";

let m: Awaited<ReturnType<typeof montar>>;
before(async () => {
  m = await montar(inventar("2026-12-01", "2026-12-02", { contactos: 1, seguimientos: 1 }));
  await m.entrar();
});
after(() => m.cerrar());
const CLAVE = "una-clave-larga";

test("lo que no está permitido a propósito es del administrador", () => {
  for (const [permiso, metodo, ruta, si] of [
    ["editor", "POST", "/api/copys/3/aprobar", true], ["editor", "PUT", "/api/seleccion/bloqueo/5512345678", true], ["editor", "GET", "/api/numeros", true],
    ["editor", "POST", "/api/numeros", false], ["editor", "PUT", "/api/seleccion/ajustes", false], ["editor", "GET", "/api/usuarios", false], ["editor", "POST", "/api/copysotro", false],
    ["editor", "POST", "/api/plantillas", false], ["lectura", "GET", "/api/copys", true], ["lectura", "POST", "/api/copys", false], ["lectura", "GET", "/api/usuarios/3", false],
    ["administrador", "DELETE", "/api/numeros/1", true],
  ] as const) assert.equal(alcanza(permiso, metodo, ruta), si, `${permiso} ${metodo} ${ruta}`);
});

test("el administrador crea usuarios y cada uno entra con su permiso", async () => {
  const crear = (d: object) => m.pedir("POST", "/api/usuarios", { usuario: "Ana", nombre: "Ana Prueba", clave: CLAVE, permiso: "editor", ...d });
  assert.equal((await crear({ clave: "corta" })).estado, 400);
  assert.equal((await crear({ permiso: "dueño" })).estado, 400);
  assert.equal((await crear({ usuario: "ADMIN@prueba.mx" })).estado, 409, "la cuenta del servidor no se puede suplantar");
  const r = await crear({});
  assert.equal(r.estado, 201, r.texto);
  assert.ok(!("clave" in r.json.usuarios[0]));
  assert.equal((await crear({ usuario: "ana" })).estado, 409);
  await crear({ usuario: "beto", nombre: "Beto Prueba", permiso: "lectura" });

  assert.equal((await m.entrar("ana", "otra-clave-larga")).estado, 401);
  assert.equal((await m.entrar("nadie", CLAVE)).estado, 401);
  assert.equal((await m.entrar(" ANA ", CLAVE)).estado, 200);
  assert.deepEqual((await m.pedir("GET", "/api/sesion")).json, { activa: true, nombre: "Ana Prueba", permiso: "editor", apariencia: null });
  assert.equal((await m.pedir("GET", "/api/usuarios")).estado, 403);
  assert.equal((await m.pedir("PUT", "/api/conexion/automatica", { activa: false, hora: 1, desde: "2026-01-01", diasNotas: 9 })).estado, 403);
  assert.equal((await m.pedir("PUT", "/api/seleccion/bloqueo/5512345678", { activo: true })).estado, 200);

  assert.equal((await m.entrar("beto", CLAVE)).estado, 200);
  assert.equal((await m.pedir("GET", "/api/seleccion")).estado, 200);
  assert.equal((await m.pedir("PUT", "/api/seleccion/bloqueo/5512345678", { activo: false })).estado, 403);
});

test("cambiar la contraseña o desactivar cierra las sesiones de esa persona", async () => {
  await m.entrar("ana", CLAVE);
  const deAna = m.galleta();
  await m.entrar();
  const [ana] = await m.bd`select id from usuarios where usuario = 'ana'`;
  const poner = (d: object) => m.pedir("PUT", `/api/usuarios/${ana!.id}`, { nombre: "Ana Prueba", permiso: "editor", activo: true, clave: null, ...d });
  const sesion = async () => (await m.pedir("GET", "/api/sesion", undefined, { cookie: deAna })).json;
  await poner({ permiso: "lectura" });
  assert.equal((await sesion()).permiso, "lectura", "el permiso nuevo aplica sin volver a entrar");
  await poner({ clave: "otra-clave-nueva" });
  assert.equal((await sesion()).activa, false);
  assert.equal((await m.entrar("ana", "otra-clave-nueva")).estado, 200);
  const nueva = m.galleta();
  await m.entrar();
  await poner({ activo: false });
  assert.equal((await m.pedir("GET", "/api/seleccion", undefined, { cookie: nueva })).estado, 401);
  assert.equal((await m.entrar("ana", "otra-clave-nueva")).estado, 401);
  assert.equal((await m.pedir("GET", "/api/usuarios")).estado, 401);
  await m.entrar();
  assert.equal((await m.pedir("PUT", "/api/usuarios/999", { nombre: "x", permiso: "editor", activo: true, clave: null })).estado, 404);
});
