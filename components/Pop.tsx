"use client";
// Попап: на екрані — коротко (trigger), по кліку — повна інформація у віконці посередині екрана.
// Esc / клік повз / × — закрити. Вміст може бути серверним (передається як children).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export default function Pop({ trigger, title, sub, children, className = "pop-trigger", wide, closeOnSubmit, defaultOpen }: {
  trigger: React.ReactNode; title?: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; className?: string; wide?: boolean;
  /** закрити після відправки форми або кліку по посиланню всередині (дані збережуться і сторінка оновиться сама) */ closeOnSubmit?: boolean;
  /** відкрити одразу після завантаження сторінки (напр. звіт після вибору галочок) */ defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (defaultOpen) setOpen(true); }, [defaultOpen]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    // Відкрили Джері з попапу — попап закриваємо, щоб чат не опинився під ним
    const close = () => setOpen(false);
    document.documentElement.classList.add("locked");
    window.addEventListener("keydown", esc);
    window.addEventListener("assistant:open", close);
    return () => { if (!document.querySelector(".pop-bg")) document.documentElement.classList.remove("locked"); window.removeEventListener("keydown", esc); window.removeEventListener("assistant:open", close); };
  }, [open]);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{trigger}</button>
      {open && createPortal(
        <div className="pop-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className={`pop${wide ? " wide" : ""}`} role="dialog" aria-modal="true">
            <div className="pop-head">
              <div style={{ minWidth: 0 }}>{title && <h3>{title}</h3>}{sub && <div className="mono">{sub}</div>}</div>
              <button type="button" className="ghost small" onClick={() => setOpen(false)} aria-label="Закрити">✕</button>
            </div>
            <div className="pop-body" onSubmit={closeOnSubmit ? (e) => { e.stopPropagation(); setTimeout(() => setOpen(false), 350); } : undefined}
              onClick={closeOnSubmit ? (e) => { if ((e.target as HTMLElement).closest("a[href]")) setOpen(false); } : undefined}>{children}</div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
