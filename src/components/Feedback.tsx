"use client";

// Notifications et confirmations intégrées à la page (aucune boîte de dialogue native du navigateur).
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

interface ConfirmOptions {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
}

interface FeedbackApi {
  toast: (message: string, kind?: "ok" | "err") => void;
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  copy: (text: string, message?: string) => Promise<void>;
}

const Ctx = createContext<FeedbackApi | null>(null);

export function useFeedback() {
  const api = useContext(Ctx);
  if (!api) throw new Error("useFeedback hors de <FeedbackProvider>");
  return api;
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; kind: "ok" | "err" }[]>([]);
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextId = useRef(0);

  const toast = useCallback((message: string, kind: "ok" | "err" = "ok") => {
    const id = ++nextId.current;
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "err" ? 6000 : 3000);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })), []);

  const copy = useCallback(
    async (text: string, message = "Lien copié") => {
      try {
        await navigator.clipboard.writeText(text);
        toast(message);
      } catch {
        toast("Copie impossible : le navigateur l'a refusée", "err");
      }
    },
    [toast],
  );

  useEffect(() => {
    const d = dialogRef.current;
    if (pending && d && !d.open) d.showModal();
  }, [pending]);

  const close = (ok: boolean) => {
    pending?.resolve(ok);
    dialogRef.current?.close();
    setPending(null);
  };

  return (
    <Ctx.Provider value={{ toast, confirm, copy }}>
      {children}
      <dialog ref={dialogRef} className="dialog" aria-labelledby="confirm-title" onCancel={() => close(false)}>
        {pending && (
          <div className="dialog-body">
            <h2 id="confirm-title" className="dialog-title">
              {pending.title}
            </h2>
            {pending.message && <div>{pending.message}</div>}
            <div className="dialog-actions">
              <button type="button" className="btn" onClick={() => close(false)} autoFocus>
                Annuler
              </button>
              <button type="button" className={`btn ${pending.danger ? "btn-danger" : "btn-primary"}`} onClick={() => close(true)}>
                {pending.confirmLabel ?? "Confirmer"}
              </button>
            </div>
          </div>
        )}
      </dialog>
      <div className="toast-zone" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "err" ? "err" : ""}`}>
            {t.message}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
