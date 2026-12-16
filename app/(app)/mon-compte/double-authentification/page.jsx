import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { requireUser } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { DisableMfa, EnableMfa } from "./MfaSetup";

export const metadata = { title: "Double authentification" };

async function Content() {
  await requireUser();
  const supabase = await createClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const active = Boolean(data?.totp?.some((f) => f.status === "verified"));

  return (
    <>
      <PageHeader
        title="Double authentification"
        description="En plus du mot de passe, un code à 6 chiffres généré par une application sur votre téléphone est demandé à chaque connexion."
        actions={
          <Link href="/mon-compte" className="text-sm font-medium text-brand-700 hover:underline">
            Retour à mon compte
          </Link>
        }
      />
      <Card
        title="État"
        actions={active ? <Badge tone="success">Activée</Badge> : <Badge>Désactivée</Badge>}
        className="max-w-2xl"
      >
        {active ? <DisableMfa /> : <EnableMfa />}
      </Card>
    </>
  );
}

export default function MfaPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content />
    </Suspense>
  );
}
