import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { sorteo } from "../servidor/envios/comparacion.js";
import { contraElResto, contraSinMensaje, diferencia, rango } from "../servidor/resultados/estadistica.js";
import { montar } from "./apoyo.js";
import { inventar } from "./limenka-falso.js";

const cerca = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.0005, `${a} no es ${b}`);

test("los rangos coinciden con los publicados", () => {
  // Newcombe (1998): 81 de 263, y 56 de 70 contra 48 de 80.
  cerca(rango({ x: 81, n: 263 }).desde, 0.2553);
  cerca(rango({ x: 81, n: 263 }).hasta, 0.3662);
  const d = diferencia({ x: 56, n: 70 }, { x: 48, n: 80 });
  cerca(d.desde, 0.0524);
  cerca(d.hasta, 0.3339);
  assert.deepEqual(rango({ x: 0, n: 0 }), { desde: 0, hasta: 1 });
  assert.equal(rango({ x: 0, n: 40 }).desde, 0);
  assert.equal(rango({ x: 40, n: 40 }).hasta, 1);
});

test("solo dice que algo es mejor cuando no puede ser casualidad", () => {
  assert.equal(contraSinMensaje({ x: 9, n: 900 }, { x: 0, n: 20 }), "pocos", "muy poca gente en el grupo");
  assert.equal(contraSinMensaje({ x: 3, n: 900 }, { x: 1, n: 100 }), "pocos", "muy pocos casos");
  assert.equal(contraSinMensaje({ x: 18, n: 900 }, { x: 1, n: 100 }), "pocos", "en un grupo tan chico apenas se espera un caso");
  assert.equal(contraSinMensaje({ x: 180, n: 9000 }, { x: 12, n: 1000 }), "parejo", "casi el doble, pero todavía puede ser suerte");
  assert.equal(contraSinMensaje({ x: 360, n: 9000 }, { x: 10, n: 1000 }), "arriba");
  assert.equal(contraSinMensaje({ x: 90, n: 9000 }, { x: 40, n: 1000 }), "abajo");
  assert.equal(contraElResto({ x: 30, n: 100 }, { x: 130, n: 1100 }), "arriba");
  assert.equal(contraElResto({ x: 10, n: 100 }, { x: 110, n: 1100 }), "parejo");
  assert.equal(contraElResto({ x: 10, n: 100 }, { x: 10, n: 100 }), "pocos", "no hay contra qué comparar");
});

test("el sorteo es parejo, fijo por teléfono y distinto en cada instalación", () => {
  const todos = Array.from({ length: 20_000 }, (_, i) => `55${String(10_000_000 + i * 7)}`);
  const a = todos.filter(sorteo("a", 10));
  assert.ok(Math.abs(a.length - 2000) < 200, String(a.length));
  assert.deepEqual(todos.filter(sorteo("a", 10)), a);
  const b = new Set(todos.filter(sorteo("b", 10)));
  assert.ok(a.filter((t) => b.has(t)).length < 300);
  const mas = new Set(todos.filter(sorteo("a", 20)));
  assert.ok(a.every((t) => mas.has(t)), "al subir el porcentaje nadie sale del grupo");
  assert.equal(todos.filter(sorteo("a", 0)).length, 0);
});

// --- Con la app completa ---

let m: Awaited<ReturnType<typeof montar>>;
const A = "200000000000001";
const B = "200000000000002";
const AHORA = new Date("2027-04-01T18:00:00Z");
const DATOS = "2027-03-31";
const tel = (i: number) => `5543${String(200_000 + i)}`;
const a = (dia: string, hora = "17:00") => new Date(`${dia}T${hora}:00Z`);
let n = 0;

