// /programs (2026-12-21): every program as a card grid, opened from the navbar's Programs link.
// The home page keeps the sideways run (components/Fresh/ProgramRun.jsx). The old 3D card carousel
// (components/Programs/ProgramsPage.jsx, (world) layout) is kept in the repo, not mounted.
import FreshRoot from "@/components/Fresh/FreshRoot";
import ProgramGrid from "@/components/Fresh/ProgramGrid";
import { PROGRAMS_TITLE, PROGRAMS_DESCRIPTION } from "@/lib/programMeta";

export const metadata = {
  title: PROGRAMS_TITLE,
  description: PROGRAMS_DESCRIPTION,
  alternates: { canonical: "/programs" },
};

export default function Programs() {
  return (
    <FreshRoot>
      <ProgramGrid />
    </FreshRoot>
  );
}
