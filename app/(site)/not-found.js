// 404 inside the site (notFound(), e.g. /programs/<unknown slug>): the same view as app/global-not-found.js.
import NotFoundView from "@/components/NotFound/NotFoundView";

export const metadata = {
  title: "Page not found | ASTRA 2027",
  robots: { index: false },
};

export default function NotFound() {
  return <NotFoundView />;
}
