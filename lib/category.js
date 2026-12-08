/**
 * Category names as keys for CSS, ids and URLs. A name can have a space ("Social Work"), which
 * is not allowed in a CSS custom property, an id list (aria-labelledby) or a tidy URL:
 *   catKey("Social Work")  -> "Social-Work"   CSS variables, data attributes, element ids
 *   catSlug("Social Work") -> "social-work"   ?cat= on /programs
 */
export const catKey = (c) => String(c).trim().replace(/\s+/g, "-");
export const catSlug = (c) => catKey(c).toLowerCase();
/** The category's accent as a CSS value (lib/theme.js writes --squad-<catKey>). */
export const catVar = (c) => `var(--squad-${catKey(c)})`;
