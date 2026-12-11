export const CSS = /* css */ `
.rcc-root {
  --rcc-bg: rgba(16, 18, 28, 0.92);
  --rcc-line: rgba(255, 255, 255, 0.12);
  --rcc-text: #e9ebf5;
  --rcc-dim: rgba(233, 235, 245, 0.55);
  --rcc-accent: #ffd43b;
  --rcc-accent-ink: #1b1400;
  --rcc-handle: #ffffff;
  --rcc-radius: 10px;
  position: fixed;
  inset: 0;
  z-index: 2147483001;
  pointer-events: none;
  font: 12px/1.35 ui-sans-serif, system-ui, -apple-system, sans-serif;
  color: var(--rcc-text);
}
.rcc-root * { box-sizing: border-box; }

.rcc-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.rcc-svg .rcc-hit { pointer-events: all; cursor: grab; touch-action: none; }
.rcc-svg .rcc-hit:active { cursor: grabbing; }

.rcc-panel {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 290px;
  max-height: calc(100% - 24px);
  overflow: auto;
  pointer-events: auto;
  background: var(--rcc-bg);
  border: 1px solid var(--rcc-line);
  border-radius: var(--rcc-radius);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
  display: flex;
  flex-direction: column;
}
.rcc-panel.rcc-left { right: auto; left: 12px; }

.rcc-section { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; }
.rcc-section + .rcc-section { border-top: 1px solid var(--rcc-line); }
.rcc-row { display: flex; align-items: center; gap: 6px; }
.rcc-grow { flex: 1; min-width: 0; }
.rcc-title { font-weight: 600; font-size: 13px; }
.rcc-label { color: var(--rcc-dim); font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; }
.rcc-note { color: var(--rcc-dim); font-size: 11px; }

.rcc-field { display: grid; grid-template-columns: 74px 1fr 46px; align-items: center; gap: 8px; }
.rcc-field > span:first-child { color: var(--rcc-dim); }
.rcc-field input[type='range'] { width: 100%; accent-color: var(--rcc-accent); }
:is(.rcc-field, .rcc-color) input[type='number'] {
  width: 100%;
  padding: 2px 4px;
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: right;
  color: var(--rcc-text);
  background: transparent;
  border: 1px solid transparent;
  border-radius: 4px;
  -moz-appearance: textfield;
}
:is(.rcc-field, .rcc-color) input[type='number']:hover,
:is(.rcc-field, .rcc-color) input[type='number']:focus { border-color: var(--rcc-line); outline: none; }
:is(.rcc-field, .rcc-color) input::-webkit-inner-spin-button { display: none; }
.rcc-field.rcc-changed > span:first-child { color: var(--rcc-accent); }
.rcc-label.rcc-changed { color: var(--rcc-accent); }

.rcc-color input[type='number'] { width: 44px; flex: none; }
.rcc-color .rcc-share { width: 42px; flex: none; text-align: right; font-variant-numeric: tabular-nums; }
.rcc-swatch {
  flex: none;
  width: 22px;
  height: 22px;
  padding: 0;
  background: none;
  border: 1px solid var(--rcc-line);
  border-radius: 5px;
  cursor: pointer;
}
span.rcc-swatch { cursor: default; }
.rcc-swatch::-webkit-color-swatch-wrapper { padding: 0; }
.rcc-swatch::-webkit-color-swatch { border: 0; border-radius: 4px; }
.rcc-swatch::-moz-color-swatch { border: 0; border-radius: 4px; }
.rcc-hex { font-family: ui-monospace, monospace; overflow: hidden; text-overflow: ellipsis; }

.rcc-btn {
  padding: 5px 9px;
  font: inherit;
  color: var(--rcc-text);
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid var(--rcc-line);
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}
.rcc-btn:hover { background: rgba(255, 255, 255, 0.14); }
.rcc-btn:disabled { opacity: 0.4; cursor: default; }
.rcc-btn.rcc-on { background: var(--rcc-accent); color: var(--rcc-accent-ink); border-color: transparent; }
.rcc-btn.rcc-primary { background: var(--rcc-accent); color: var(--rcc-accent-ink); border-color: transparent; font-weight: 600; }
.rcc-btn.rcc-icon { padding: 5px 8px; }

.rcc-select {
  padding: 4px 6px;
  font: inherit;
  color: var(--rcc-text);
  background: rgba(255, 255, 255, 0.07);
  border: 1px solid var(--rcc-line);
  border-radius: 6px;
}
.rcc-select option { color: #000; }

.rcc-toggle { display: flex; align-items: center; gap: 6px; color: var(--rcc-dim); cursor: pointer; user-select: none; }
.rcc-toggle input { accent-color: var(--rcc-accent); }

.rcc-launcher {
  position: absolute;
  left: 12px;
  bottom: 12px;
  width: 36px;
  height: 36px;
  pointer-events: auto;
  display: grid;
  place-items: center;
  font-size: 18px;
  background: var(--rcc-bg);
  border: 1px solid var(--rcc-line);
  border-radius: 50%;
  cursor: pointer;
  opacity: 0.6;
  transition: opacity 0.15s;
}
.rcc-launcher:hover { opacity: 1; }
.rcc-badge {
  padding: 1px 6px;
  font-size: 10px;
  font-weight: 600;
  color: var(--rcc-accent-ink);
  background: var(--rcc-accent);
  border-radius: 999px;
}
.rcc-copy-fallback {
  width: 100%;
  height: 140px;
  padding: 6px;
  font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: var(--rcc-text);
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid var(--rcc-line);
  border-radius: 6px;
  resize: vertical;
}

.rcc-picker { position: fixed; inset: 0; pointer-events: auto; cursor: crosshair; z-index: 3; }
.rcc-pick-box {
  position: fixed;
  pointer-events: none;
  outline: 2px solid var(--rcc-accent);
  outline-offset: 1px;
  background: rgba(255, 212, 59, 0.12);
  border-radius: 3px;
}
.rcc-pick-label {
  position: absolute;
  left: -2px;
  bottom: calc(100% + 6px);
  max-width: 70vw;
  padding: 3px 7px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 600 11px/1.4 ui-monospace, monospace;
  color: var(--rcc-accent-ink);
  background: var(--rcc-accent);
  border-radius: 5px;
}
.rcc-pick-hint {
  position: fixed;
  top: 12px;
  left: 50%;
  translate: -50% 0;
  padding: 7px 12px;
  pointer-events: none;
  color: var(--rcc-text);
  background: var(--rcc-bg);
  border: 1px solid var(--rcc-line);
  border-radius: 999px;
}
`
