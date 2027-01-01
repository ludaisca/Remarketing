import assert from "node:assert/strict";
import { test } from "node:test";
import { mejorCategoria } from "../servidor/seleccion/categorias.js";
import { leerNota } from "../servidor/seleccion/notas.js";
import { type Ajustes, type Contacto, type Cotizacion, decidir, type Expediente, type Pedido, type Seguimiento } from "../servidor/seleccion/reglas.js";
import { normalizar } from "../servidor/seleccion/telefono.js";
import { diaHabil, sumarDias } from "../servidor/tiempo.js";

const HOY = "2026-12-30";
const hace = (dias: number) => sumarDias(HOY, -dias);
const BASE: Ajustes = { mesesYaCompro: null, mesesNoInteresa: null, mesesLeadViejo: null };

const contacto = (d: Partial<Contacto> = {}): Contacto => ({
  id: "c1", nombre: "Persona", es_cliente: false, fase: "No contactado", categoria: "ULTRASONIDOS", perfil: "Doctor", dia: hace(200), esfera: "norte", ejecutivo: "uno", ...d,
});
const cotizacion = (d: Partial<Cotizacion> = {}): Cotizacion => ({
  id: "q1", contacto_id: "c1", folio: "A-1", fase: "cotizado", categorias: ["ULTRASONIDOS"], cerrada: false, descartada: false, estado: "no_asignado",
  dia: hace(100), esfera: "norte", ejecutivo: "uno", ...d,
});
const pedido = (d: Partial<Pedido> = {}): Pedido => ({
  id: "p1", contacto_id: "c1", folio: "P-1", estatus: "Aprobado", estatus_salida: "entregado", es_demo: false, categorias: ["ULTRASONIDOS"], dia: hace(200),
  dia_aprobado: hace(199), esfera: "norte", ejecutivo: "uno", ...d,
});
const nota = (dias: number, observaciones: string, d: Partial<Seguimiento> = {}): Seguimiento => ({ dia: hace(dias), canal: "Llamada", motivo: "Llamada", observaciones, ...d });
const plantilla = (dias: number) => nota(dias, "Hola, tenemos una promoción", { canal: "Seguimiento Automatico", motivo: "Se envió mensaje WhatsApp el dia Diciembre 1, 2026" });
const expediente = (d: Partial<Expediente> = {}): Expediente => ({ problema: null, bloqueo: null, campana: null, contactos: [contacto()], cotizaciones: [], pedidos: [], seguimientos: [], ...d });
const ver = (d: Partial<Expediente>, ajustes: Partial<Ajustes> = {}) => decidir(expediente(d), HOY, { ...BASE, ...ajustes });
const motivos = (d: Partial<Expediente>, ajustes: Partial<Ajustes> = {}) => ver(d, ajustes).razones.map((r) => r.motivo);

test("pruebas de aceptación de la metodología", () => {
  for (const t of ["55 4321 9876", "+52 55 4321 9876", "5215543219876"]) assert.deepEqual(normalizar(t, null), { telefono: "5543219876", alterno: false }, t);
  assert.deepEqual(
    motivos({ contactos: [contacto(), contacto({ id: "c2", esfera: "sur" })], cotizaciones: [cotizacion({ contacto_id: "c2" })], seguimientos: [nota(10, "se le llamó")] }),
    ["actividad_reciente"], "lead frío en una esfera y cotización trabajada hace 10 días en otra",
  );
  assert.deepEqual(
    motivos({ contactos: [contacto({ dia: hace(31) })], seguimientos: [nota(31, "Prospecto nuevo creado", { motivo: "Seguimiento automático" })] }), [],
    "el alta de sistema no es actividad",
  );
  assert.deepEqual(motivos({ seguimientos: [plantilla(10)] }), ["plantilla_reciente"]);
  assert.equal(ver({ seguimientos: [plantilla(16)] }).turno, 3);
  assert.deepEqual(motivos({ pedidos: [pedido()], seguimientos: [nota(60, "se le llamó")] }), ["actividad_reciente"], "cliente con llamada hace 60 días");
  assert.deepEqual(
    motivos({ contactos: [contacto({ dia: hace(900) }), contacto({ id: "c2", dia: hace(40) })], seguimientos: [nota(800, "respondió BAJA")] }), ["no_contactar"],
    "quien respondió BAJA y entra como lead nuevo",
  );
});

