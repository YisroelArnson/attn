import type { CSSProperties } from "react";

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentedOption<T>>;
  /** Selected value. Omit for a one-shot picker (e.g. snooze durations) with no thumb. */
  value?: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  const selectedIndex = value === undefined ? -1 : options.findIndex((o) => o.value === value);
  const picker = value === undefined;

  return (
    <div
      className={`segmented${className ? ` ${className}` : ""}`}
      role={picker ? "group" : "radiogroup"}
      aria-label={ariaLabel}
      style={
        {
          "--segments": options.length,
          "--selected": Math.max(0, selectedIndex),
        } as CSSProperties
      }
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {selectedIndex >= 0 ? <span className="segmented-thumb" aria-hidden="true" /> : null}
      {options.map((opt, index) => (
        <button
          key={opt.value}
          type="button"
          className="segmented-option"
          role={picker ? undefined : "radio"}
          aria-checked={picker ? undefined : index === selectedIndex}
          data-selected={index === selectedIndex}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
