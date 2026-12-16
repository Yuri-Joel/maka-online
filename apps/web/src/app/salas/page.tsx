import { RoomsView } from "@/components/studio/RoomsView";

// Só de cliente (sessão e criação de salas no browser).
export const instant = false;

export default function SalasPage() {
  return <RoomsView />;
}
