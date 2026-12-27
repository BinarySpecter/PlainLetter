import type { Metadata } from "next";
import { FamilyManager } from "@/components/family-manager";
import { getCurrentFamily, requireUser } from "@/lib/auth";
import { isDemoMode } from "@/lib/config";
import { getFamilyMembers, listPendingInvites } from "@/lib/family";
import { getPlanLimits } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Family",
};

interface PageProps {
  searchParams: Promise<{ joined?: string | string[] }>;
}

export default async function FamilyPage({ searchParams }: PageProps) {
  const user = await requireUser("/app/family");
  const family = await getCurrentFamily(user);
  if (!family) return null;

  const params = await searchParams;
  const joinedRaw = Array.isArray(params.joined)
    ? params.joined[0]
    : params.joined;
  const joined = joinedRaw === "1";

  const [members, invites] = await Promise.all([
    getFamilyMembers(family.id),
    listPendingInvites(family.id),
  ]);
  const limits = getPlanLimits(family.plan);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="page-title">Family</h1>
          <p className="page-sub">
            Share the paperwork load with people you trust. Family members can
            see this workspace&apos;s letters, deadlines, and next steps.
          </p>
        </div>
      </div>
      <div className="section-stack">
        <FamilyManager
          familyName={family.name}
          planLabel={limits.label}
          maxMembers={limits.maxMembers}
          members={members}
          initialInvites={invites}
          currentUserId={user.id}
          isOwner={family.ownerId === user.id}
          demoMode={isDemoMode()}
          joined={joined}
        />
      </div>
    </div>
  );
}
