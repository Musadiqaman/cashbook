import { useState } from 'react';
import { CalendarDays, ChevronDown } from 'lucide-react';
import { addDays, dateLabel, today } from '../utils/format.js';
import { Button, Dialog, Field } from './UI.jsx';

function monthStart(value) {
  return `${value.slice(0, 7)}-01`;
}

function presetRange(period, currentDay) {
  if (period === 'today') return { period, from: currentDay, to: currentDay };
  if (period === 'yesterday') {
    const yesterday = addDays(currentDay, -1);
    return { period, from: yesterday, to: yesterday };
  }
  if (period === 'thisMonth') return { period, from: monthStart(currentDay), to: currentDay };
  if (period === 'lastMonth') {
    const lastDay = addDays(monthStart(currentDay), -1);
    return { period, from: monthStart(lastDay), to: lastDay };
  }
  return { period: 'allTime', from: '', to: '' };
}

const options = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['thisMonth', 'This month'],
  ['lastMonth', 'Last month'],
  ['allTime', 'All time'],
  ['custom', 'Custom dates'],
];

export function DateRangeFilter({ value, onChange, timezone = 'Asia/Karachi', maxDays = null, label: fieldLabel = '', className = '' }) {
  const currentDay = today(timezone);
  const [menuOpen, setMenuOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [draft, setDraft] = useState({ from: currentDay, to: currentDay });
  const label = options.find(([key]) => key === value.period)?.[1] || 'Today';
  const customDays = draft.from && draft.to ? Math.floor((Date.parse(`${draft.to}T00:00:00Z`) - Date.parse(`${draft.from}T00:00:00Z`)) / 86400000) + 1 : 0;
  const customRangeTooLong = Boolean(maxDays && customDays > maxDays);
  const rangeLabel = value.period === 'allTime'
    ? 'All dates'
    : value.from === value.to
      ? dateLabel(value.from, true)
      : `${dateLabel(value.from, true)} – ${dateLabel(value.to, true)}`;

  const choose = (period) => {
    setMenuOpen(false);
    if (period === 'custom') {
      setDraft({
        from: value.period === 'custom' && value.from ? value.from : currentDay,
        to: value.period === 'custom' && value.to ? value.to : currentDay,
      });
      setCustomOpen(true);
      return;
    }
    onChange(presetRange(period, currentDay));
  };

  const applyCustom = (event) => {
    event.preventDefault();
    if (!draft.from || !draft.to || draft.from > draft.to || draft.to > currentDay || customRangeTooLong) return;
    onChange({ period: 'custom', from: draft.from, to: draft.to });
    setCustomOpen(false);
  };

  return (
    <div className={`date-range-control ${fieldLabel ? 'has-label' : ''} ${className}`.trim()}>
      {fieldLabel && <span className="date-range-control-label">{fieldLabel}</span>}
      <div className="date-range-control-main">
        <div className="dashboard-date-picker">
          <button
            type="button"
            className={`date-filter-trigger ${menuOpen ? 'active' : ''}`}
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
          >
            <CalendarDays size={17} />
            <span>{label}</span>
            <ChevronDown size={16} />
          </button>
          {menuOpen && (
            <div className="date-filter-popover" role="menu">
              {options.map(([period, optionLabel]) => (
                <button
                  type="button"
                  role="menuitem"
                  key={period}
                  className={value.period === period ? 'selected' : ''}
                  onClick={() => choose(period)}
                >
                  {optionLabel}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="dashboard-range-label">{rangeLabel}</span>
      </div>
      <Dialog
        open={customOpen}
        onClose={() => setCustomOpen(false)}
        title="Custom date range"
        description="Choose the start and end dates for cashbook records."
      >
        <form className="form-stack date-range-dialog-body" onSubmit={applyCustom}>
          <div className="date-range-dialog-fields">
            <Field label="From date">
              <input
                type="date"
                min="2000-01-01"
                max={draft.to || currentDay}
                value={draft.from}
                required
                onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
              />
            </Field>
            <Field label="To date">
              <input
                type="date"
                min={draft.from || '2000-01-01'}
                max={currentDay}
                value={draft.to}
                required
                onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
              />
            </Field>
          </div>
          {customRangeTooLong && <p className="field-hint date-range-limit-hint">Choose a range of {maxDays} days or less for the Overview.</p>}
          <div className="dialog-footer date-range-dialog-footer">
            <Button type="button" variant="secondary" onClick={() => setCustomOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={!draft.from || !draft.to || draft.from > draft.to || draft.to > currentDay || customRangeTooLong}>Apply dates</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
