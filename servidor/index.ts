import { serve } from "@hono/node-server";
import { fileURLToPath } from "node:url";
import { crearApp } from "./app.js";
import { conectar, migrar } from "./bd.js";
import { Ayudante } from "./chats/ayudante.js";
import { Cifrado } from "./cifrado.js";
import { ClienteColibly } from "./colibly/cliente.js";
import { leerConfig } from "./config.js";
import { Cartero } from "./envios/cartero.js";
import { ClienteGoogle } from "./ia/google.js";
import { IA } from "./ia/ia.js";
import { Motor } from "./limenka/motor.js";
import { ClienteMeta } from "./meta/cliente.js";
import { Vigilante } from "./meta/vigilante.js";
import { Calculadora } from "./seleccion/calculadora.js";

const config = leerConfig();
const bd = conectar(config.bdUrl);
const nuevas = await migrar(bd);
if (nuevas.length) console.log("[bd] migraciones aplicadas:", nuevas.join(", "));

const cifrado = new Cifrado(config.claveCifrado);
const motor = new Motor({ bd, bdUrl: config.bdUrl, cifrado, limenkaUrl: config.limenkaUrl, simultaneas: config.limenkaSimultaneas });
const calculadora = new Calculadora({ bd, bdUrl: config.bdUrl });
const meta = new ClienteMeta({ url: config.metaUrl });
const colibly = new ClienteColibly({ url: config.coliblyUrl });
const conexiones = { bd, bdUrl: config.bdUrl, cifrado, meta, colibly };
const vigilante = new Vigilante(conexiones);
const ia = new IA({ bd, cifrado, google: new ClienteGoogle({ url: config.googleUrl }) });
const ayudante = new Ayudante({ ...conexiones, ia });
const cartero = new Cartero(conexiones);
const app = crearApp({ bd, cifrado, motor, calculadora, meta, colibly, vigilante, ayudante, cartero, ia, config, carpetaWeb: fileURLToPath(new URL("./web", import.meta.url)) });

const servidor = serve({ fetch: app.fetch, port: config.puerto, hostname: "0.0.0.0" }, (i) => console.log(`[http] escuchando en ${i.port}`));
motor.iniciar();
calculadora.iniciar();
vigilante.iniciar();
ayudante.iniciar();
cartero.iniciar();

let cerrando = false;
async function cerrar(senal: string) {
  if (cerrando) return;
  cerrando = true;
  console.log(`[http] ${senal}: cerrando`);
  // Docker mata el proceso a los 10 s; lo que falte se reanuda.
  setTimeout(() => process.exit(0), 9000).unref();
  servidor.close();
  await Promise.all([motor.detener(), calculadora.detener(), vigilante.detener(), ayudante.detener(), cartero.detener()]);
  await bd.end({ timeout: 3 });
  process.exit(0);
}
process.on("SIGTERM", () => void cerrar("SIGTERM"));
process.on("SIGINT", () => void cerrar("SIGINT"));
