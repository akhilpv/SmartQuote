import { ReactNode } from "react";

export interface CardColumn {
  /** Row field key the value is read from. */
  key: string;
  /** Column label rendered as the field descriptor. */
  label: ReactNode;
  align?: "left" | "right";
}

interface CardTableProps {
  columns: CardColumn[];
  rows: Record<string, any>[];
  rowKey: (row: Record<string, any>) => string;
  /** Optional actions (edit/delete/etc.) rendered on the card head. */
  renderActions?: (row: Record<string, any>) => ReactNode;
  /** Optional extra content (e.g. selection checkbox) rendered in the card head. */
  renderHead?: (row: Record<string, any>) => ReactNode;
}

/**
 * Renders tabular data as a responsive grid of cards — one card per row.
 * The first column acts as the card title, remaining columns as fields.
 */
export function CardTable({ columns, rows, rowKey, renderActions, renderHead }: CardTableProps) {
  return (
    <div className="card-table">
      {rows.map((row) => {
        const key = rowKey(row);
        const cells = columns.map((c) => ({ ...c, value: row[c.key] }));
        const first = cells[0];
        return (
          <div className="card" key={key}>
            <div className="card-head">
              {renderHead ? <div className="card-head-extra">{renderHead(row)}</div> : null}
              <span className="card-title">{first.value}</span>
              {renderActions ? <div className="card-actions">{renderActions(row)}</div> : null}
            </div>
            <dl className="card-fields">
              {cells.slice(1).map((c) => (
                <div className="card-field" key={c.key}>
                  <dt>{c.label}</dt>
                  <dd className={c.align === "right" ? "num tabular" : undefined}>{c.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
    </div>
  );
}
