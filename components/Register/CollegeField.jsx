"use client";

/**
 * The College field: search the college list and pick one, or "My college is not listed" and type it.
 *
 * value = { id, text, other, manual }
 *   id      the picked college (null = none). Editing the text after picking clears it.
 *   text    what the search box shows        other   the typed name (manual = true)
 *
 * It is a "combobox" (a text box with a list under it) following the WAI-ARIA pattern: focus stays in
 * the box, arrow keys move through the list, Enter picks, Escape closes the list. One <input> serves
 * both modes, so a phone's keyboard stays open when the mode changes.
 * If the list cannot be loaded the box simply takes a typed name.
 */
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { registerCopy } from "@/data/register";
import { MAX_RESULTS, MIN_QUERY, normalise, searchColleges } from "@/lib/collegeSearch";
import { loadColleges, useColleges } from "@/lib/colleges";
import { useListRoom } from "./useListRoom";

const COPY = registerCopy.college;
const OTHER = "other"; // the "not listed" option
const MIN_OTHER = 3;

/** The field's value from a saved draft / a registration being edited (older ones held college_name text). */
export function collegeFrom(saved) {
  const c = saved?.college;
  if (c && typeof c === "object") {
    return { id: Number.isSafeInteger(c.id) ? c.id : null, text: String(c.text ?? ""), other: String(c.other ?? ""), manual: Boolean(c.manual) };
  }
  return { id: null, text: String(saved?.college_name ?? ""), other: "", manual: false };
}

/** What the server gets: exactly one of the two. */
export const collegePayload = (c) => (!c.manual && c.id ? { college_id: c.id } : { college_other: c.manual ? c.other.trim() : "" });

const toManual = (c) => ({ id: null, text: "", other: (c.other || c.text).slice(0, 120), manual: true });

