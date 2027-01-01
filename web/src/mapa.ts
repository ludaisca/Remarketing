import {
  BanIcon, BriefcaseBusinessIcon, CalendarCheck2Icon, CalendarRangeIcon, ChartNoAxesColumnIcon, ClipboardCheckIcon, CloudDownloadIcon, DatabaseIcon, FileTextIcon, FunnelIcon, HouseIcon, ImagesIcon, ListOrderedIcon, type LucideIcon, MegaphoneIcon,
  MessageSquareTextIcon, MessagesSquareIcon, NotebookPenIcon, PackageIcon, PaletteIcon, HistoryIcon, ScaleIcon, SendIcon, SettingsIcon, SlidersHorizontalIcon, SmartphoneIcon, SparklesIcon, StethoscopeIcon, TagsIcon, UserRoundCogIcon,
  UserRoundXIcon, UsersRoundIcon,
} from "lucide-react";

export interface Lugar { a: string; nombre: string; icono: LucideIcon; palabras?: string; soloAdmin?: boolean; cuenta?: "lista" | "fila" | "fuera" }
export interface Area { id: string; nombre: string; icono: LucideIcon; lugares: Lugar[] }

/** Toda la app en nueve lugares. De aquí salen el menú, las pestañas de cada página y la búsqueda. */
export const AREAS: Area[] = [
  { id: "inicio", nombre: "Inicio", icono: HouseIcon, lugares: [{ a: "/", nombre: "Inicio", icono: HouseIcon, palabras: "resumen panel" }] },
  { id: "chats", nombre: "Chats", icono: MessagesSquareIcon, lugares: [{ a: "/chats", nombre: "Chats", icono: MessagesSquareIcon, palabras: "respuestas mensajes conversaciones" }] },
  {
    id: "seleccion", nombre: "Selección", icono: FunnelIcon, lugares: [
      { a: "/seleccion/lista", nombre: "Lista del día", icono: CalendarCheck2Icon, cuenta: "lista" },
      { a: "/seleccion/fila", nombre: "En la fila", icono: ListOrderedIcon, cuenta: "fila" },
      { a: "/seleccion/fuera", nombre: "Quedan fuera", icono: UserRoundXIcon, cuenta: "fuera", palabras: "excluidos motivos" },
      { a: "/seleccion/revision", nombre: "Revisión", icono: ClipboardCheckIcon, palabras: "casos a mano" },
      { a: "/seleccion/reglas", nombre: "Reglas", icono: SlidersHorizontalIcon, palabras: "turnos por día" },
    ],
  },
  {
    id: "mensajes", nombre: "Mensajes", icono: MegaphoneIcon, lugares: [
      { a: "/copys", nombre: "Copys", icono: MessageSquareTextIcon, palabras: "textos plantillas" },
      { a: "/artes", nombre: "Artes", icono: ImagesIcon, palabras: "imágenes" },
      { a: "/equipos", nombre: "Equipos", icono: StethoscopeIcon, palabras: "productos precios empresas logos" },
    ],
  },
  {
    id: "envios", nombre: "Envíos", icono: SendIcon, lugares: [
      { a: "/envios/hoy", nombre: "Hoy", icono: SendIcon, palabras: "encender pausar campañas enviar avance" },
      { a: "/envios/mensajes", nombre: "Mensajes que salen", icono: MessageSquareTextIcon, palabras: "plantillas aprobadas elegir" },
      { a: "/envios/historial", nombre: "Historial", icono: HistoryIcon, palabras: "enviados resultados entregados respondieron" },
    ],
  },
  {
    id: "resultados", nombre: "Resultados", icono: ChartNoAxesColumnIcon, lugares: [
      { a: "/resultados/resumen", nombre: "Resumen", icono: ChartNoAxesColumnIcon, palabras: "ventas cotizaciones medir comparación sirve embudo" },
      { a: "/resultados/comparar", nombre: "Qué funciona mejor", icono: ScaleIcon, palabras: "comparar mensaje equipo número esfera" },
      { a: "/resultados/semanas", nombre: "Por semana", icono: CalendarRangeIcon, palabras: "reporte semanal" },
    ],
  },
  {
    id: "whatsapp", nombre: "WhatsApp", icono: SmartphoneIcon, lugares: [
      { a: "/numeros", nombre: "Números", icono: SmartphoneIcon, palabras: "conectar meta colibly" },
      { a: "/bajas", nombre: "No contactar", icono: BanIcon, palabras: "bajas bloqueados" },
    ],
  },
  {
    id: "datos", nombre: "Datos de Limenka", icono: DatabaseIcon, lugares: [
      { a: "/datos/contactos", nombre: "Contactos", icono: UsersRoundIcon },
      { a: "/datos/cotizaciones", nombre: "Cotizaciones", icono: FileTextIcon },
      { a: "/datos/seguimientos", nombre: "Seguimientos", icono: NotebookPenIcon },
      { a: "/datos/pedidos", nombre: "Pedidos", icono: PackageIcon },
      { a: "/datos/ejecutivos", nombre: "Ejecutivos", icono: BriefcaseBusinessIcon },
      { a: "/descargas", nombre: "Descargas", icono: CloudDownloadIcon, palabras: "token actualizar" },
    ],
  },
  {
    id: "ajustes", nombre: "Ajustes", icono: SettingsIcon, lugares: [
      { a: "/personalizacion", nombre: "Personalización", icono: PaletteIcon, palabras: "color tema oscuro claro apariencia letra" },
      { a: "/etiquetas", nombre: "Etiquetas", icono: TagsIcon },
      { a: "/ia", nombre: "Inteligencia artificial", icono: SparklesIcon, soloAdmin: true, palabras: "gasto google calificar" },
      { a: "/usuarios", nombre: "Usuarios", icono: UserRoundCogIcon, soloAdmin: true },
    ],
  },
];

const dentro = (camino: string, a: string) => (a === "/" ? camino === "/" : camino === a || camino.startsWith(`${a}/`));
/** En qué área y lugar está una dirección, y si es la lista o algo que se abrió desde ella. */
export function ubicar(camino: string): { area: Area; lugar: Lugar; exacto: boolean } {
  for (const area of AREAS) for (const lugar of area.lugares) if (dentro(camino, lugar.a)) return { area, lugar, exacto: camino === lugar.a };
  return { area: AREAS[0]!, lugar: AREAS[0]!.lugares[0]!, exacto: true };
}
export const visibles = (area: Area, admin: boolean) => area.lugares.filter((l) => admin || !l.soloAdmin);
