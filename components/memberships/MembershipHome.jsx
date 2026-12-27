import Link from "next/link";
import { BarList } from "@/components/dashboard/Charts";
import { Icon } from "@/components/layout/Icon";
import { buttonClasses } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { getCompanyReferences } from "@/lib/data/companies";
import { countBySection, getMembershipOverview, listApplications, listFollowup } from "@/lib/data/memberships";
import { KINDS, missingPieces } from "@/lib/memberships/form";

function Tile({ icon, label, value, href }) {
  return (
    <Link href={href} className="block rounded-xl border border-line bg-panel p-4 transition-colors hover:border-brand-200 sm:p-5">
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-sm text-muted">{label}</span>
        <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 min-[380px]:flex">
          <Icon name={icon} className="h-4 w-4" />
        </span>
      </span>
      <span className="mt-3 block text-[28px] font-semibold leading-none tabular-nums text-ink">{value}</span>
    </Link>
  );
}

function List({ title, rows, href, empty }) {
  return (
    <Card title={title} flush actions={rows.length > 0 && <Link href={href} className="shrink-0 text-sm text-brand-700 hover:underline">Tout voir</Link>}>
      {rows.length === 0 ? (
        <p className="border-t border-line px-5 py-8 text-center text-sm text-muted">{empty}</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {rows.map((r) => (
            <li key={r.href}>
              <Link href={r.href} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-surface/60">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-ink">{r.name}</span>
                  <span className="block truncate text-xs text-muted">{r.detail}</span>
                </span>
                <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// Accueil du poste « base de données et adhésions » : ce qu'il y a à faire aujourd'hui.
export async function MembershipHome({ firstName, canImport }) {
  const [o, refs, drafts, unpaid, pieces, renewals] = await Promise.all([
    getMembershipOverview(),
    getCompanyReferences(),
    listApplications({ state: "draft" }, 4),
    listApplications({ state: "unpaid" }, 4),
    listApplications({ state: "pieces" }, 4),
    listFollowup("renouveler", {}, 6),
  ]);
  const sections = await countBySection(refs.sectors);
  // Un dossier n'apparaît qu'une fois, avec tout ce qui lui manque.
  const todo = [...new Map([...drafts.rows, ...unpaid.rows, ...pieces.rows].map((a) => [a.id, a])).values()].slice(0, 6).map((a) => {
    const missing = missingPieces(a.entity_type, a.pieces).length;
    const needs = a.status === "draft" ? ["à terminer"] : [!a.paid_on && "à payer", missing > 0 && `${missing} pièce${missing > 1 ? "s" : ""} à recevoir`];
    return { href: `/adhesions/${a.id}`, name: a.name || "Sans nom", detail: [`${KINDS[a.kind]} ${a.year}`, ...needs.filter(Boolean)].join(" · ") };
  });

  return (
    <>
      <PageHeader
        title={`Bonjour ${firstName}`}
        description="Adhésions et base des entreprises."
        actions={
          <Link href="/adhesions/nouvelle" className={buttonClasses()}>
            <Icon name="plus" className="h-4 w-4" />
            Nouvelle adhésion
          </Link>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Tile icon="building" label="Entreprises actives" value={o.companies} href="/entreprises?statut=active" />
        <Tile icon="check" label={`Cotisations réglées ${o.year}`} value={o.paid} href="/adhesions?etat=paid" />
        <Tile icon="clock" label={`À renouveler en ${o.year}`} value={o.renewals} href="/adhesions?vue=renouveler" />
        <Tile icon="edit" label="Fiches à compléter" value={o.incomplete} href="/adhesions?vue=completer" />
      </div>
      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <List title="Dossiers à finir" rows={todo} href="/adhesions" empty="Tous les dossiers sont complets et payés." />
        <List
          title={`À renouveler en ${o.year}`}
          rows={renewals.rows.map((c) => ({
            href: `/adhesions/nouvelle?entreprise=${c.id}`,
            name: c.legal_name,
            detail: [c.last_paid_year ? `Réglée jusqu'en ${c.last_paid_year}` : "Aucune cotisation réglée", c.phone].filter(Boolean).join(" · "),
          }))}
          href="/adhesions?vue=renouveler"
          empty="Toutes les cotisations de l'année sont réglées."
        />
      </div>
      <Card
        title="Entreprises par section"
        actions={canImport && <Link href="/entreprises/import" className="shrink-0 text-sm text-brand-700 hover:underline">Importer un fichier Excel</Link>}
      >
        <BarList rows={sections} />
      </Card>
    </>
  );
}
