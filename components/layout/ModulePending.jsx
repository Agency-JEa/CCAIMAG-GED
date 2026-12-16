import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";

// Module dont l'accès est prévu mais pas encore livré. Indique honnêtement la phase.
export function ModulePending({ label, phase, icon }) {
  return (
    <>
      <PageHeader title={label} />
      <EmptyState icon={icon} title="Ce module n'est pas encore disponible">
        Il sera livré en phase {phase} du plan de développement. Vous y avez déjà accès : il apparaîtra ici dès sa mise
        en service.
      </EmptyState>
    </>
  );
}
