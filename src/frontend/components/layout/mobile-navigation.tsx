"use client";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { NavigationLinks, type NavigationItem } from "./navigation";

export function MobileNavigation({
  items,
  title = "Explore APNASTAY",
}: {
  items: NavigationItem[];
  title?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  function close() {
    dialog.current?.close();
  }
  function containFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== "Tab") return;
    const controls = dialog.current?.querySelectorAll<HTMLElement>(
      "a[href], button:not([disabled])",
    );
    if (!controls?.length) return;
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  return (
    <div className="mobile-menu">
      <button
        ref={trigger}
        className="menu-trigger"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        Menu
      </button>
      <dialog
        ref={dialog}
        id={id}
        className="navigation-dialog"
        aria-labelledby={`${id}-title`}
        onKeyDown={containFocus}
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
      >
        <div className="dialog-heading">
          <h2 id={`${id}-title`}>{title}</h2>
          <button
            className="menu-trigger"
            onClick={close}
            aria-label="Close navigation"
          >
            Close <span aria-hidden="true">×</span>
          </button>
        </div>
        <nav aria-label={title}>
          <ul className="dialog-links">
            <NavigationLinks items={items} onNavigate={close} />
          </ul>
        </nav>
      </dialog>
    </div>
  );
}
