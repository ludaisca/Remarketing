import { ReplyIcon } from "lucide-react";
import { Fragment } from "react";
import { PIE, VARIABLE } from "../../../servidor/copys/revisar";
import { urlImagen } from "./comun";

// Los colores son los de WhatsApp en modo claro, no los de la app: así lo ve
// quien lo recibe.
export function VistaWhatsApp({ cuerpo, botones, imagen, corta, sinPie }: { cuerpo: string; botones: string[]; imagen: string | null; corta?: boolean; sinPie?: boolean }) {
  return (
    <div className="grid w-full max-w-80 gap-1 text-[14px] leading-snug text-[#111b21]">
      <div className="overflow-hidden rounded-lg rounded-tl-none bg-white shadow-sm">
        {imagen && <img src={urlImagen(imagen)} alt="" loading="lazy" className="w-full p-1 [border-radius:10px]" />}
        <div className="grid gap-1.5 px-2.5 pt-1.5 pb-2">
          <p className={corta ? "line-clamp-[9] break-words whitespace-pre-wrap" : "break-words whitespace-pre-wrap"}>{conFormato((cuerpo || "Escribe el mensaje…").replaceAll(VARIABLE, "Laura"))}</p>
          {!sinPie && <p className="text-[12.5px] text-[#667781]">{PIE}</p>}
        </div>
      </div>
      {botones.filter(Boolean).map((b, i) => (
        <div key={i} className="flex items-center justify-center gap-1.5 rounded-lg bg-white px-2 py-2 font-medium text-[#007a8f] shadow-sm"><ReplyIcon className="size-4 shrink-0" /><span className="truncate">{b}</span></div>
      ))}
    </div>
  );
}

/** *negritas* y _cursivas_, como las muestra WhatsApp. */
export const conFormato = (t: string) => t.split(/(\*[^*\n]+\*|_[^_\n]+_)/).map((x, i) => {
  if (/^\*.+\*$/.test(x)) return <strong key={i}>{x.slice(1, -1)}</strong>;
  return /^_.+_$/.test(x) ? <em key={i}>{x.slice(1, -1)}</em> : <Fragment key={i}>{x}</Fragment>;
});

export const Chat = ({ children }: { children: React.ReactNode }) => <div className="flex justify-center bg-[#efeae2] p-4">{children}</div>;
