import { cn } from "cn";
import { ImagePlusIcon } from "lucide-react";
import { type ReactNode, useRef } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { Enfoque, Equipo as DatosDeEquipo, Hallazgo, Segmento } from "../../../servidor/copys/revisar";
import { ErrorApi, subir } from "../api";
import { useEnvio } from "../estado";
import { Aviso, type Tono } from "../piezas";

export interface Equipo extends DatosDeEquipo { id: number; sku: string | null; fotos: string[]; actualizado_en: string; copys: number }
export interface Empresa { id: number; nombre: string; color: string; logo: string | null }
export interface Plantilla { id: number; waba_id: string; nombre: string; estado: string; motivo: string | null; calidad: string | null; enviada_en: string }
export interface Copy {
  id: number; empresa: number; empresa_nombre: string; equipo: number; equipo_nombre: string; segmento: Segmento; enfoque: Enfoque; cuerpo: string; botones: string[]; imagen: string | null;
  precio: number | null; origen: "ia" | "persona"; revision: { hallazgos: Hallazgo[]; en: string } | null; archivado: boolean; creado_por: string; creado_en: string; hallazgos: Hallazgo[];
  editable: boolean; plantillas: Plantilla[];
}
export interface Arte {
  id: number; nombre: string; empresa: number | null; equipo: number | null; equipo_nombre: string | null; origen: "compuesto" | "subido"; cuadrado: string | null; horizontal: string | null;
  receta: unknown; precio: number | null; archivado: boolean; creado_por: string; creado_en: string; aviso: string | null;
}

export const SEGMENTO: Record<Segmento, string> = { lead: "Lead", cotizado: "Cotizado", negociacion: "En negociación", cliente: "Cliente" };
export const ENFOQUE: Record<Enfoque, string> = { precio: "Precio primero", uso: "Una ventaja", pregunta: "Pregunta" };
export const ESTADO_META: Record<string, [string, Tono]> = {
  PENDING: ["En revisión de Meta", "azul"], IN_APPEAL: ["En apelación", "azul"], APPROVED: ["Aprobada por Meta", "bien"], REJECTED: ["Rechazada por Meta", "mal"],
  PAUSED: ["En pausa por calidad", "ojo"], DISABLED: ["Desactivada por Meta", "mal"], DELETED: ["Ya no está en Meta", "nada"],
};
export const MOTIVO_META: Record<string, string> = {
  INVALID_FORMAT: "El formato no le gustó a Meta: revisa el nombre, los espacios y los botones.", TAG_CONTENT_MISMATCH: "Meta dice que el contenido no corresponde a la categoría.",
  ABUSIVE_CONTENT: "Meta lo consideró contenido abusivo.", SCAM: "Meta lo consideró engañoso.", PROMOTIONAL: "Meta rechazó lo que promociona.", INCORRECT_CATEGORY: "La categoría no corresponde.",
};

export const urlImagen = (id: string) => `/api/imagenes/${id}`;
export const Foto = ({ id, alt, className }: { id: string; alt: string; className?: string }) => <img src={urlImagen(id)} alt={alt} loading="lazy" className={cn("bg-white object-contain", className)} />;

/** Achica la imagen en el navegador antes de subirla y la deja en JPG, o en PNG si tiene transparencia. */
export const subirImagen = async (archivo: Blob, lado?: number) => subir<{ id: string; ancho: number; alto: number }>("/imagenes", await achicar(archivo, lado));
export async function achicar(archivo: Blob, lado = 1600): Promise<Blob> {
  const img = await createImageBitmap(archivo).catch(() => {
    throw new ErrorApi(0, "No se pudo abrir la imagen. Usa un archivo JPG, PNG o WebP.");
  });
  const escala = Math.min(1, lado / Math.max(img.width, img.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.max(1, Math.round(img.width * escala));
  lienzo.height = Math.max(1, Math.round(img.height * escala));
  const c = lienzo.getContext("2d", { willReadFrequently: true })!;
  c.imageSmoothingQuality = "high";
  c.drawImage(img, 0, 0, lienzo.width, lienzo.height);
  const transparente = archivo.type !== "image/jpeg" && c.getImageData(0, 0, lienzo.width, lienzo.height).data.some((v, i) => i % 4 === 3 && v < 250);
  return aArchivo(lienzo, transparente ? "image/png" : "image/jpeg");
}
export const aArchivo = (lienzo: HTMLCanvasElement, tipo: "image/png" | "image/jpeg") =>
  new Promise<Blob>((listo, falla) => lienzo.toBlob((b) => (b ? listo(b) : falla(new ErrorApi(0, "No se pudo preparar la imagen."))), tipo, 0.9));

/** Botón que elige un archivo, lo sube y entrega su identificador. */
export function SubirImagen({ children, varias, lado, alSubir }: { children: ReactNode; varias?: boolean; lado?: number; alSubir: (i: { id: string; ancho: number; alto: number }) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const { ocupado, error, hacer } = useEnvio();
  return (
    <div className="grid gap-2">
      <label className={cn(buttonVariants({ variant: "outline", size: "sm" }), "cursor-pointer justify-self-start has-focus-visible:ring-3 has-focus-visible:ring-ring/50", ocupado && "pointer-events-none opacity-50")}>
        {ocupado ? <Spinner data-icon="inline-start" /> : <ImagePlusIcon data-icon="inline-start" />}{children}
        <input
          ref={entrada} type="file" accept="image/jpeg,image/png,image/webp" multiple={varias} disabled={ocupado} className="sr-only"
          onChange={(e) => {
            const archivos = [...(e.target.files ?? [])];
            void hacer(async () => {
              for (const a of archivos) alSubir(await subirImagen(a, lado));
            }).finally(() => { if (entrada.current) entrada.current.value = ""; });
          }}
        />
      </label>
      {error && <Aviso tono="error">{error}</Aviso>}
    </div>
  );
}
