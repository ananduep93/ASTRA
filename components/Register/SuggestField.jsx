"use client";

/**
 * A text box that suggests a few answers in a list under it (Year), with the look and the keys of the
 * College field: arrows move, Enter picks, Escape closes the list. Anything else can still be typed.
 */
import { useId, useRef, useState } from "react";
import { normalise } from "@/lib/collegeSearch";
import { useListRoom } from "./useListRoom";

export default function SuggestField({ label, options, value, onChange, invalid, ...input }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrap = useRef(null);
  const panel = useRef(null);

  const q = normalise(value);
  // A picked answer (or an empty box) shows them all, so changing it is one tap.
  const list = !q || options.includes(value) ? options : options.filter((o) => ` ${normalise(o)}`.includes(` ${q}`));
  const showing = open && list.length > 0;
  const at = showing && active < list.length ? active : -1;
  useListRoom(showing, wrap, panel);

  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  const pick = (o) => {
    close();
    onChange(o);
  };
  const onKeyDown = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!showing) return setOpen(true);
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive(at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length);
    } else if (e.key === "Enter" && showing) {
      e.preventDefault();
      if (at >= 0) pick(list[at]);
    } else if (e.key === "Escape" && showing) {
      e.preventDefault(); // closes the list only, not the whole register page
      close();
    }
  };

  return (
    <div
      className="reg-field reg-suggest"
      ref={wrap}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <label htmlFor={id}>{label}</label>
      <div className="reg-suggest-box">
        <input
          {...input}
          id={id}
          type="text"
          autoComplete="off"
          value={value}
          aria-invalid={invalid || undefined}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showing}
          aria-controls={showing ? `${id}-list` : undefined}
          aria-activedescendant={at >= 0 ? `${id}-o-${at}` : undefined}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onChange={(e) => {
            setOpen(true);
            setActive(-1);
            onChange(e.target.value);
          }}
          onKeyDown={onKeyDown}
        />
        {showing && (
          // Pressing inside the list must not take the focus (and the keyboard) away from the box.
          <div className="reg-suggest-panel" ref={panel} onMouseDown={(e) => e.preventDefault()}>
            <ul id={`${id}-list`} role="listbox" aria-label={label}>
              {list.map((o, i) => (
                <li key={o} id={`${id}-o-${i}`} role="option" aria-selected={i === at} className="reg-suggest-option" onClick={() => pick(o)}>
                  {o}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