test("los plazos se cumplen el día exacto", () => {
  assert.deepEqual(motivos({ seguimientos: [nota(29, "llamada")] }), ["actividad_reciente"]);
  assert.deepEqual(motivos({ seguimientos: [nota(30, "llamada")] }), []);
  assert.deepEqual(motivos({ seguimientos: [plantilla(14)] }), ["plantilla_reciente"]);
  assert.deepEqual(motivos({ seguimientos: [plantilla(15)] }), []);
  assert.deepEqual(motivos({ campana: hace(29) }), ["campana_reciente"], "un mensaje de campaña al mes, lo haya mandado quien lo haya mandado");
  assert.deepEqual(motivos({ campana: hace(30) }), []);
  assert.deepEqual(motivos({ pedidos: [pedido()], seguimientos: [nota(89, "llamada")] }), ["actividad_reciente"]);
  assert.deepEqual(motivos({ pedidos: [pedido()], seguimientos: [nota(90, "llamada")] }), []);
  assert.deepEqual(motivos({ contactos: [contacto({ dia: hace(29) })] }), ["registro_reciente"], "sin actividad, el plazo corre desde el alta");
  assert.deepEqual(motivos({ cotizaciones: [cotizacion({ dia: hace(29) })] }), ["registro_reciente"], "o desde la cotización");
  const d = ver({ seguimientos: [nota(10, "llamada"), plantilla(2)] });
  assert.equal(d.libre, sumarDias(HOY, 20), "queda libre cuando vence el plazo más largo");
});

test("el teléfono se limpia y los inventados no pasan", () => {
  const problema = (a: string | null, b: string | null = null) => { const r = normalizar(a, b); return "problema" in r ? r.problema : r.telefono; };
  assert.equal(problema(null), "sin_telefono");
  assert.equal(problema(" - "), "sin_telefono");
  for (const malo of ["554321987", "0554321987", "1554321987", "55432198765", "5512345678", "5598765432", "5577777712"]) assert.equal(problema(malo), "telefono_invalido", malo);
  assert.equal(problema("5545545544"), "telefono_sospechoso");
  assert.equal(problema("5255432198"), "5255432198", "52 al inicio de un número de diez dígitos no es lada de país");
  assert.deepEqual(normalizar("123", "(81) 2345-0987"), { telefono: "8123450987", alterno: true });
  assert.deepEqual(motivos({ problema: "telefono_invalido" }), ["telefono_invalido"]);
});

test("exclusiones", () => {
  assert.deepEqual(motivos({ contactos: [contacto({ fase: "Inactivo" })] }), ["lead_inactivo"]);
  assert.deepEqual(motivos({ contactos: [contacto({ fase: "Inactivo" })], cotizaciones: [cotizacion()] }), [], "Inactivo solo excluye leads");
  assert.deepEqual(motivos({ contactos: [contacto({ perfil: "No es del ramo" })] }), ["no_es_del_ramo"]);
  assert.deepEqual(motivos({ contactos: [contacto({ perfil: "No es del ramo" })], cotizaciones: [cotizacion()] }), [], "el no médico que cotiza sí entra");
  assert.deepEqual(motivos({ pedidos: [pedido({ estatus_salida: "en ruta" })] }), ["pedido_en_curso"]);
  assert.deepEqual(motivos({ pedidos: [pedido({ estatus: "Pendiente de aprobación", estatus_salida: "pedido nuevo", dia_aprobado: null })] }), ["pedido_en_curso"]);
  assert.deepEqual(motivos({ pedidos: [pedido({ dia: hace(80), dia_aprobado: hace(79) })] }), ["compra_reciente"]);
  assert.deepEqual(motivos({ pedidos: [pedido({ es_demo: true, dia: hace(80), dia_aprobado: null })] }), ["compra_reciente"], "una demo reciente también espera");
  assert.deepEqual(motivos({ pedidos: [pedido({ estatus: "Cancelado", estatus_salida: "cancelado", dia: hace(10), dia_aprobado: null })] }), [], "un pedido cancelado no cuenta");
  assert.deepEqual(motivos({ contactos: [contacto({ categoria: "AUTOCLAVE" })] }), ["fuera_del_plan"]);
  assert.deepEqual(motivos({ contactos: [contacto({ categoria: null })] }), ["fuera_del_plan"]);
});

test("ya compró y no le interesa se pueden acortar o apagar", () => {
  const contactos = [contacto({ dia: hace(400) })];
  const compro = { contactos, seguimientos: [nota(300, "comenta que ya compró el equipo")] };
  assert.deepEqual(motivos(compro), ["ya_compro"], "por omisión no caduca");
  assert.equal(ver(compro).libre, null);
  assert.deepEqual(motivos(compro, { mesesYaCompro: 12 }), ["ya_compro"]);
  assert.equal(ver(compro, { mesesYaCompro: 12 }).libre, sumarDias(hace(300), 360));
  assert.deepEqual(motivos(compro, { mesesYaCompro: 6 }), []);
  assert.deepEqual(motivos(compro, { mesesYaCompro: 0 }), []);
  assert.deepEqual(motivos({ ...compro, cotizaciones: [cotizacion({ dia: hace(100) })] }), [], "volvió a cotizar después");
  assert.deepEqual(motivos({ ...compro, contactos: [contacto({ dia: hace(200) })] }), [], "o a registrarse");
  const no = { contactos, seguimientos: [nota(300, "menciona que no le interesa")] };
  assert.deepEqual(motivos(no), ["no_interesa"]);
  assert.deepEqual(motivos(no, { mesesNoInteresa: 0 }), []);
});

