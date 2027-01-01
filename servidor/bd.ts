import { readdir, readFile } from "node:fs/promises";
import postgres from "postgres";

export type Bd = postgres.Sql<{}>;

export function conectar(url: string): Bd {
  // Compilar cada consulta (JIT) tarda varias veces más que hacerla: aquí todas son cortas.
  return postgres(url, { max: 10, onnotice: () => {}, connection: { jit: "off" as never } });
}

const CANDADO_MIGRACIONES = 72_001;

// Archivos .sql en orden, cada uno en su transacción. El candado evita que dos
// contenedores (el viejo y el nuevo durante un despliegue) migren a la vez.
export async function migrar(bd: Bd, carpeta: URL = new URL("./migraciones/", import.meta.url)): Promise<string[]> {
  const conexion = await bd.reserve();
  const aplicadas: string[] = [];
  try {
    await conexion`select pg_advisory_lock(${CANDADO_MIGRACIONES})`;
    await conexion`create table if not exists migraciones (nombre text primary key, aplicada_en timestamptz not null default now())`;
    const hechas = new Set((await conexion<{ nombre: string }[]>`select nombre from migraciones`).map((f) => f.nombre));
    const archivos = (await readdir(carpeta)).filter((a) => a.endsWith(".sql")).sort();
    for (const archivo of archivos) {
      if (hechas.has(archivo)) continue;
      const texto = await readFile(new URL(archivo, carpeta), "utf8");
      await conexion`begin`;
      try {
        await conexion.unsafe(texto);
        await conexion`insert into migraciones (nombre) values (${archivo})`;
        await conexion`commit`;
      } catch (error) {
        await conexion`rollback`;
        throw error;
      }
      aplicadas.push(archivo);
    }
  } finally {
    await conexion`select pg_advisory_unlock(${CANDADO_MIGRACIONES})`.catch(() => {});
    conexion.release();
  }
  return aplicadas;
}

/**
 * Corre `f` solo si nadie más tiene el candado, y dice si lo hizo. Durante un despliegue conviven
 * el contenedor viejo y el nuevo; el candado vive en una conexión propia y se
 * suelta solo si el proceso muere.
 */
export async function conCandado(url: string, candado: number, f: () => Promise<void>): Promise<boolean> {
  const guardia = postgres(url, { max: 1, max_lifetime: null, onnotice: () => {} });
  try {
    const [c] = await guardia<{ libre: boolean }[]>`select pg_try_advisory_lock(${candado}) as libre`;
    if (c?.libre) await f();
    return c?.libre ?? false;
  } finally {
    await guardia.end({ timeout: 5 });
  }
}
