// Plain Node has no "server-only" package (Next.js provides it). For unit tests, resolve it to an
// empty module so server files can be imported. Used by: npm run test:unit
import { register } from "node:module";
register(
  "data:text/javascript," +
    encodeURIComponent(
      "export async function resolve(s, c, next) { if (s === 'server-only') return { url: 'data:text/javascript,', shortCircuit: true }; return next(s, c); }"
    )
);
