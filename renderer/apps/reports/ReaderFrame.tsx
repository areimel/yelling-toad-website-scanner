import type { ReactNode } from "react";

interface Props {
  title: string;
  /** "17 Dec 2026 · 1,204 pages" */
  meta: string;
  actions?: ReactNode;
  /** A state line under the title (pending, partial, failed), with its errors. */
  notice?: ReactNode;
  children: ReactNode;
}

/** The right-hand page of the sheet: a title, one meta line, the actions, then the document. */
export function ReaderFrame({ title, meta, actions, notice, children }: Props) {
  return (
    <article className="reports-reader" aria-label={title}>
      <header className="reports-reader-head">
        <div className="reports-reader-titles">
          <h1 className="reports-reader-title">{title}</h1>
          <p className="reports-reader-meta">{meta}</p>
        </div>
        {actions && <div className="reports-reader-actions">{actions}</div>}
      </header>
      {notice}
      <div className="reports-reader-body">{children}</div>
    </article>
  );
}
