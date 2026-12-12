import LutadorLoader from "./LutadorLoader";

// Ecrã só de cliente (WebGL e sessão no browser).
export const instant = false;

export default function LutadorPage() {
  return <LutadorLoader />;
}
