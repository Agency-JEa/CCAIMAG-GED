"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";
import { selectClasses } from "@/components/ui/Field";
import { SegmentedControl } from "@/components/ui/SegmentedControl";

// Période et service, gardés dans l'adresse.
export function DashboardFilters({ periods, departments }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const apply = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    startTransition(() => router.replace(`${pathname}${next.size ? `?${next}` : ""}`, { scroll: false }));
  };
  return (
    <div className="flex flex-wrap items-center gap-2" aria-busy={pending}>
      {departments && (
        <select aria-label="Service" title="Limiter les indicateurs à un service" value={params.get("service") ?? ""} onChange={(e) => apply("service", e.target.value)} className={`${selectClasses} !w-60`}>
          <option value="">Toute la Chambre</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      )}
      <SegmentedControl
        label="Période"
        value={params.get("periode") ?? "30"}
        onChange={(v) => apply("periode", v === "30" ? "" : v)}
        options={Object.entries(periods).map(([value, label]) => ({ value, label, hint: `Les ${label} écoulés` }))}
      />
    </div>
  );
}
