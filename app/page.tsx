import { NimbusAuthGate } from "@/components/auth/nimbus-auth-gate";
import { DashboardApp } from "@/components/dashboard/dashboard-app";
import { getMissionAuthorization } from "@/lib/server/mission-auth";
import { DashboardNavigationStoreProvider } from "@/store/dashboard-navigation-store-provider";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const authorization = await getMissionAuthorization();

  if (!authorization.authenticated) {
    return <NimbusAuthGate state="signed-out" />;
  }

  if (authorization.owner === null) {
    return <NimbusAuthGate state="forbidden" />;
  }

  return (
    <DashboardNavigationStoreProvider>
      <DashboardApp
        dataResetAt={authorization.owner.dataResetAt}
        displayName={authorization.owner.displayName}
        ownerEmail={authorization.owner.email}
        ownerId={authorization.owner.id}
        role={authorization.owner.role}
        username={authorization.owner.username}
      />
    </DashboardNavigationStoreProvider>
  );
}
