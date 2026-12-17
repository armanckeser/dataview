import { useMemo, useState } from "react";
import * as NumberParts from "@ui-sdk/react/number-input";
import * as SliderParts from "@ui-sdk/react/slider";
import { type NumberField, filterRows, scaleOf } from "../core/index.js";
import { useDataViewContext } from "../react/index.js";
import { INPUT, type Noun, counted, cx, formatNumber } from "./controls.js";

const THUMB = "size-4 rounded-full border-2 border-primary bg-background shadow-sm transition-shadow after:absolute after:-inset-3 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 data-dragging:ring-3 data-dragging:ring-ring/50";

/** How many rows have each value, a slider under the bars, and the two ends to type. */
export function RangeFilter<Row>({ field, noun }: { field: NumberField<Row>; noun: Noun }) {
  const dv = useDataViewContext<Row>();
  const scale = useMemo(() => scaleOf(field, dv.rows), [field, dv.rows]);
  const filter = dv.state.filters[field.id];
  const saved = filter?.op === "range" ? filter : { min: undefined, max: undefined };
  const [ends, setEnds] = useState<[number | null, number | null]>([
    saved.min === undefined ? scale.min : Number(saved.min),
    saved.max === undefined ? scale.max : Number(saved.max),
  ]);
  const [hovered, setHovered] = useState<number | null>(null);

  const { values, missing } = useMemo(() => {
    const read = filterRows(dv.view, dv.rows, dv.state, field.id).map(field.get);
    const known = read.filter((value): value is number => value !== null);
    return { values: known, missing: read.length - known.length };
  }, [dv.view, dv.rows, dv.state, field]);

  const stepOf = (value: number) => Math.min(scale.steps, Math.max(0, scale.toStep(value)));
  const valueAt = (step: number) => (step >= scale.steps ? scale.max : scale.toValue(step));
  const binOf = (value: number) => Math.min(scale.bins - 1, Math.floor((stepOf(value) / scale.steps) * scale.bins));
  const format = field.format ?? formatNumber;

  const low = ends[0] ?? scale.min;
  const high = ends[1] ?? scale.max;
  const bins = Array.from({ length: scale.bins }, () => 0);
  for (const value of values) bins[binOf(value)]!++;
  const tallest = Math.max(1, ...bins);
  const inRange = values.filter((value) => value >= low && value <= high).length;

  // Only the thumb that moved, so an exact number typed at the other end stays exact.
  const moved = (steps: number[], thumb: number | null): [number, number] =>
    thumb === 0 ? [valueAt(steps[0]!), high] : [low, valueAt(steps[1]!)];

  function save(nextLow: number, nextHigh: number) {
    setEnds([nextLow, nextHigh]);
    const min = nextLow > scale.min ? nextLow : undefined;
    const max = nextHigh < scale.max ? nextHigh : undefined;
    dv.setFilter(field.id, min === undefined && max === undefined ? null : { op: "range", min, max });
  }

  function describeBin(index: number) {
    const from = format(valueAt((index / scale.bins) * scale.steps));
    const to = format(valueAt(((index + 1) / scale.bins) * scale.steps));
    return `${scale.bins === scale.steps + 1 ? format(scale.toValue(index)) : `${from} to ${to}`}: ${bins[index]}`;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between">
        <span className="font-medium">{field.label}</span>
        <span className="text-xs tabular-nums text-muted-foreground">
          {hovered === null ? `${formatNumber(inRange)} of ${formatNumber(values.length + missing)}` : describeBin(hovered)}
        </span>
      </div>
      <div className="px-2">
        <div aria-hidden className="flex h-16 items-end gap-px" onPointerLeave={() => setHovered(null)}>
          {bins.map((count, index) => (
            <div key={index} className="flex h-full flex-1 items-end" onPointerEnter={() => setHovered(index)}>
              <div
                className={cx("w-full rounded-t-[2px]", index >= binOf(low) && index <= binOf(high) ? "bg-primary" : "bg-muted-foreground/30", hovered === index && "brightness-125")}
                style={{ height: count === 0 ? 0 : `max(2px, ${(100 * count) / tallest}%)` }}
              />
            </div>
          ))}
        </div>
        <SliderParts.Slider
          aria-label={`${field.label} range`}
          min={0}
          max={scale.steps}
          step={1}
          value={[Math.round(stepOf(Math.min(low, high))), Math.round(stepOf(Math.max(low, high)))]}
          format={(step) => format(valueAt(step))}
          onValueChange={(steps, { thumb }) => setEnds(moved(steps, thumb))}
          onValueCommit={(steps, { thumb }) => save(...moved(steps, thumb))}
        >
          <SliderParts.SliderControl className="flex h-5 touch-none items-center">
            <SliderParts.SliderTrack className="h-1 w-full rounded-full bg-muted">
              <SliderParts.SliderIndicator className="h-full rounded-full bg-primary" />
              <SliderParts.SliderThumb index={0} aria-label="Lowest" className={THUMB} />
              <SliderParts.SliderThumb index={1} aria-label="Highest" className={THUMB} />
            </SliderParts.SliderTrack>
          </SliderParts.SliderControl>
        </SliderParts.Slider>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {(["Lowest", "Highest"] as const).map((name, index) => (
          <label key={name} className="space-y-1 text-xs text-muted-foreground">
            {name}
            <NumberParts.NumberInput
              min={scale.min}
              max={scale.max}
              step={scale.precision}
              value={ends[index]}
              onValueChange={(value) => setEnds(index === 0 ? [value, ends[1]] : [ends[0], value])}
              onValueCommit={(value) => (index === 0
                ? save(value ?? scale.min, Math.max(value ?? scale.min, high))
                : save(Math.min(value ?? scale.max, low), value ?? scale.max))}
            >
              <NumberParts.NumberInputGroup>
                <NumberParts.NumberInputControl aria-label={`${name} ${field.label.toLowerCase()}`} className={cx(INPUT, "tabular-nums")} />
              </NumberParts.NumberInputGroup>
            </NumberParts.NumberInput>
          </label>
        ))}
      </div>
      {missing > 0 && (
        <p className="text-xs text-muted-foreground">
          {counted(missing, noun)} {missing === 1 ? "has" : "have"} no {field.label.toLowerCase()} yet. Setting a range hides {missing === 1 ? "it" : "them"}.
        </p>
      )}
    </div>
  );
}
