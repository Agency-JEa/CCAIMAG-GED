import Link from "next/link";
import { Suspense } from "react";
import { RemoveRuleButton, RuleButton } from "@/components/archives/ArchiveForms";
import { AccessDenied } from "@/components/layout/AccessDenied";
import { Icon } from "@/components/layout/Icon";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { can, requireUser } from "@/lib/auth/session";
import { listRules } from "@/lib/data/archives";
import { START_EVENTS, disposalLabel } from "@/lib/validation/archives";

export const metadata = { title: "Règles de conservation" };

function RuleText({ rule, inheritedFrom }) {
  if (!rule) return <span className="text-sm text-muted">{inheritedFrom === false ? "Règle de la rubrique du document" : "Aucune règle : jamais proposé à l\u2019élimination"}</span>;
  return (
    <span className="flex flex-col gap-0.5">
      <span className="flex flex-wrap items-center gap-2 text-sm text-ink">
        {disposalLabel(rule)}
        {rule.is_provisional && <Badge tone="warning">Proposition non validée</Badge>}
        {inheritedFrom && <span className="text-xs text-muted">hérité de {inheritedFrom}</span>}
      </span>
      {!inheritedFrom && (
        <span className="text-xs text-muted">
          {rule.duration_years > 0 ? `À compter de : ${START_EVENTS[rule.start_event]?.toLowerCase()}` : ""}
          {rule.legal_basis ? `${rule.duration_years > 0 ? " · " : ""}Fondement : ${rule.legal_basis}` : ""}
        </span>
      )}
    </span>
  );
}

async function Content() {
  const ctx = await requireUser();
  if (!can(ctx, "retention.manage") && !can(ctx, "archives.read") && !can(ctx, "archives.destroy")) return <AccessDenied />;
  const manage = can(ctx, "retention.manage");
  const { categories, types, rules } = await listRules();
  const byCategory = Object.fromEntries(rules.filter((r) => r.category_id).map((r) => [r.category_id, r]));
  const byType = Object.fromEntries(rules.filter((r) => r.type_id).map((r) => [r.type_id, r]));
  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));
  const roots = categories.filter((c) => !c.parent_id && c.is_active);
  const children = (id) => categories.filter((c) => c.parent_id === id && c.is_active);
  const typesOf = (id) => types.filter((t) => t.category_id === id && t.is_active);
  const commonTypes = types.filter((t) => !t.category_id && t.is_active);
  const provisional = rules.filter((r) => r.is_provisional).length;

  // Règle effective : type, sinon sous-catégorie, sinon catégorie parente (comme la base).
  const effective = (categoryId) => {
    const own = byCategory[categoryId];
    if (own) return { rule: own };
    const parent = catById[categoryId]?.parent_id;
    return parent && byCategory[parent] ? { rule: byCategory[parent], from: catById[parent].code } : { rule: null };
  };

  const row = (label, code, target, targetId, rule, inherited, indent) => (
    <li key={targetId} className="flex items-center gap-4 border-b border-line px-5 py-3 last:border-b-0">
      <span className={`w-72 shrink-0 ${indent}`}>
        {code && <span className="mr-2 text-xs tabular-nums text-muted">{code}</span>}
        <span className="text-sm text-ink">{label}</span>
      </span>
      <span className="min-w-0 flex-1">
        <RuleText rule={rule ?? inherited?.rule} inheritedFrom={rule ? null : inherited?.common ? false : (inherited?.from ?? (inherited?.rule ? "la catégorie" : null))} />
      </span>
      {manage && (
        <span className="flex shrink-0 items-center gap-1">
          <RuleButton
            rule={rule}
            target={target}
            targetId={targetId}
            targetLabel={label}
            inherited={!rule && inherited?.rule ? disposalLabel(inherited.rule) : null}
          />
          {rule && (target === "type" || catById[targetId]?.parent_id) && <RemoveRuleButton ruleId={rule.id} label={label} />}
        </span>
      )}
    </li>
  );

  return (
    <>
      <PageHeader
        title="Règles de conservation"
        description="Durée de conservation et sort final par rubrique du plan de classement. Un type de document peut avoir sa propre règle."
        actions={
          <Link href="/archives" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
            <Icon name="arrowLeft" className="h-4 w-4" />
            Archives
          </Link>
        }
      />
      {provisional > 0 && (
        <div className="mb-6">
          <Alert tone="warning">
            {provisional} règle{provisional > 1 ? "s sont des propositions" : " est une proposition"} à faire valider par la Direction. Aucun document n&apos;est
            éliminé sans deux validations humaines, et jamais automatiquement.
          </Alert>
        </div>
      )}
      <div className="space-y-6">
        {roots.map((root) => {
          const rootRule = byCategory[root.id];
          return (
            <Card key={root.id} flush title={`${root.code} ${root.label}`}>
              <ul>
                {row("Règle de la rubrique", null, "category", root.id, rootRule, null, "")}
                {children(root.id).map((sub) => {
                  const subEff = effective(sub.id);
                  return [
                    row(sub.label, sub.code, "category", sub.id, byCategory[sub.id], byCategory[sub.id] ? null : subEff, "pl-4"),
                    ...typesOf(sub.id).map((t) => row(t.label, null, "type", t.id, byType[t.id], byType[t.id] ? null : subEff, "pl-10")),
                  ];
                })}
                {typesOf(root.id).map((t) => row(t.label, null, "type", t.id, byType[t.id], byType[t.id] ? null : { rule: rootRule, from: root.code }, "pl-6"))}
              </ul>
            </Card>
          );
        })}
        {commonTypes.length > 0 && (
          <Card flush title="Types communs à toutes les rubriques" description="Sans règle propre, ces documents suivent la règle de leur rubrique.">
            <ul>{commonTypes.map((t) => row(t.label, null, "type", t.id, byType[t.id], byType[t.id] ? null : { rule: null, common: true }, ""))}</ul>
          </Card>
        )}
      </div>
    </>
  );
}

export default function RulesPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
