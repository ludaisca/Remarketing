import postgres from "postgres";
import { crearApp } from "../servidor/app.js";
import { conectar, migrar } from "../servidor/bd.js";
import { Ayudante } from "../servidor/chats/ayudante.js";
import { Cifrado } from "../servidor/cifrado.js";
import { ClienteColibly } from "../servidor/colibly/cliente.js";
import type { Config } from "../servidor/config.js";
import { Cartero } from "../servidor/envios/cartero.js";
import { ClienteGoogle } from "../servidor/ia/google.js";
import { IA } from "../servidor/ia/ia.js";
import { Motor } from "../servidor/limenka/motor.js";
import { ClienteMeta } from "../servidor/meta/cliente.js";
import { Vigilante } from "../servidor/meta/vigilante.js";
import { Calculadora } from "../servidor/seleccion/calculadora.js";
import { ColiblyFalso } from "./colibly-falso.js";
import { GoogleFalso } from "./google-falso.js";
import { type Datos, LimenkaFalso } from "./limenka-falso.js";
import { MetaFalso } from "./meta-falso.js";

const BASE = process.env.BD_PRUEBAS;
if (!BASE) throw new Error("Falta BD_PRUEBAS: la dirección de un Postgres desechable.");

/** Una base recién creada, un Limenka simulado y la app completa. */
export async function montar(datos: Datos, ahora?: () => Date) {
  const nombre = `prueba_${process.pid}_${Math.random().toString(36).slice(2, 8)}`;
  const admin = postgres(BASE!, { max: 1, onnotice: () => {} });
  await admin.unsafe(`create database ${nombre}`);
  const direccion = new URL(BASE!);
  direccion.pathname = `/${nombre}`;
  const bdUrl = direccion.toString();
  const bd = conectar(bdUrl);
  await migrar(bd);
  const limenka = new LimenkaFalso(datos);
  const limenkaUrl = await limenka.abrir();
  const metaFalso = new MetaFalso();
  const metaUrl = await metaFalso.abrir();
  const coliblyFalso = new ColiblyFalso();
  const coliblyUrl = await coliblyFalso.abrir();
  const google = new GoogleFalso();
  const googleUrl = await google.abrir();
  const config: Config = {
    puerto: 0, bdUrl, claveCifrado: "clave-de-prueba-de-treinta-y-dos-o-mas", adminUsuario: "admin@prueba.mx", adminClave: "contraseña-larga-1",
    limenkaUrl, limenkaSimultaneas: 4, metaUrl, coliblyUrl, googleUrl, cookieSegura: true,
  };
  const cifrado = new Cifrado(config.claveCifrado);
  const nuevoMotor = () => new Motor({ bd, bdUrl, cifrado, limenkaUrl, simultaneas: 4, espera: 5 });
  const motor = nuevoMotor();
  const calculadora = new Calculadora({ bd, bdUrl, ...(ahora ? { ahora } : {}) });
  const meta = new ClienteMeta({ url: metaUrl, espera: 5 });
  const colibly = new ClienteColibly({ url: coliblyUrl, espera: 5, pausa: 0 });
  const conexiones = { bd, bdUrl, cifrado, meta, colibly };
  const vigilante = new Vigilante(conexiones);
  const ia = new IA({ bd, cifrado, google: new ClienteGoogle({ url: googleUrl, espera: 5 }) });
  const ayudante = new Ayudante({ ...conexiones, ia, calma: 0 });
  // No se inicia: cada prueba le pide sus pasos.
  const cartero = new Cartero({ ...conexiones, ...(ahora ? { ahora } : {}) });
  const app = crearApp({ bd, cifrado, motor, calculadora, meta, colibly, vigilante, ayudante, cartero, ia, config, carpetaWeb: null, ...(ahora ? { ahora } : {}) });
  let galleta = "";
  const pedir = async (metodo: string, ruta: string, cuerpo?: unknown, extra: Record<string, string> = {}) => {
    const r = await app.request(`http://app.prueba${ruta}`, {
      method: metodo,
      headers: { host: "app.prueba", origin: "http://app.prueba", cookie: galleta, ...(cuerpo ? { "content-type": "application/json" } : {}), ...extra },
      // Un texto o un archivo se manda tal cual.
      ...(cuerpo ? { body: typeof cuerpo === "string" || cuerpo instanceof Uint8Array ? (cuerpo as string | Uint8Array<ArrayBuffer>) : JSON.stringify(cuerpo) } : {}),
    });
    const texto = await r.text();
    return { estado: r.status, cabeceras: r.headers, texto, json: texto.startsWith("{") ? JSON.parse(texto) : null };
  };
  const entrar = async (usuario = config.adminUsuario, clave = config.adminClave) => {
    const r = await pedir("POST", "/api/sesion", { usuario, clave });
    galleta = r.cabeceras.get("set-cookie")?.split(";")[0] ?? "";
    return r;
  };
  const conectarToken = () => bd`update conexion set token_cifrado = ${cifrado.cifrar(limenka.token)}, auto_activa = false`;
  const ultima = async () => (await bd`select * from descargas order by id desc limit 1`)[0]!;
  const cuenta = async (tabla: string) => (await bd`select count(*)::int as n, count(*) filter (where ausente)::int as ausentes from ${bd(tabla)}`)[0] as { n: number; ausentes: number };
  const cerrar = async () => {
    await Promise.all([motor.detener(), calculadora.detener(), vigilante.detener(), ayudante.detener(), cartero.detener()]);
    await Promise.all([limenka.cerrar(), metaFalso.cerrar(), coliblyFalso.cerrar(), google.cerrar()]);
    await bd.end({ timeout: 2 });
    await admin.unsafe(`drop database ${nombre} with (force)`);
    await admin.end();
  };
  return { bd, limenka, meta: metaFalso, colibly: coliblyFalso, google, vigilante, ayudante, cartero, motor, calculadora, nuevoMotor, config, pedir, entrar, conectarToken, ultima, cuenta, cerrar, olvidarSesion: () => { galleta = ""; }, galleta: () => galleta };
}