interface Envio { numero?: string; plantilla?: number; dia?: string; estado?: string; entrega?: string | null; tipo?: string; fase?: string; familia?: string; esfera?: string }
/** Un envío ya hecho, con su mensaje. */
async function envio(telefono: string, d: Envio = {}): Promise<Date> {
  const { numero = A, plantilla = 1, dia = "2027-01-11", estado = "enviado", entrega = "entregado", tipo = "oportunidad", fase = "cotizado", familia = "Ultrasonido", esfera = "NORTE" } = d;
  const fecha = a(dia);
  const id = estado === "enviado" ? `w${++n}` : null;
  if (id) await m.bd`insert into mensajes (id, numero_id, telefono, entra, tipo, texto, estado, fecha, autor) values (${id}, ${numero}, ${telefono}, false, 'template', 'Hola', ${entrega}, ${fecha}, 'Campaña')`;
  await m.bd`
    insert into envios (dia, telefono, numero_id, plantilla, mensaje, contacto_id, tipo, registro, estado, creado_en)
    values (${dia}, ${telefono}, ${numero}, ${plantilla}, ${id}, 'x', ${tipo}, ${m.bd.json({ familia, esfera, fase })}, ${estado}, ${fecha})`;
  return fecha;
}
const sinMensaje = (telefono: string, dia = "2027-01-11") => m.bd`
  insert into comparacion (dia, telefono, numero_id, contacto_id, tipo, registro, creado_en) values (${dia}, ${telefono}, ${A}, 'x', 'oportunidad', '{}', ${a(dia)})`;
const escribir = (telefono: string, fecha: Date, d: { entra?: boolean; baja?: boolean; autor?: string; numero?: string } = {}) => m.bd`
  insert into mensajes (id, numero_id, telefono, entra, tipo, texto, baja, estado, fecha, autor) values (${`w${++n}`}, ${d.numero ?? A}, ${telefono}, ${d.entra ?? true}, 'text', 'Hola', ${d.baja ?? false}, ${d.entra === false ? "enviado" : null}, ${fecha}, ${d.autor ?? null})`;
async function contacto(telefono: string): Promise<string> {
  const id = `k${++n}`;
  await m.bd`insert into claves (contacto_id, clave) values (${id}, ${telefono})`;
  return id;
}
const cotizacion = async (telefono: string, fecha: Date, d: object = {}) => m.bd`insert into cotizaciones ${m.bd({ id: `q${++n}`, contacto_id: await contacto(telefono), fecha, visto_en: AHORA, ...d })}`;
const pedido = async (telefono: string, creado_en: Date, d: object = {}) => m.bd`insert into pedidos ${m.bd({ id: `p${++n}`, contacto_id: await contacto(telefono), estatus: "Aprobado", estatus_salida: "entregado", creado_en, visto_en: AHORA, ...d })}`;
const resumen = async (q = "") => (await m.pedir("GET", `/api/resultados${q}`)).json;
const historial = async (resultado: string) => (await m.pedir("GET", `/api/envios/historial?resultado=${resultado}`)).json.filas.map((f: { telefono: string }) => f.telefono).sort();

before(async () => {
  m = await montar(inventar("2026-12-01", "2026-12-02", { contactos: 1, seguimientos: 1 }), () => AHORA);
  await m.entrar();
  await m.pedir("PUT", "/api/numeros/apps", { appId: m.meta.appId, secreto: m.meta.secreto, token: m.meta.token });
  await m.pedir("POST", "/api/numeros", { app: 1, waba: "100000000000001", id: A });
  await m.bd`insert into numeros (id, app, waba_id, telefono, alias) values (${B}, 1, '100000000000009', '525540000002', 'Segundo')`;
  await m.bd`insert into empresas (nombre) values ('Equipos Norte')`;
  await m.bd`insert into equipos (nombre, familia) values ('X100', 'Ultrasonido')`;
  await m.bd`insert into copys (empresa, equipo, segmento, enfoque, cuerpo, botones, origen, creado_por) values (1, 1, 'cotizado', 'precio', 'Hola', '[]', 'persona', 'Admin')`;
  for (const nombre of ["uno", "dos"]) await m.bd`insert into plantillas (copy, app, waba_id, nombre, meta_id, estado, categoria, enviada_por) values (1, 1, '100000000000001', ${nombre}, ${nombre}, 'APPROVED', 'MARKETING', 'Admin')`;
  await m.bd`insert into calculos (estado, dia, datos_hasta) values ('terminado', '2027-04-01', ${DATOS})`;
});
after(() => m.cerrar());
beforeEach(async () => {
  for (const t of ["calificaciones", "envios", "comparacion", "conversaciones", "mensajes", "bloqueos", "claves", "cotizaciones", "pedidos"]) await m.bd`delete from ${m.bd(t)}`;
  await m.bd`update ajustes_ia set calificar_desde = null`;
});

