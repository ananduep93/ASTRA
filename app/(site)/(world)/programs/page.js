// /programs: all missions (components/Programs/ProgramsPage.jsx), on the shared canvas.
import ProgramsPage from "@/components/Programs/ProgramsPage";
import { PROGRAMS_TITLE, PROGRAMS_DESCRIPTION } from "@/lib/programMeta";

export const metadata = {
  title: PROGRAMS_TITLE,
  description: PROGRAMS_DESCRIPTION,
  alternates: { canonical: "/programs" },
};

export default function Programs() {
  return <ProgramsPage />;
}
