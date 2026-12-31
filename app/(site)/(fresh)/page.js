import Finale from "@/components/Fresh/Finale";
import FreshRoot from "@/components/Fresh/FreshRoot";
import PhotoTunnel from "@/components/Fresh/PhotoTunnel";
import ReelStage from "@/components/Fresh/ReelStage";
import Gateway from "@/components/Island/Gateway";

export const metadata = { alternates: { canonical: "/" } };

export default function Home() {
  return (
    <FreshRoot gateway>
      <Gateway />
      <PhotoTunnel />
      <Finale>
        <ReelStage />
      </Finale>
    </FreshRoot>
  );
}