test("sin envíos todo está en cero y nada se divide entre cero", async () => {
  const r = await resumen();
  assert.equal(r.total.mandados, 0);
  assert.deepEqual([r.primero, r.grupo.desde, r.grupo.porcentaje, r.datos_hasta, r.midiendo], [null, null, 10, DATOS, false]);
  assert.equal(r.grupo.cotizaron.veredicto, "pocos");
  assert.deepEqual((await m.pedir("GET", "/api/resultados/comparar")).json.filas, []);
  assert.deepEqual((await m.pedir("GET", "/api/resultados/semanas")).json.semanas, []);
});

test("cuenta las cotizaciones a 30 días y las ventas a 60, de cualquier contacto con ese teléfono", async () => {
  for (let i = 0; i < 12; i++) await envio(tel(i));
  const t = a("2027-01-11").getTime();
  const dias = (d: number) => new Date(t + d * 86_400_000);
  await cotizacion(tel(0), dias(0.1));
  await cotizacion(tel(0), dias(5)); // Dos cotizaciones son una sola persona.
  await cotizacion(tel(1), dias(29.9));
  await cotizacion(tel(2), dias(30)); // Fuera de plazo.
  await cotizacion(tel(3), dias(-0.1)); // Antes del mensaje.
  await cotizacion(tel(4), dias(3), { ausente: true });
  await pedido(tel(5), dias(59.9));
  await pedido(tel(6), dias(60));
  await pedido(tel(7), dias(2), { es_demo: true });
  await pedido(tel(8), dias(2), { estatus: "Cancelado", estatus_salida: "cancelado" });
  await pedido(tel(9), dias(2), { estatus_salida: "devolución total" });
  await pedido(tel(10), dias(2), { estatus: "Pendiente de aprobación" });
  await pedido(tel(11), dias(2), { estatus_salida: "devolución parcial" });
  await envio(tel(20), { entrega: "fallido" }); // No le llegó: si cotiza, no fue por el mensaje.
  await cotizacion(tel(20), dias(1));
  const { total } = await resumen();
  assert.deepEqual([total.cotizaron, total.compraron], [2, 2]);
  assert.deepEqual(await historial("cotizo"), [tel(0), tel(1)]);
  assert.deepEqual(await historial("compro"), [tel(11), tel(5)].sort());
});

test("si hubo dos mensajes, la cotización cuenta para el último", async () => {
  await envio(tel(0), { dia: "2027-01-04", plantilla: 1 });
  await envio(tel(0), { dia: "2027-02-03", plantilla: 2 });
  await pedido(tel(0), a("2027-02-10"));
  const { filas } = (await m.pedir("GET", "/api/resultados/comparar?por=mensaje")).json;
  assert.deepEqual(filas.map((f: any) => [f.nombre, f.mandados]).sort(), [["dos", 1], ["uno", 1]]);
  assert.equal((await resumen()).total.compraron, 1);
  assert.equal((await resumen("?desde=2027-02-01")).total.compraron, 1);
  assert.equal((await resumen("?hasta=2027-01-31")).total.compraron, 0);
  // Uno que WhatsApp rechazó no le quita el mérito al anterior.
  await m.bd`update envios set estado = 'rechazado', mensaje = null where plantilla = 2`;
  assert.equal((await resumen("?hasta=2027-01-31")).total.compraron, 1);
});

