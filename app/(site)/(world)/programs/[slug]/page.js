// /programs/<slug>: the programs page with that mission's detail open (a shared or reloaded link).
// Opening a mission on /programs only changes the URL to this (history.pushState, no reload);
// this page is what a direct load of that URL renders: the same page, and ProgramDetail opens the
// mission named in the URL. Title and description per program, from data/programs.js (unconfirmed
// details stay "TBA"). With cacheComponents the params are read only inside <Suspense>
// (Next 16 docs: the page shell stays static and navigation stays instant).
import { Suspense } from "react";
import { notFound } from "next/navigation";
import ProgramsPage from "@/components/Programs/ProgramsPage";
import { programs } from "@/data/programs";
import { programById, programTitle, programDescription } from "@/lib/programMeta";

export function generateStaticParams() {
  return programs.map((p) => ({ slug: p.id }));
}

export async function generateMetadata({ params }) {
  const { slug } = await params;
  const p = programById(slug);
  if (!p) return {};
  return {
    title: programTitle(p),
    description: programDescription(p),
    alternates: { canonical: `/programs/${p.id}` },
  };
}

/** An unknown slug is a 404 (renders nothing otherwise). */
async function CheckSlug({ params }) {
  const { slug } = await params;
  if (!programById(slug)) notFound();
  return null;
}

export default function ProgramPage({ params }) {
  return (
    <>
      <Suspense fallback={null}>
        <CheckSlug params={params} />
      </Suspense>
      <ProgramsPage />
    </>
  );
}
