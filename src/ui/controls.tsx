import type { ComponentProps, ReactNode } from "react";
import { CheckIcon, ChevronLeft } from "lucide-react";
import * as CheckboxParts from "@ui-sdk/react/checkbox";
import * as PopoverParts from "@ui-sdk/react/popover";

// UI SDK's parts in the shadcn color names Stard and the wishlist already use (bg-muted, border-input, text-primary…).
// An app with other names maps them in its CSS; see the README.

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export const FOCUS = "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
export const POPUP = "rounded-lg border bg-popover text-popover-foreground shadow-md outline-none origin-(--transform-origin) transition-[opacity,scale] duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0 data-[presentation=popover]:data-starting-style:scale-95 data-[presentation=popover]:data-ending-style:scale-95 motion-reduce:transition-none";
/** One line that scrolls sideways when full. A finger needs no scrollbar; a mouse does. */
export const SCROLL_LINE = "overflow-x-auto overscroll-x-contain [scrollbar-width:none] pointer-fine:[scrollbar-width:thin]";
export const INPUT = "h-8 w-full rounded-md border border-input bg-input/30 px-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-11 pointer-coarse:text-base";
export const ROW = "flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-1 hover:bg-muted/50 pointer-coarse:min-h-11";

export const formatNumber = (value: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxParts.Checkbox>) {
  return (
    <CheckboxParts.Checkbox
      className={cx(
        "relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input bg-input/30 transition-colors after:absolute after:-inset-2 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-indeterminate:border-primary data-disabled:opacity-50",
        FOCUS,
        className as string | undefined,
      )}
      {...props}
    >
      <CheckboxParts.CheckboxIndicator>
        <CheckIcon className="size-3.5" />
      </CheckboxParts.CheckboxIndicator>
    </CheckboxParts.Checkbox>
  );
}

/** A popover beside its trigger, or a sheet from the bottom edge on a phone. */
export function Panel({ trigger, label, align = "start", onClosed, children }: {
  trigger: ComponentProps<typeof PopoverParts.PopoverTrigger>;
  label: string;
  align?: "start" | "end";
  onClosed?: () => void;
  children: ReactNode;
}) {
  return (
    <PopoverParts.Popover presentation="auto" onOpenChangeComplete={(open) => { if (!open) onClosed?.(); }}>
      <PopoverParts.PopoverTrigger {...trigger} />
      <PopoverParts.PopoverContent
        aria-label={label}
        align={align}
        sideOffset={6}
        collisionPadding={16}
        className={cx(
          POPUP,
          "max-h-(--available-height) overflow-y-auto overscroll-contain p-3 text-left text-sm font-normal whitespace-normal",
          "data-[presentation=popover]:w-72 data-[presentation=sheet]:w-full data-[presentation=sheet]:rounded-b-none data-[presentation=sheet]:p-4 data-[presentation=sheet]:pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] [--sheet-backdrop:rgb(0_0_0/0.6)]",
        )}
      >
        {children}
      </PopoverParts.PopoverContent>
    </PopoverParts.Popover>
  );
}

/** Buttons on one line where one is on. */
export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T | null;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <div role="group" aria-label={label} className={cx("-m-1 flex gap-1.5 p-1", SCROLL_LINE)}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
            className={cx("h-8 flex-1 shrink-0 rounded-md border border-input px-2.5 whitespace-nowrap transition-colors hover:bg-muted aria-pressed:border-primary/50 aria-pressed:bg-primary/15 aria-pressed:text-primary pointer-coarse:h-11", FOCUS)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TextButton({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cx("rounded-sm text-primary underline-offset-4 hover:underline", FOCUS, className)} {...props} />;
}

export function CheckRow({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return (
    <label className={ROW}>
      <Checkbox checked={checked} onCheckedChange={(next) => onChange(next === true)} />
      {children}
    </label>
  );
}

export function BackTo({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex items-center gap-1 pb-1 font-medium">
      <button type="button" aria-label="Back" onClick={onBack} className={cx("flex size-8 items-center justify-center rounded-md hover:bg-muted pointer-coarse:size-11", FOCUS)}><ChevronLeft className="size-4" /></button>
      {title}
    </div>
  );
}

/** What the rows are called, for counts and notes: "repo" and "repos". */
export interface Noun {
  one: string;
  many: string;
}

export const counted = (count: number, noun: Noun) => `${formatNumber(count)} ${count === 1 ? noun.one : noun.many}`;
