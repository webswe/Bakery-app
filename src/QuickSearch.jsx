import React, {
  forwardRef,
  useDeferredValue,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Search, X } from "lucide-react";
import {
  buildQuickSearchIndex,
  normalizeQuickQuery,
  quickSearchResults,
} from "./quickSearchIndex.js";

const QuickSearch = forwardRef(function QuickSearch(
  { data, navigate, openAction, recentPages = [] },
  ref,
) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const container = useRef(null);
  const input = useRef(null);
  const resultList = useId();
  useImperativeHandle(ref, () => input.current, []);

  const normalized = normalizeQuickQuery(query);
  const deferred = useDeferredValue(normalized);
  const pending = normalized !== deferred;
  const { recipes, items, customers, orders } = data;
  const index = useMemo(
    () => buildQuickSearchIndex({ recipes, items, customers, orders }),
    [recipes, items, customers, orders],
  );
  const results = useMemo(
    () => quickSearchResults(index, deferred, recentPages),
    [index, deferred, recentPages],
  );
  const activeIndex = Math.min(active, results.length - 1);
  const optionId = (position) => `${resultList}-option-${position}`;
  const activeOption =
    open && !pending && activeIndex >= 0 ? optionId(activeIndex) : undefined;

  useEffect(() => {
    if (!open) return undefined;
    const closeOutside = (event) => {
      if (!container.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside, true);
    return () =>
      document.removeEventListener("pointerdown", closeOutside, true);
  }, [open]);

  const choose = (result) => {
    if ("recordId" in result) {
      const records = result.action === "recipe" ? recipes : items;
      const record =
        result.recordId &&
        records.find((entry) => entry.id === result.recordId);
      if (record) openAction(result.action, record);
      else navigate(result.page);
    } else if (result.action) {
      openAction(result.action);
    } else {
      navigate(result.page, result.context || {});
    }
    setQuery("");
    setActive(0);
    setOpen(false);
  };

  function handleKeys(event) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (!pending && results.length) {
        const offset = event.key === "ArrowDown" ? 1 : -1;
        const position = open
          ? Math.max(0, Math.min(results.length - 1, activeIndex + offset))
          : 0;
        setActive(position);
        document
          .getElementById(optionId(position))
          ?.scrollIntoView({ block: "nearest" });
      }
      return;
    }
    if (event.key === "Enter" && open) {
      event.preventDefault();
      const current = normalizeQuickQuery(event.currentTarget.value);
      // A fast Enter after typing must match the text actually in the input.
      const result =
        current === deferred
          ? results[activeIndex]
          : quickSearchResults(index, current, recentPages)[0];
      if (result) choose(result);
    }
  }

  return (
    <div
      className="quick-search"
      ref={container}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Search size={16} aria-hidden="true" />
      <input
        ref={input}
        value={query}
        role="combobox"
        aria-autocomplete="list"
        aria-controls={open ? resultList : undefined}
        aria-expanded={open}
        aria-activedescendant={activeOption}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={handleKeys}
        placeholder="Search workspace…"
        aria-label="Search pages and records or run an action"
      />
      {query && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setQuery("");
            setActive(0);
            setOpen(true);
            input.current?.focus();
          }}
        >
          <X size={14} />
        </button>
      )}
      <kbd>{navigator.platform.startsWith("Mac") ? "⌘ K" : "Ctrl K"}</kbd>
      {open && (
        <div className="quick-search-results">
          <div
            role="listbox"
            id={resultList}
            aria-label="Search suggestions"
            aria-busy={pending}
          >
            {!pending &&
              results.map((result, position) => (
                <button
                  id={optionId(position)}
                  type="button"
                  role="option"
                  tabIndex={-1}
                  aria-selected={activeIndex === position}
                  className={activeIndex === position ? "active" : ""}
                  key={`${result.type}-${result.label}-${position}`}
                  onMouseEnter={() => setActive(position)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(result)}
                >
                  <span>
                    <b>{result.label}</b>
                    <small>{result.detail}</small>
                  </span>
                  <em>{result.type}</em>
                </button>
              ))}
          </div>
          {pending && <p role="status">Searching…</p>}
          {!pending && !results.length && (
            <p role="status">No matching pages or records.</p>
          )}
        </div>
      )}
    </div>
  );
});

export default QuickSearch;
