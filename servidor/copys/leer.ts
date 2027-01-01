import type { Fragment } from "postgres";
import type { Bd } from "../bd.js";
import { columnasDeEquipo } from "../rutas/equipos.js";
import { type Enfoque, type Equipo, type Hallazgo, revisar, type Segmento } from "./revisar.js";

export interface PlantillaDeCopy { id: number; waba_id: string; nombre: string; estado: string; categoria: string | null; motivo: string | null; calidad: string | null; usar: boolean; enviada_en: string }
export interface FilaDeCopy {
  id: number; empresa: number; empresa_nombre: string; equipo: number; segmento: Segmento; enfoque: Enfoque; cuerpo: string; botones: string[]; imagen: string | null; precio: number | null;
  origen: "ia" | "persona"; revision: { hallazgos: Hallazgo[]; en: string } | null; archivado: boolean; creado_por: string; creado_en: string; datos: Equipo; plantillas: PlantillaDeCopy[];
}

// Una plantilla en uno de estos estados ya no cuenta: el texto se puede volver a cambiar.
export const MUERTAS = ["REJECTED", "DELETED"];

/** El copy como se enseña, con lo que hoy habría que corregirle. */
export const conHallazgos = ({ datos, ...f }: FilaDeCopy, hoy: string) => ({
  ...f, equipo_nombre: datos.nombre, hallazgos: revisar(f, datos, hoy), editable: f.plantillas.every((p) => MUERTAS.includes(p.estado)),
});

export async function leerCopys(bd: Bd, filtro: Fragment): Promise<FilaDeCopy[]> {
  return bd<FilaDeCopy[]>`
    select c.id, c.empresa, m.nombre as empresa_nombre, c.equipo, c.segmento, c.enfoque, c.cuerpo, c.botones, c.imagen, c.origen,
      (select a.precio::float8 from artes a where c.imagen in (a.cuadrado, a.horizontal) order by a.id desc limit 1) as precio, c.revision, c.archivado, c.creado_por, c.creado_en,
      (select to_jsonb(x) from (select ${columnasDeEquipo(bd)}) x) as datos,
      coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'waba_id', p.waba_id, 'nombre', p.nombre, 'estado', p.estado, 'categoria', p.categoria, 'motivo', p.motivo, 'calidad', p.calidad, 'usar', p.usar_desde is not null,
        'enviada_en', p.enviada_en) order by p.id desc) from plantillas p where p.copy = c.id), '[]') as plantillas
    from copys c join empresas m on m.id = c.empresa join equipos e on e.id = c.equipo where ${filtro} order by c.id desc limit 500`;
}
