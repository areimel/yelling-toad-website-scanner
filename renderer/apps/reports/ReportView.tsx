import { useEffect, useState } from "react";
import type { ReportModel, StatusClass } from "../../../shared/crawl/outputModel";
import { CRAWL_MODE_LABELS, crawlStatusLabel } from "../../../shared/crawl/labels";
import { SEVERITIES } from "../../../shared/crawl/issues";
import { plural } from "../../../shared/format";
import { EmptyState } from "../../components/common/EmptyState";
import { Spinner } from "../../components/common/Spinner";
import { errorMessage } from "../../utils/errorMessage";
import { formatCount } from "../../utils/format";

const CLASS_LABEL: Record<StatusClass, string> = { "2xx": "2xx OK", "3xx": "3xx Redirect", "4xx": "4xx Client error", "5xx": "5xx Server error", none: "No response" };

/** A report read from the crawl file: facts, status codes, indexability, issues by severity, and the pages with most problems. All text is React text. */
export function ReportView({ crawlId, outputId }: { crawlId: string; outputId: "report" }) {
  const [model, setModel] = useState<ReportModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setModel(null); setError(null);
    window.app.invoke("outputs:report", { crawlId, outputId }).then((m) => { if (live) setModel(m); }, (e: unknown) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [crawlId, outputId]);

  if (error) return <EmptyState icon="warning" title="Can't read this report" body={error} />;
  if (!model) return <div className="reports-wait"><Spinner label="Reading report" /></div>;
  const { facts, totals } = model;
  const classMax = Math.max(1, ...model.statusClasses.map((c) => c.count));

  return (
    <div className="reports-doc">
      <section aria-labelledby="rp-summary">
        <h2 className="reports-h" id="rp-summary">Summary</h2>
        <p className="reports-lede">{facts.startUrl} · {CRAWL_MODE_LABELS[facts.mode]} · {crawlStatusLabel(facts.status)}</p>
        <dl className="reports-figures">
          {[["Found", totals.discovered], ["Crawled", totals.crawled], ["Internal", totals.internal], ["External", totals.external]].map(([l, n]) => (
            <div key={l} className="reports-figure"><dd>{formatCount(n as number)}</dd><dt>{l}</dt></div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="rp-codes">
        <h2 className="reports-h" id="rp-codes">Responses</h2>
        <ul className="reports-bars" aria-label="Response codes">
          {model.statusClasses.map((c) => (
            <li key={c.cls} className="reports-bar">
              <span>{CLASS_LABEL[c.cls]}</span>
              <span className="reports-bar-track" aria-hidden="true"><span className="reports-bar-fill" style={{ width: `${(c.count / classMax) * 100}%` }} /></span>
              <span className="reports-num">{formatCount(c.count)}</span>
            </li>
          ))}
        </ul>
        <p className="reports-note">{plural(model.indexable.yes, "page")} can be indexed; {formatCount(model.indexable.no)} cannot.</p>
        {model.otherOriginPages > 0 && (
          <p className="reports-note">{plural(model.otherOriginPages, "page")} on other hosts {model.otherOriginPages === 1 ? "is" : "are"} not in sitemap.xml.</p>
        )}
      </section>

      <section aria-labelledby="rp-issues">
        <h2 className="reports-h" id="rp-issues">Issues</h2>
        {model.issues.length === 0 && <p className="reports-note">No issues found.</p>}
        {SEVERITIES.map((sev) => {
          const list = model.issues.filter((i) => i.severity === sev.id);
          if (list.length === 0) return null;
          const total = list.reduce((n, i) => n + i.count, 0);
          return (
            <div key={sev.id} className={`reports-sev is-${sev.id}`}>
              <h3 className="reports-sev-head"><span className="reports-sev-mark" aria-hidden="true" />{sev.label}<span className="reports-sev-count">{formatCount(total)}</span></h3>
              <ul className="reports-issues">
                {list.map((i) => (
                  <li key={i.id} className="reports-issue">
                    <div className="reports-issue-row"><span>{i.label}</span><span className="reports-num">{formatCount(i.count)}</span></div>
                    {i.examples.length > 0 && (
                      <ul className="reports-examples" aria-label={`Examples of ${i.label}`}>
                        {i.examples.map((u) => <li key={u}>{u}</li>)}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      {model.topPages.length > 0 && (
        <section aria-labelledby="rp-top">
          <h2 className="reports-h" id="rp-top">Pages with the most problems</h2>
          <ul className="reports-top">
            {model.topPages.map((p) => (
              <li key={p.url}><span className="reports-top-url">{p.url}</span><span className="reports-num">{plural(p.issueCount, "issue")}{p.errors > 0 ? `, ${formatCount(p.errors)} ${p.errors === 1 ? "error" : "errors"}` : ""}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
