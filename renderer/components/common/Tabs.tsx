import { useEffect, useRef, type KeyboardEvent } from "react";
import { cx } from "../../utils/cx";

export interface TabsProps<T extends string> {
  label: string;
  tabs: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange(id: T): void;
  size?: "md" | "sm";
  className?: string;
  /** Id of the panel the caller renders for the selected tab; sets aria-controls on that tab. */
  panelId?: string;
}

/** A strip of tabs. It renders no panels: the caller shows the content for `value`. */
export function Tabs<T extends string>({ label, tabs, value, onChange, size = "md", className, panelId }: TabsProps<T>) {
  const strip = useRef<HTMLDivElement>(null);
  const current = tabs.findIndex((t) => t.id === value);

  // Keep the selected tab in view when the strip overflows. Scrolls the strip only, not the page.
  useEffect(() => {
    const el = strip.current;
    const tab = el?.children[current] as HTMLElement | undefined;
    if (!el || !tab) return;
    if (tab.offsetLeft < el.scrollLeft) el.scrollLeft = tab.offsetLeft;
    else if (tab.offsetLeft + tab.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollLeft = tab.offsetLeft + tab.offsetWidth - el.clientWidth;
  }, [current, tabs.length]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey || tabs.length === 0) return;
    const n = tabs.length;
    let next: number;
    if (e.key === "ArrowRight") next = (Math.max(current, 0) + 1) % n;
    else if (e.key === "ArrowLeft") next = (Math.max(current, 0) - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else return;
    e.preventDefault();
    e.stopPropagation(); // arrows must not also reach window-level shortcuts
    onChange(tabs[next].id);
    (e.currentTarget.children[next] as HTMLElement | undefined)?.focus();
  };

  return (
    <div ref={strip} className={cx("tabs", size === "sm" && "is-sm", className)} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {tabs.map((t, i) => {
        const on = i === current;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} aria-controls={on ? panelId : undefined}
            tabIndex={on || (current < 0 && i === 0) ? 0 : -1} className={cx("tabs-tab", on && "is-selected")} onClick={() => onChange(t.id)}>
            <span className="tabs-label">{t.label}</span>
            {t.count !== undefined && <span className="tabs-count">{t.count.toLocaleString()}</span>}
          </button>
        );
      })}
    </div>
  );
}