test("lo que decide una persona en la app manda sobre las notas anteriores", () => {
  const baja = { seguimientos: [nota(300, "ya me bloqueó de WhatsApp")] };
  assert.deepEqual(motivos(baja), ["no_contactar"]);
  assert.deepEqual(motivos({ ...baja, bloqueo: { activo: false, detalle: "", nota: null, dia: hace(5) } }), []);
  assert.deepEqual(motivos({ seguimientos: [nota(40, "me bloqueó")], bloqueo: { activo: false, detalle: "", nota: null, dia: hace(50) } }), ["no_contactar"], "una nota nueva vuelve a bloquear");
  assert.deepEqual(motivos({ bloqueo: { activo: true, detalle: "Se marcó en la app", nota: null, dia: hace(5) } }), ["no_contactar"]);
});

test("un solo registro representa al teléfono", () => {
  const registro = (d: Partial<Expediente>) => ver(d).registro.id;
  const varias = [cotizacion({ id: "a" }), cotizacion({ id: "b", fase: "negociacion", categorias: ["COLPOSCOPIO"], dia: hace(400) }), cotizacion({ id: "c", fase: "decisión en proceso" })];
  assert.equal(registro({ cotizaciones: varias }), "b", "primero la fase");
  assert.equal(registro({ cotizaciones: [cotizacion({ id: "a", categorias: ["COLPOSCOPIO"], dia: hace(40) }), cotizacion({ id: "b", dia: hace(400) })] }), "b", "después la prioridad");
  assert.equal(registro({ cotizaciones: [cotizacion({ id: "a", dia: hace(400) }), cotizacion({ id: "b", dia: hace(50) })] }), "b", "después lo más reciente");
  assert.equal(registro({ cotizaciones: [cotizacion({ cerrada: true }), cotizacion({ id: "q2", descartada: true }), cotizacion({ id: "q3", fase: "No concretado" })] }), "c1", "solo cotizaciones abiertas");
  assert.deepEqual(mejorCategoria(["CONSUMIBLES", "MONITOR DE PACIENTE", "Ultrasonidos portátiles"]), { categoria: "Ultrasonidos portátiles", familia: "Ultrasonido", prioridad: 1 });
});

test("el turno sigue el orden de la metodología", () => {
  const p2 = { categorias: ["COLPOSCOPIO"] };
  assert.equal(ver({ cotizaciones: [cotizacion()] }).turno, 1);
  assert.equal(ver({ pedidos: [pedido()] }).turno, 2);
  assert.equal(ver({}).turno, 3);
  assert.equal(ver({ cotizaciones: [cotizacion(p2)] }).turno, 4);
  assert.equal(ver({ pedidos: [pedido(p2)] }).turno, 5);
  assert.equal(ver({ contactos: [contacto({ categoria: "COLPOSCOPIO" })] }).turno, 6);
  const viejo = { contactos: [contacto({ dia: hace(800) })] };
  assert.equal(ver(viejo).turno, 3);
  assert.equal(ver(viejo, { mesesLeadViejo: 24 }).turno, 7);
  assert.equal(ver({ cotizaciones: [cotizacion({ dia: hace(800) })] }, { mesesLeadViejo: 24 }).turno, 1, "solo mueve leads");
});

