"use client";

import { useEffect } from "react";

/**
 * Regista o service worker (só em produção: em desenvolvimento a cache atrapalhava o recarregar do Next).
 * Em desenvolvimento, apaga um que tenha ficado de antes.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
      return;
    }
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}