test("atendidas: la primera respuesta que no es baja, contestada por una persona en 24 horas", async () => {
  const t = (await envio(tel(0))).getTime();
  const h = (x: number) => new Date(t + x * 3_600_000);
  for (let i = 1; i < 6; i++) await envio(tel(i));
  await escribir(tel(0), h(1));
  await escribir(tel(0), h(24), { entra: false, autor: "Ana" });
  await escribir(tel(1), h(1));
  await escribir(tel(1), h(25.5), { entra: false, autor: "Ana" }); // Tarde.
  await escribir(tel(2), h(1));
  await escribir(tel(2), h(1.1), { entra: false, autor: "IA de Colibly" }); // Nadie contestó.
  await escribir(tel(3), h(1), { baja: true }); // No hay nada que atender.
  await escribir(tel(4), h(1), { numero: B }); // Le escribió a otro número.
  const reciente = new Date(AHORA.getTime() - 2 * 3_600_000);
  await m.bd`insert into envios (dia, telefono, numero_id, plantilla, contacto_id, tipo, registro, estado, creado_en) values ('2027-04-01', ${tel(9)}, ${A}, 1, 'x', 'lead', '{}', 'incierto', ${new Date(reciente.getTime() - 60_000)})`;
  await escribir(tel(9), reciente); // Todavía hay tiempo.
  const { total } = await resumen();
  assert.deepEqual([total.respondieron, total.por_atender, total.a_tiempo, total.en_plazo], [5, 4, 1, 1]);
  assert.equal(total.leidos, 5);
  assert.equal(total.entregados, 7, "quien respondió lo recibió, aunque WhatsApp no lo avisara");
  const { semanas } = (await m.pedir("GET", "/api/resultados/semanas")).json;
  assert.deepEqual(semanas.map((s: any) => [s.semana, s.hasta, s.mandados, s.cerrada_cotizar, s.cerrada_comprar]), [["2027-03-29", "2027-04-04", 1, false, false], ["2027-01-11", "2027-01-17", 6, true, true]]);
});

test("el interés se mide solo desde que la IA lo lee, y las bajas aparte", async () => {
  const t = await envio(tel(0), { dia: "2027-02-01" });
  await envio(tel(1), { dia: "2027-02-10" });
  await envio(tel(2), { dia: "2027-02-10" });
  for (const [i, dia] of [[0, "2027-02-01"], [1, "2027-02-10"]] as const) {
    await escribir(tel(i), a(dia, "18:00"));
    const [x] = await m.bd`select id from mensajes where telefono = ${tel(i)} and entra`;
    await m.bd`insert into conversaciones (numero_id, telefono, ultimo, ultimo_en, entro_en) values (${A}, ${tel(i)}, ${x!.id}, ${a(dia, "18:00")}, ${a(dia, "18:00")})`;
    await m.bd`insert into calificaciones (numero_id, telefono, nivel, resumen, hasta) values (${A}, ${tel(i)}, 'oportunidad', 'x', ${a(dia, "18:00")})`;
  }
  await m.bd`insert into bloqueos (telefono, activo, origen, detalle, cambiado_en) values (${tel(2)}, true, 'respuesta', 'x', ${a("2027-02-11")}), (${tel(0)}, true, 'nota', 'x', ${a("2027-02-11")})`;
  await m.bd`update ajustes_ia set calificar_desde = ${a("2027-02-05")}`;
  const r = await resumen();
  assert.deepEqual([r.midiendo, r.total.interesados, r.total.medidos, r.total.medidos_interesados, r.total.bajas], [true, 2, 2, 1, 1]);
  assert.deepEqual(await historial("interesado"), [tel(0), tel(1)]);
  assert.deepEqual(await historial("baja"), [tel(2)]);
  assert.ok(t);
});

