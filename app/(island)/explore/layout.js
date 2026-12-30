import { body } from "@/lib/fonts";
export const metadata = { title: "ASTRA 2027 | Explore" };
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body
        className={body.className}
        style={{ margin: 0, background: "#051410", color: "ivory" }}
      >
        {children}
      </body>
    </html>
  );
}
