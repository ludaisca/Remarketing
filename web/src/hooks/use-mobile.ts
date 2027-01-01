import { useSyncExternalStore } from "react";

const angosta = matchMedia("(max-width: 767px)");
const suscribir = (f: () => void) => {
  angosta.addEventListener("change", f);
  return () => angosta.removeEventListener("change", f);
};

export const useIsMobile = (): boolean => useSyncExternalStore(suscribir, () => angosta.matches);
