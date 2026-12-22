import { Check, ChevronDown, Search } from "lucide-react";
import { KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { useI18n } from "../../providers/I18nProvider";

export interface SelectOption {
  value: string;
  label: string;
  code?: string;
  hint?: string;
}

interface CustomSelectProps {
  id?: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  disabled?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  minWidth?: number;
}

export function CustomSelect({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  placeholder,
  searchable,
  searchPlaceholder,
  disabled = false,
  compact = false,
  fullWidth = false,
  minWidth,
}: CustomSelectProps) {
  const { locale } = useI18n();
  const resolvedPlaceholder = placeholder ?? (locale === "vi" ? "Chọn…" : "Select…");
  const resolvedSearchPlaceholder =
    searchPlaceholder ?? (locale === "vi" ? "Lọc nhanh…" : "Quick filter…");
  const autoId = useId();
  const triggerId = id ?? `cselect-${autoId}`;
  const listboxId = `${triggerId}-listbox`;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const enableSearch = searchable ?? options.length > 8;

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) ?? null,
    [options, value],
  );

  const filteredOptions = useMemo(() => {
    if (!enableSearch || !filter.trim()) return options;
    const q = filter.trim().toLowerCase();
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.code && o.code.toLowerCase().includes(q)) ||
        o.value.toLowerCase().includes(q),
    );
  }, [enableSearch, filter, options]);

  useEffect(() => {
    if (!open) return;
    const idx = filteredOptions.findIndex((o) => o.value === value);
    setActiveIndex(idx >= 0 ? idx : 0);
  }, [open, filteredOptions, value]);

  useEffect(() => {
    if (!open) return;
    if (enableSearch) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setFilter("");
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open, enableSearch]);

  const commitSelection = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    setFilter("");
    triggerRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (disabled) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      setFilter("");
      triggerRef.current?.focus();
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (filteredOptions.length ? (prev + 1) % filteredOptions.length : 0));
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        filteredOptions.length ? (prev - 1 + filteredOptions.length) % filteredOptions.length : 0,
      );
      return;
    }

    if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(Math.max(0, filteredOptions.length - 1));
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredOptions[activeIndex];
      if (target) {
        commitSelection(target.value);
      }
    }
  };

  const activeOptionId =
    open && filteredOptions[activeIndex]
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  return (
    <div
      ref={rootRef}
      className={`cselect${fullWidth ? " cselect--full" : ""}${open ? " is-open" : ""}`}
      style={minWidth ? { minWidth } : undefined}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        disabled={disabled}
        className={`cselect-trigger${compact ? " cselect-trigger--sm" : ""}`}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => !prev);
            if (open) setFilter("");
          }
        }}
        onKeyDown={handleKeyDown}
      >
        <span className="cselect-value">
          {selectedOption ? (
            <>
              {selectedOption.code ? (
                <span className="cselect-code mono" translate="no">
                  {selectedOption.code}
                </span>
              ) : null}
              <span className="cselect-label">{selectedOption.label}</span>
            </>
          ) : (
            <span className="cselect-placeholder">{resolvedPlaceholder}</span>
          )}
        </span>
        <ChevronDown size={14} aria-hidden="true" className="cselect-chevron" />
      </button>

      {open ? (
        <div className="cselect-popover">
          {enableSearch ? (
            <div className="cselect-search-wrap">
              <Search size={13} aria-hidden="true" className="cselect-search-icon" />
              <input
                ref={searchInputRef}
                type="search"
                spellCheck={false}
                autoComplete="off"
                className="cselect-search"
                value={filter}
                placeholder={resolvedSearchPlaceholder}
                aria-label={resolvedSearchPlaceholder}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleKeyDown}
              />
            </div>
          ) : null}

          <ul
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel ?? resolvedPlaceholder}
            className="cselect-listbox"
          >
            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isFocused = idx === activeIndex;
                return (
                  <li
                    key={opt.value || "__empty__"}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    className={`cselect-option${isSelected ? " is-selected" : ""}${isFocused ? " is-focused" : ""}`}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => commitSelection(opt.value)}
                  >
                    <span className="cselect-option-main">
                      {opt.code ? (
                        <span className="cselect-code mono" translate="no">
                          {opt.code}
                        </span>
                      ) : null}
                      <span className="cselect-option-text">
                        <span>{opt.label}</span>
                        {opt.hint ? <span className="cselect-option-hint">{opt.hint}</span> : null}
                      </span>
                    </span>
                    <span className="cselect-check" aria-hidden="true">
                      {isSelected ? <Check size={14} strokeWidth={2.25} /> : null}
                    </span>
                  </li>
                );
              })
            ) : (
              <li role="option" aria-selected={false} aria-disabled="true" className="cselect-empty">
                {locale === "vi" ? "Không tìm thấy mục phù hợp" : "No matching options"}
              </li>
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
