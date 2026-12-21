import Header from "@/components/InMotion/Header";
import Poster from "@/components/InMotion/Poster";
import Lineup from "@/components/InMotion/Lineup";
import { About, Highlights, FAQ, Footer } from "@/components/InMotion/Story";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <>
      <Header />
      <main id="top">
        <Poster />
        <About />
        <Lineup />
        <Highlights />
        <FAQ />
      </main>
      <Footer />
    </>
  );
}
