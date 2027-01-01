import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { ahoraEnMexico, sumarDias } from "../servidor/tiempo.js";
import { montar } from "./apoyo.js";
import { imagenFalsa } from "./google-falso.js";
import { inventar } from "./limenka-falso.js";

let m: Awaited<ReturnType<typeof montar>>;
let cuadrado = "";
before(async () => {
  m = await montar(inventar("2026-12-01", "2026-12-02", { contactos: 1, seguimientos: 1 }));
  await m.entrar();
  await m.pedir("PUT", "/api/ia/llave", { llave: m.google.llave });
  await m.pedir("POST", "/api/empresas", { nombre: "Clínica Norte", color: "#0b5d73", logo: null });
  await m.pedir("POST", "/api/equipos", {
    nombre: "ultrasonido portátil X100", familia: "Ultrasonido", sku: "", moneda: "MXN", precio: 200_000, promo_precio: 180_000, promo_texto: "", promo_hasta: sumarDias(ahoraEnMexico().dia, 20),
    se_puede_decir: "", no_decir: "", fotos: [], activo: true,
  });
  cuadrado = (await m.pedir("POST", "/api/imagenes", new Uint8Array(imagenFalsa(1080, 1080)))).json.id;
});
after(() => m.cerrar());
const arte = (d: object = {}) => ({ nombre: "Enero", empresa: 1, equipo: 1, cuadrado, horizontal: null, receta: { titulo: "x" }, precio: 180_000, ...d });
const lista = async (q = "") => (await m.pedir("GET", `/api/artes${q}`)).json.artes;

test("la IA hace solo el fondo y queda guardado para volver a usarlo", async () => {
  const r = await m.pedir("POST", "/api/artes/fondos", { indicacion: "consultorio claro con ventanal", color: "#0b5d73" });
  assert.equal(r.estado, 201, r.texto);
  const p = m.google.peticiones.at(-1)!;
  assert.match(String(p.input), /consultorio claro[\s\S]*No aparece ningún aparato/);
  assert.deepEqual(p.response_format, { type: "image", mime_type: "image/jpeg", aspect_ratio: "4:3", image_size: "2K" });
  assert.equal(r.json.fondos.length, 1);
  assert.equal((await m.pedir("GET", `/api/imagenes/${r.json.fondos[0].imagen}`)).estado, 200);
  assert.equal((await m.pedir("GET", "/api/ia")).json.gastado, 0.0504);
  m.google.falla = [{ estado: 400, code: "safety", message: "x" }];
  assert.match((await m.pedir("POST", "/api/artes/fondos", { indicacion: "otra escena", color: "#0b5d73" })).json.error, /seguridad/);
});

test("un arte se guarda, se cambia y se archiva", async () => {
  assert.equal((await m.pedir("POST", "/api/artes", arte({ cuadrado: null }))).estado, 400);
  const { id } = (await m.pedir("POST", "/api/artes", arte())).json;
  await m.pedir("POST", "/api/artes", arte({ nombre: "Subido", receta: null, precio: null, empresa: null, equipo: null }));
  assert.deepEqual((await lista()).map((a: { origen: string; aviso: unknown }) => [a.origen, a.aviso]), [["subido", null], ["compuesto", null]]);
  assert.equal((await m.pedir("PUT", `/api/artes/${id}`, arte({ nombre: "Enero 2" }))).estado, 200);
  assert.equal((await m.pedir("PUT", "/api/artes/999", arte())).estado, 404);
  await m.pedir("PUT", `/api/artes/${id}/archivado`, { archivado: true });
  assert.equal((await lista()).length, 1);
  assert.equal((await lista("?archivados=si"))[0].nombre, "Enero 2");
  await m.pedir("PUT", `/api/artes/${id}/archivado`, { archivado: false });
});

test("lo escrito a mano en un arte también se compara con los datos del equipo", async () => {
  const { id } = (await m.pedir("POST", "/api/artes", arte({ nombre: "A mano", precio: null, receta: { titulo: "Ultrasonido X100", apoyo: "Hoy en $99,000 pesos", nota: "" } }))).json;
  const suyo = async () => (await lista()).find((a: { id: number }) => a.id === id).aviso;
  assert.match(await suyo(), /99,000 no es un precio/);
  await m.pedir("PUT", `/api/artes/${id}`, arte({ nombre: "A mano", precio: null, receta: { titulo: "Ultrasonido X100", apoyo: "Instalación incluida" } }));
  assert.match(await suyo(), /Promete instalación/);
  await m.bd`delete from artes where id = ${id}`;
});

test("si el precio cambia, avisa en el arte y en el mensaje que lo usa", async () => {
  const { id } = (await m.pedir("POST", "/api/copys", {
    empresa: 1, equipo: 1, segmento: "lead", enfoque: "uso", cuerpo: "Hola, {{nombre}}: el ultrasonido portátil X100 cabe en una mochila. ¿Dónde lo usaría?", botones: ["Precio del ultrasonido"], imagen: cuadrado,
  })).json;
  const hallazgos = async () => (await m.pedir("GET", `/api/copys/${id}`)).json.copy.hallazgos.map((h: { texto: string }) => h.texto);
  // La imagen también la usa un arte subido, sin precio: cuenta el más reciente.
  await m.bd`delete from artes where receta is null`;
  assert.deepEqual(await hallazgos(), []);
  await m.bd`update equipos set promo_hasta = ${sumarDias(ahoraEnMexico().dia, -1)}`;
  assert.match((await lista())[0].aviso, /ya venció/);
  assert.match((await hallazgos())[0], /ya venció/);
  await m.bd`update equipos set promo_precio = null, promo_hasta = null`;
  assert.match((await hallazgos())[0], /ya no es el precio/);
});