test("compara a quienes se les escribió con quienes no, cuando ya pasó el plazo", async () => {
  await envio(tel(900), { dia: "2027-01-04" }); // Antes de que hubiera comparación: no cuenta.
  await envio(tel(900), { dia: "2027-02-08" }); // Ya había recibido uno: tampoco.
  for (let i = 0; i < 60; i++) await envio(tel(i), i < 10 ? { estado: "rechazado" } : {});
  for (let i = 100; i < 140; i++) await sinMensaje(tel(i));
  for (let i = 10; i < 34; i++) await cotizacion(tel(i), a("2027-01-20"));
  await cotizacion(tel(100), a("2027-01-20"));
  // Estos todavía no cumplen 30 días: se cuentan, pero no opinan.
  for (let i = 200; i < 205; i++) await envio(tel(i), { dia: "2027-03-15" });
  await sinMensaje(tel(210), "2027-03-15");
  await cotizacion(tel(210), a("2027-03-16"));
  const { grupo: g } = await resumen("?desde=2027-03-01");
  assert.deepEqual([g.desde, g.con, g.sin], ["2027-01-11", 65, 41], "no depende del periodo elegido");
  assert.deepEqual([g.cotizaron.con, g.cotizaron.sin, g.cotizaron.veredicto, g.cotizaron.primera], [{ x: 24, n: 60 }, { x: 1, n: 40 }, "arriba", "2027-02-10"]);
  assert.ok(g.cotizaron.diferencia.desde > 0.2 && g.cotizaron.diferencia.hasta < 0.52, JSON.stringify(g.cotizaron.diferencia));
  assert.deepEqual([g.compraron.con.n, g.compraron.veredicto], [60, "pocos"]);
});

test("compara por mensaje, equipo, número, esfera y tipo de persona", async () => {
  for (let i = 0; i < 80; i++) {
    const uno = i < 40;
    await envio(tel(i), { plantilla: uno ? 1 : 2, numero: uno ? A : B, familia: uno ? "Ultrasonido" : "Anestesia", esfera: uno ? "NORTE" : "SUR", fase: uno ? "Negociación" : "Cotizado", entrega: i === 79 ? "fallido" : "leido" });
    if (i < 30 || i > 74) await escribir(tel(i), a("2027-01-11", "19:00"), { numero: uno ? A : B });
  }
  for (const [por, nombres] of Object.entries({ mensaje: ["uno", "dos"], equipo: ["Ultrasonido", "Anestesia"], esfera: ["NORTE", "SUR"], tipo: ["negociacion", "cotizado"], numero: [null, "Segundo"] })) {
    const { filas, todos } = (await m.pedir("GET", `/api/resultados/comparar?por=${por}`)).json;
    const f = nombres.map((x) => filas.find((y: any) => (x ? y.nombre === x : y.clave === A)));
    assert.deepEqual(f.map((x) => [x.mandados, x.metricas.respondieron.x, x.metricas.respondieron.veredicto]), [[40, 30, "arriba"], [40, 5, "abajo"]], por);
    assert.deepEqual([f[1].metricas.fallidos.n, todos.respondieron.x], [40, 35]);
    assert.ok(f[0].metricas.respondieron.rango.desde < 0.75 && f[0].metricas.respondieron.rango.hasta > 0.75);
  }
  assert.equal((await m.pedir("GET", "/api/resultados/comparar?por=luna")).estado, 400);
  assert.equal((await m.pedir("GET", "/api/resultados?desde=2027-02-31")).estado, 400);
});

test("quien solo lee ve los resultados pero no los descarga", async () => {
  await envio(tel(0));
  const csv = await m.pedir("GET", "/api/resultados/semanas/exportar");
  assert.match(csv.texto, /Semana del,Al,Mandados[^\n]+\r\n2027-01-11,2027-01-17,1,1,/);
  await m.pedir("POST", "/api/usuarios", { usuario: "lee", nombre: "Lee", clave: "contraseña-larga-2", permiso: "lectura" });
  await m.entrar("lee", "contraseña-larga-2");
  assert.equal((await m.pedir("GET", "/api/resultados")).estado, 200);
  assert.equal((await m.pedir("GET", "/api/resultados/semanas/exportar")).estado, 403);
});
