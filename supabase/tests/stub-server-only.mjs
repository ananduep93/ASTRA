// Plain Node has no "server-only" package (Next.js provides it). For unit tests, resolve it to an
// empty module so server files can be imported. Also resolves the "@/..." path alias (jsconfig.json)
// to the project root, adding ".js" when the import has no extension. Used by: npm run test:unit
import { register } from "node:module";
import { pathToFileURL } from "node:url";

const root = pathToFileURL(process.cwd() + "/").href;
register(
  "data:text/javascript," +
    encodeURIComponent(
      `const ROOT = ${JSON.stringify(root)};
export async function resolve(s, c, next) {
  if (s === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true };
  if (s.startsWith('@/')) {
    const rel = s.slice(2);
    return next(new URL(/\.[cm]?js$/.test(rel) ? rel : rel + '.js', ROOT).href, c);
  }
  return next(s, c);
}`
    )
);
