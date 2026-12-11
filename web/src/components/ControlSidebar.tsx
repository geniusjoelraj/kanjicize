"use client";

import { useId } from "react";
import {
  CHAR_PRESETS,
  COLOR_MODES,
  DEFAULT_OPTIONS,
  KanjicizeOptions,
  splitRampChars,
} from "@/lib/kanjicize";

interface ControlSidebarProps {
  options: KanjicizeOptions;
  onChange: (updater: (prev: KanjicizeOptions) => KanjicizeOptions) => void;
  gridInfo: { cols: number; rows: number } | null;
}

const QUALITY_STOPS = [40, 72, 104, 140] as const;

export function ControlSidebar({
  options,
  onChange,
  gridInfo,
}: ControlSidebarProps) {
  const baseId = useId();
  const qualityId = `${baseId}-quality`;
  const rampInputId = `${baseId}-ramp`;
  const reverseId = `${baseId}-reverse`;
  const brightnessId = `${baseId}-brightness`;
  const contrastId = `${baseId}-contrast`;
  const saturationId = `${baseId}-saturation`;
  const mirrorId = `${baseId}-mirror`;

  const effectiveRamp = splitRampChars(options.chars, options.reverseChars);
  const activePreset = CHAR_PRESETS.find((p) => p.chars === options.chars);

  return (
    <aside
      aria-label="Kanji rendering customization"
      className="flex min-w-0 flex-col gap-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Customization
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            {gridInfo
              ? `${gridInfo.cols} × ${gridInfo.rows} glyphs (${(gridInfo.cols * gridInfo.rows).toLocaleString()} cells)`
              : "Adjust palette, density & tone"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange(() => ({ ...DEFAULT_OPTIONS }))}
          className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--accent)]"
        >
          Reset
        </button>
      </div>

      {/* Color Mode */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Color Mode
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {COLOR_MODES.map((mode) => {
            const checked = options.colorMode === mode.id;
            const inputId = `${baseId}-color-${mode.id}`;
            return (
              <label
                key={mode.id}
                htmlFor={inputId}
                className={`flex cursor-pointer flex-col gap-1.5 rounded-lg border p-2.5 text-left transition ${
                  checked
                    ? "border-[var(--accent)] bg-[var(--bg-subtle)]"
                    : "border-[var(--border-subtle)] hover:border-[var(--text-muted)]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    id={inputId}
                    type="radio"
                    name={`${baseId}-color-mode`}
                    value={mode.id}
                    checked={checked}
                    onChange={() =>
                      onChange((prev) => ({ ...prev, colorMode: mode.id }))
                    }
                    className="h-3.5 w-3.5 shrink-0"
                  />
                  <span className="flex items-center gap-0.5" aria-hidden="true">
                    {mode.swatch.map((hex, i) => (
                      <span
                        key={i}
                        className="h-2.5 w-2.5 rounded-full border border-black/15 dark:border-white/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                </div>
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  {mode.label}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Quality / Resolution */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <label
            htmlFor={qualityId}
            className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
          >
            Quality (Columns)
          </label>
          <span className="font-mono text-xs font-semibold text-[var(--text-primary)]">
            {options.quality} cols
          </span>
        </div>
        <input
          id={qualityId}
          type="range"
          min={20}
          max={160}
          step={2}
          value={options.quality}
          onChange={(e) =>
            onChange((prev) => ({
              ...prev,
              quality: Number(e.target.value),
            }))
          }
          className="min-h-[32px] w-full cursor-pointer"
        />
        <div className="grid grid-cols-4 gap-1.5">
          {QUALITY_STOPS.map((stop) => (
            <button
              key={stop}
              type="button"
              onClick={() => onChange((prev) => ({ ...prev, quality: stop }))}
              className={`min-h-[34px] rounded border px-2 py-1 font-mono text-xs transition sm:min-h-0 sm:text-[11px] ${
                options.quality === stop
                  ? "border-[var(--accent)] bg-[var(--bg-subtle)] font-semibold text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {stop}
            </button>
          ))}
        </div>
      </div>

      {/* Character Ramp */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Characters
          </span>
          <span className="font-mono text-[11px] text-[var(--text-muted)]">
            {effectiveRamp.length} glyphs
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {CHAR_PRESETS.map((preset) => {
            const isSelected = activePreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() =>
                  onChange((prev) => ({
                    ...prev,
                    chars: preset.chars,
                    charAspectRatio: preset.defaultAspect,
                  }))
                }
                className={`rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                  isSelected
                    ? "border-[var(--accent)] bg-[var(--bg-subtle)] font-semibold text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="block truncate">{preset.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex min-w-0 flex-col gap-1">
          <label
            htmlFor={rampInputId}
            className="text-xs text-[var(--text-muted)]"
          >
            Custom character ramp (dark → bright)
          </label>
          <input
            id={rampInputId}
            type="text"
            value={options.chars}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, chars: e.target.value }))
            }
            placeholder="鬱森冊花代日三二一丶"
            className="w-full min-w-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 font-mono text-sm tracking-widest text-[var(--text-primary)]"
          />
          <p className="truncate font-mono text-[11px] text-[var(--text-muted)]">
            Active order: {effectiveRamp.map((c) => (c === " " ? "␣" : c)).join(" ")}
          </p>
        </div>

        <label
          htmlFor={reverseId}
          className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2.5 text-xs"
        >
          <span className="font-medium text-[var(--text-primary)]">
            Reverse character order <code className="font-mono text-[11px] text-[var(--text-muted)]">[::-1]</code>
          </span>
          <input
            id={reverseId}
            type="checkbox"
            checked={options.reverseChars}
            onChange={(e) =>
              onChange((prev) => ({ ...prev, reverseChars: e.target.checked }))
            }
            className="h-5 w-5 shrink-0 cursor-pointer sm:h-4 sm:w-4"
          />
        </label>
      </div>

      {/* Tone & Geometry */}
      <details className="group rounded-lg border border-[var(--border-subtle)] p-3" open>
        <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
          Tone &amp; Geometry
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={brightnessId} className="text-[var(--text-primary)]">
                Brightness
              </label>
              <span className="font-mono text-[var(--text-muted)]">
                {options.brightness > 0 ? `+${options.brightness}` : options.brightness}
              </span>
            </div>
            <input
              id={brightnessId}
              type="range"
              min={-75}
              max={75}
              step={5}
              value={options.brightness}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  brightness: Number(e.target.value),
                }))
              }
              className="min-h-[32px] w-full cursor-pointer"
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor={contrastId} className="text-[var(--text-primary)]">
                Contrast
              </label>
              <span className="font-mono text-[var(--text-muted)]">
                {options.contrast > 0 ? `+${options.contrast}` : options.contrast}
              </span>
            </div>
            <input
              id={contrastId}
              type="range"
              min={-75}
              max={75}
              step={5}
              value={options.contrast}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  contrast: Number(e.target.value),
                }))
              }
              className="min-h-[32px] w-full cursor-pointer"
            />
          </div>

          {options.colorMode === "true-color" && (
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor={saturationId} className="text-[var(--text-primary)]">
                  Saturation
                </label>
                <span className="font-mono text-[var(--text-muted)]">
                  {options.saturation}%
                </span>
              </div>
              <input
                id={saturationId}
                type="range"
                min={0}
                max={200}
                step={5}
                value={options.saturation}
                onChange={(e) =>
                  onChange((prev) => ({
                    ...prev,
                    saturation: Number(e.target.value),
                  }))
                }
                className="min-h-[32px] w-full cursor-pointer"
              />
            </div>
          )}

          <label
            htmlFor={mirrorId}
            className="flex cursor-pointer items-center justify-between pt-1 text-xs"
          >
            <span className="font-medium text-[var(--text-primary)]">
              Mirror horizontally
            </span>
            <input
              id={mirrorId}
              type="checkbox"
              checked={options.mirror}
              onChange={(e) =>
                onChange((prev) => ({ ...prev, mirror: e.target.checked }))
              }
              className="h-5 w-5 shrink-0 cursor-pointer sm:h-4 sm:w-4"
            />
          </label>
        </div>
      </details>
    </aside>
  );
}