export default function CollegeField({ label, value, onChange, invalid }) {
  const id = useId();
  const { status, list } = useColleges();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(null); // the highlighted option: a college id or OTHER
  const [said, setSaid] = useState(""); // for screen readers: what was picked
  const wrap = useRef(null);
  const input = useRef(null);
  const panel = useRef(null);

  const manual = value.manual;
  const query = useDeferredValue(value.text);
  const { results, total } = useMemo(() => (open && !manual ? searchColleges(list, query) : { results: [], total: 0 }), [open, manual, list, query]);
  const enough = normalise(value.text).replace(/ /g, "").length >= MIN_QUERY;
  const showing = open && !manual;
  const options = [...results.map((c) => c.id), OTHER];
  const current = showing && options.includes(active) ? active : null;
  const optionId = (key) => `${id}-o-${key}`;

  const message =
    status === "loading" || status === "idle" ? COPY.loading
    : !enough ? COPY.more
    : !total ? COPY.none
    : total > MAX_RESULTS ? COPY.narrow(results.length, total)
    : COPY.count(total);

  // The browser's own form check (the hold button runs it) must refuse text that was never picked.
  useEffect(() => {
    const ok = manual ? value.other.trim().length >= MIN_OTHER : Boolean(value.id);
    input.current?.setCustomValidity(ok ? "" : manual ? COPY.tooShort : COPY.pickOne);
  }, [manual, value.id, value.other]);

  useListRoom(showing, wrap, panel);

  // A new search shows its best matches: back to the top of the list.
  useEffect(() => {
    if (panel.current) panel.current.scrollTop = 0;
  }, [query]);

  useEffect(() => {
    if (current != null) document.getElementById(`${id}-o-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [current, id]);

  const load = () =>
    loadColleges().then((ok) => {
      // No list: typing takes over (a college picked earlier stays picked).
      if (!ok) onChange((c) => (c.id || c.manual ? c : toManual(c)));
    });

  // Every way of opening the list also makes sure it is loading (once; then it is kept).
  const show = () => {
    setOpen(true);
    load();
  };
  const close = () => {
    setOpen(false);
    setActive(null);
  };
  const notListed = () => {
    close();
    setSaid(COPY.otherHint);
    onChange(toManual);
    input.current?.focus({ preventScroll: true });
  };
  const pick = (key) => {
    if (key === OTHER) return notListed();
    const c = results.find((r) => r.id === key);
    if (!c) return;
    close();
    setSaid(COPY.picked(`${c.name}, ${c.district}`));
    onChange({ id: c.id, text: c.name, other: "", manual: false });
  };
  const search = () => {
    setSaid("");
    onChange((c) => ({ id: null, text: c.other, other: "", manual: false }));
    show();
    input.current?.focus({ preventScroll: true });
  };

  const type = (e) => {
    const text = e.target.value;
    setSaid("");
    if (manual) return onChange((c) => ({ ...c, other: text }));
    // Any edit drops the picked college: the text no longer names it.
    if (status === "failed") return onChange({ id: null, text: "", other: text, manual: true });
    show();
    setActive(null);
    onChange({ id: null, text, other: "", manual: false });
  };

  const onKeyDown = (e) => {
    if (manual || e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      const at = options.indexOf(current);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive(options[at < 0 ? (step > 0 ? 0 : options.length - 1) : (at + step + options.length) % options.length]);
    } else if (e.key === "Enter" && showing) {
      e.preventDefault();
      if (current != null) pick(current);
    } else if (e.key === "Escape" && showing) {
      e.preventDefault(); // closes the list only, not the whole register page
      close();
    }
  };

  const option = (key, children, className = "") => (
    <li
      key={key}
      id={optionId(key)}
      role="option"
      aria-selected={current === key}
      className={`reg-suggest-option ${className}`}
      onClick={() => pick(key)}
    >
      {children}
    </li>
  );

  return (
    <div
      className="reg-field reg-suggest reg-college"
      ref={wrap}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="reg-suggest-box">
        <input
          id={id}
          ref={input}
          type="text"
          required
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={manual ? 120 : 160}
          value={manual ? value.other : value.text}
          placeholder={manual ? COPY.otherPlaceholder : COPY.placeholder}
          data-picked={!manual && value.id ? "" : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={`${id}-hint`}
          {...(manual
            ? {}
            : {
                role: "combobox",
                "aria-autocomplete": "list",
                "aria-expanded": showing,
                "aria-controls": showing ? `${id}-list` : undefined,
                "aria-activedescendant": current != null ? optionId(current) : undefined,
              })}
          onFocus={() => {
            if (manual) return;
            if (value.id) load();
            else show();
          }}
          onClick={() => {
            if (!manual && !value.id) show();
          }}
          onChange={type}
          onKeyDown={onKeyDown}
        />
        {showing && (
          // Pressing inside the list must not take the focus (and the keyboard) away from the box.
          <div className="reg-suggest-panel" ref={panel} onMouseDown={(e) => e.preventDefault()}>
            <p className="reg-college-note">{message}</p>
            <ul id={`${id}-list`} role="listbox" aria-label={COPY.results}>
              {results.map((c) =>
                option(
                  c.id,
                  <>
                    <span className="reg-college-name">{c.name}</span>
                    <span className="reg-college-place">{c.district}</span>
                  </>
                )
              )}
              {option(OTHER, COPY.notListed, "reg-college-other")}
            </ul>
          </div>
        )}
      </div>
      <p id={`${id}-hint`} className="reg-hint">
        {manual ? (status === "failed" ? `${COPY.failed} ${COPY.otherHint}` : COPY.otherHint) : value.id ? COPY.pickedHint(list.find((c) => c.id === value.id)?.district) : COPY.hint}
      </p>
      {manual && (
        <button type="button" className="reg-link reg-college-switch" onClick={search}>
          {status === "failed" ? COPY.retry : COPY.back}
        </button>
      )}
      <p className="sr-only" role="status">{showing ? message : manual && status === "failed" ? COPY.failed : said}</p>
    </div>
  );
}
