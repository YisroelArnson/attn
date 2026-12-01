import {
  SegmentedControl as SdkSegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";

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

const stop = (e: React.SyntheticEvent) => e.stopPropagation();

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  const classes = `segmented${className ? ` ${className}` : ""}`;

  // A one-shot picker has nothing selected, so it's a plain group of buttons.
  if (value === undefined) {
    return (
      <div className={classes} role="group" aria-label={ariaLabel} onClick={stop} onPointerDown={stop}>
        {options.map((opt) => (
          <button key={opt.value} type="button" className="segmented-option" onClick={() => onChange(opt.value)}>
            {opt.label}
          </button>
        ))}
      </div>
    );
  }

  // With a value it's a radio group: one Tab stop, arrow keys move the selection, the thumb slides.
  return (
    <SdkSegmentedControl
      className={classes}
      aria-label={ariaLabel}
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next as T);
      }}
      onClick={stop}
      onPointerDown={stop}
    >
      <SegmentedControlIndicator className="segmented-thumb" />
      {options.map((opt) => (
        <SegmentedControlItem key={opt.value} value={opt.value} className="segmented-option">
          {opt.label}
        </SegmentedControlItem>
      ))}
    </SdkSegmentedControl>
  );
}
