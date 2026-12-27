"use client";

import { useRouter } from "next/navigation";
import RetreatHeaderTitle from "../RetreatHeaderTitle";
import RetreatAreaNav from "@/features/portal/RetreatAreaNav";
import type { Retreat } from "@/lib/types";

type Props = {
  retreat: Retreat;
  fieldAllowed: boolean;
  onNavigate?: (href: string) => void;
};

export default function ProgramWorkspaceHeader({ retreat, fieldAllowed, onNavigate }: Props) {
  const router = useRouter();
  const navigate = onNavigate ?? ((href: string) => router.push(href));
  return (
    <header className="workspace-sticky-header workspace-header program-workspace-header">
      <div className="workspace-wrap">
        <div className="program-workspace-title-row">
          <RetreatHeaderTitle retreat={retreat} onBack={() => navigate(`/events?retreat=${encodeURIComponent(retreat.id)}`)} />
          <RetreatAreaNav retreatId={retreat.id} current="programs" adminAllowed fieldAllowed={fieldAllowed} onNavigate={navigate} />
        </div>
      </div>
    </header>
  );
}
