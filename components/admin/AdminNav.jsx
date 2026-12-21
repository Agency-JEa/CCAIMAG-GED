import Link from "next/link";
import { Icon } from "@/components/layout/Icon";

// Onglets de l'administration : seulement les sections auxquelles l'agent a droit.
export const ADMIN_SECTIONS = [
  { href: "/administration/agents", label: "Agents", icon: "users", anyOf: ["admin.users", "admin.clearances"], text: "Comptes, invitations, rattachements, rôles et habilitations." },
  { href: "/administration/services", label: "Services", icon: "building", anyOf: ["admin.departments"], text: "Organigramme de la Chambre et chefs de service." },
  { href: "/administration/roles", label: "Rôles et droits", icon: "shield", anyOf: ["admin.roles"], text: "Ce que chaque rôle permet, et sur quel périmètre." },
  { href: "/administration/circuits", label: "Circuits", icon: "workflow", anyOf: ["admin.settings"], text: "Libellés et délais des étapes de validation." },
  { href: "/administration/parametres", label: "Paramètres", icon: "settings", anyOf: ["admin.settings"], text: "Organisation, échéances, jours fériés, numérotation." },
  { href: "/administration/journal", label: "Journal", icon: "history", anyOf: ["audit.read"], text: "Qui a fait quoi, quand : connexions, modifications, consultations." },
];

export function visibleSections(ctx) {
  return ADMIN_SECTIONS.filter((s) => s.anyOf.some((c) => ctx.permissions.has(c)));
}

export function AdminNav({ ctx, current }) {
  const sections = visibleSections(ctx);
  if (sections.length < 2) return null;
  return (
    <nav aria-label="Sections de l'administration" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {sections.map((s) => {
        const active = s.href === current;
        return (
          <Link
            key={s.href}
            href={s.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm ${
              active ? "border-accent font-medium text-ink" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            <Icon name={s.icon} className="h-4 w-4" />
            {s.label}
          </Link>
        );
      })}
    </nav>
  );
}
