import * as React from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-default)] pb-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[var(--fg-primary)] m-0">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-[var(--fg-secondary)] mb-0">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}
