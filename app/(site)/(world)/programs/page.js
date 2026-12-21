import Header from "@/components/InMotion/Header";
import Lineup from "@/components/InMotion/Lineup";
import { Footer } from "@/components/InMotion/Story";

export const metadata = {
  title: "Programs · ASTRA 2027",
  description: "Find ASTRA 2027 programs, times, rules, prizes and registration details.",
  alternates: { canonical: "/programs" },
};

export default function Programs() {
  return (
    <>
      <Header solid />
      <main id="top"><Lineup standalone /></main>
      <Footer />
    </>
  );
}
