import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useDismiss } from "../../hooks/useDismiss";
import { Icon, type IconName } from "./Icon";

interface BaseProps {
  /** The trigger's accessible name; also the panel's. */
  label: string;
  /** Tooltip. Default: the label. */
  title?: string;
  /** Which edge of the trigger the panel lines up with. Default "end". */
  align?: "start" | "end";
  /** Which side of the trigger the panel opens on. Default "bottom"; "top" for a trigger at the foot of the window. */
  side?: "bottom" | "top";
  children: ReactNode;
  /** Start open without taking focus (the styleguide). */
  defaultOpen?: boolean;
  /**
   * Also open while a mouse rests on the trigger, and close shortly after it leaves the trigger and panel.
   * A click still opens it for keyboard and touch, and keeps it open until Escape or a click outside.
   */
  openOnHover?: boolean;
  className?: string;
  panelClassName?: string;
}

/** The trigger is an icon, or (as `trigger`) any inline content such as text; one of the two is required. */
type Props = BaseProps & (
  | { icon: IconName; trigger?: ReactNode }
  | { icon?: undefined; trigger: ReactNode }
);

const FOCUSABLE = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
/** How long the pointer may be away (crossing the gap, a short slip) before a hover-opened panel closes. */
const HOVER_CLOSE_MS = 250;

/** An icon button (or, given `trigger`, a text button) that opens a non-modal panel of controls under it. */
export function Popover({ icon, trigger, label, title, align = "end", side = "bottom", children, defaultOpen, openOnHover, className = "", panelClassName = "" }: Props) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  // "hover": opened by the pointer resting on it, closes when it leaves. "pinned": opened by a click or key.
  const [how, setHow] = useState<"hover" | "pinned">("pinned");
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<number | undefined>(undefined);
  const cancelLeave = () => { window.clearTimeout(leaveTimer.current); leaveTimer.current = undefined; };
  useEffect(() => cancelLeave, []);

  const close = (refocus: boolean) => { cancelLeave(); setOpen(false); if (refocus) btn.current?.focus(); };
  // A pre-opened panel (never opened by the owner) closes without pulling focus.
  const userOpened = useRef(false);
  useDismiss(root, (reason) => close(reason === "escape" && userOpened.current), { enabled: open });

  const toggle = () => {
    if (open && how === "pinned") { close(false); return; }
    // A click on a hover-opened panel's trigger pins it rather than closing it under the pointer.
    cancelLeave();
    userOpened.current = true;
    setHow("pinned");
    setOpen(true);
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus());
  };

  const onEnter = (e: PointerEvent) => {
    if (!openOnHover || e.pointerType !== "mouse") return;
    cancelLeave();
    if (open) return;
    userOpened.current = true;
    setHow("hover");
    setOpen(true);
  };
  const onLeave = (e: PointerEvent) => {
    if (!openOnHover || e.pointerType !== "mouse" || !open || how !== "hover") return;
    cancelLeave();
    leaveTimer.current = window.setTimeout(() => {
      // Keep it while the keyboard is working inside (a dropdown in the panel, say).
      if (!root.current?.contains(document.activeElement)) setOpen(false);
    }, HOVER_CLOSE_MS);
  };

  return (
    <div className={`popover ${className}`.trim()} ref={root} onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <button type="button" ref={btn} className={`${trigger != null ? "popover-trigger" : "icon-btn"} ${open ? "is-active" : ""}`.trim()} title={open ? undefined : title ?? label}
        aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-controls={id} onClick={toggle}>
        {trigger != null ? trigger : icon && <Icon name={icon} />}
      </button>
      {open && (
        <div id={id} ref={panel} role="dialog" aria-label={label}
          className={`popover-panel ${align === "start" ? "is-start" : ""} ${side === "top" ? "is-top" : ""} ${panelClassName}`.trim()}>
          {children}
        </div>
      )}
    </div>
  );
}