test("cada nota se lee como lo que es", () => {
  const leer = (observaciones: string | null, motivo = "Seguimiento automático") => { const n = leerNota({ motivo, observaciones }); return n.senal ?? n.clase; };
  for (const t of [
    "Prospecto: Juan creado", "El Pedido A-1 cambió a entregado", "Se reasignó el prospecto", "Certeza de la oportunidad: 10 -> 50", "Teléfono: 5543219876 -> 5543219877",
    "Nuevo pendiente asignado como: Llamada", "Cotizado con certeza de 50", null, "",
  ]) assert.equal(leer(t), "sistema", String(t));
  assert.equal(leer("Se envió mensaje WhatsApp el dia Febrero 21, 2023, Si no le interesa responda BAJA"), "plantilla");
  assert.equal(leer("no responde llamada"), "persona", "la etiqueta de automático no basta");
  assert.equal(leer(null, "Se realizo la llamada"), "persona");
  for (const [t, esperado] of [
    ["nos bloqueó de WhatsApp", "no_contactar"], ["pide que no se le vuelva a llamar", "no_contactar"], ["contestó: BAJA", "no_contactar"], ["El Dr bloqueó mis llamadas", "no_contactar"], ["ya no quiere que le insistamos", "no_contactar"],
    ["NO ENTRAN LLAMADAS Y NOS BLOQUEO, SOLO POR WHATSAPP", "no_contactar"], ["que ya no se le moleste", "no_contactar"],
    ["VAN A DAR DE BAJA EL EQUIPO POR OBSOLESCENCIA", "persona"], ["no quiere que le llame, mejor mensaje de WhatsApp", "persona"], ["pidió que no se le marque, que sea por WhatsApp", "persona"], ["dice que no le molesta que le llame", "persona"],
    ["Hola doctor, si no desea que lo contacten responda baja", "persona"],
    ["número equivocado", "numero_inexistente"], ["FUERA DE SERVICIO", "numero_inexistente"], ["Se descarto el prospecto Ana por datos incorrectos", "numero_inexistente"], ["no existe el tel, se le manda correo", "numero_inexistente"], ["fuera de servicio, le mandé whatsapp y sí le llega", "persona"],
    ["Se descarto el prospecto Ana por no es del ramo", "no_es_del_ramo"], ["NO SE DEDICA AL RAMO MEDICO", "no_es_del_ramo"], ["no es del ramo pero lo quiere para su esposa", "persona"], ["no pertenece al ramo médico pero sus hijas son doctoras", "persona"],
    ["ya adquirió el equipo", "ya_compro"], ["dr. menciona que ya adquirió un equipo", "ya_compro"], ["llamar para saber si ya compró", "persona"], ["ya compró y no busca nada más", "ya_compro"], ["el electrocauterio ya lo adquirió y queda pendiente el desfibrilador", "persona"], ["ya compró el colposcopio pero sigue interesado en el ultrasonido", "persona"],
    ["Fase: cotizado → No concretado · Motivo de no concretado: no interesado", "no_interesa"], ["ya no lo requiere", "no_interesa"], ["no interesada", "no_interesa"], ["ya no va a comprar nada", "no_interesa"], ["No está muy interesado", "no_interesa"], ["ella no es la interesada, es su hijo", "persona"],
    ["no quiere nada de créditos ni financiamientos", "persona"], ["sí le interesa, manda datos", "persona"],
    ['Se completó el pendiente "ya no le interesa" - "revisar" con: sigue interesado, cotizar', "persona"],
    ['Se completó el pendiente "Primer contacto" - "Pendiente" con: menciona que no es de su interés', "no_interesa"],
  ] as const) assert.equal(leer(t, "Llamada"), esperado, t);
});

test("lo que pasó con los envíos de esta app también cuenta", () => {
  assert.deepEqual(motivos({ chat: { dia: hace(5), entra: true } }), ["actividad_reciente"]);
  assert.match(ver({ chat: { dia: hace(5), entra: false } }).razones[0]!.detalle, /Se le contestó por WhatsApp/);
  // Si un ejecutivo lo trabajó después, manda su nota.
  assert.match(ver({ chat: { dia: hace(20), entra: true }, seguimientos: [nota(3, "se le llamó")] }).razones[0]!.detalle, /hace 3 días/);
  assert.deepEqual(motivos({ fallo: { dia: hace(200), codigo: 131026 } }), ["numero_inexistente"], "sin WhatsApp no se vuelve a intentar");
  assert.deepEqual(motivos({ fallo: { dia: hace(50), codigo: 131026 }, cotizaciones: [cotizacion({ dia: hace(40) })] }), [], "volvió a cotizar: puede que ya tenga");
  assert.deepEqual(motivos({ fallo: { dia: hace(3), codigo: 131049 } }), ["envio_fallido"]);
  assert.deepEqual(motivos({ comparacion: hace(59) }), ["comparacion"]);
  assert.deepEqual(motivos({ comparacion: hace(60) }), []);
  assert.deepEqual(motivos({ fallo: { dia: hace(8), codigo: 131049 } }), []);
});

test("la lista es de un día hábil", () => {
  assert.equal(diaHabil("2026-12-30"), "2026-12-30");
  assert.equal(diaHabil("2027-01-02"), "2027-01-04");
  assert.equal(diaHabil("2027-01-03"), "2027-01-04");
  // Festivos: de fecha fija, los que se recorren al lunes y el cambio de gobierno.
  for (const [dia, habil] of [["2027-01-01", "2027-01-04"], ["2027-02-01", "2027-02-02"], ["2027-02-05", "2027-02-05"], ["2027-03-15", "2027-03-16"], ["2027-09-16", "2027-09-17"], ["2027-11-15", "2027-11-16"], ["2026-12-25", "2026-12-28"], ["2030-10-01", "2030-10-02"], ["2027-10-01", "2027-10-01"]] as const) assert.equal(diaHabil(dia), habil, dia);
});
