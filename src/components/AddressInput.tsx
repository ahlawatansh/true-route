import React, { useEffect, useRef, useState } from 'react';
import type { PlacePoint } from '../types';
import { resolvePlacePoint, searchAddresses } from '../lib/geocoding';

interface AddressInputProps {
  placeholder: string;
  ariaLabel: string;
  value: PlacePoint | null;
  onChange: (place: PlacePoint | null) => void;
  pinActive?: boolean;
  onPinClick?: () => void;
  pinTitle?: string;
}

export const AddressInput: React.FC<AddressInputProps> = ({
  placeholder,
  ariaLabel,
  value,
  onChange,
  pinActive = false,
  onPinClick,
  pinTitle = 'Drop pin on map',
}) => {
  const [query, setQuery] = useState(value?.label ?? '');
  const [results, setResults] = useState<PlacePoint[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuery(value?.label ?? '');
  }, [value?.label]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery(value?.label ?? '');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [value?.label]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2 || (value && trimmed === value.label)) {
      setResults([]);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const hits = await searchAddresses(trimmed, controller.signal);
        setResults(hits);
        setHighlight(0);
      } catch {
        // Ignore aborts
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, value]);

  const selectPlace = async (place: PlacePoint) => {
    setQuery(place.label);
    setOpen(false);
    inputRef.current?.blur();
    if (place.magicKey) {
      setLoading(true);
      try {
        const resolved = await resolvePlacePoint(place);
        onChange(resolved);
      } catch {
        // Leave input unchanged if resolution fails
      } finally {
        setLoading(false);
      }
      return;
    }
    onChange(place);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(Math.max(0, results.length - 1), h + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
    } else if (e.key === 'Enter' && results[highlight]) {
      e.preventDefault();
      selectPlace(results[highlight]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery(value?.label ?? '');
    }
  };

  return (
    <div ref={containerRef} className="relative flex-1 min-w-0">
      <div
        className={`flex items-center gap-1.5 h-11 pl-3.5 pr-1.5 rounded-xl bg-[#080c18]/75 backdrop-blur-md border transition-colors ${
          pinActive
            ? 'border-blue-400/70 bg-blue-500/[0.07]'
            : open
            ? 'border-blue-500/65 bg-[#080c18]/92'
            : 'border-white/[0.08] hover:border-white/[0.15]'
        }`}
        onClick={() => {
          inputRef.current?.focus();
          setOpen(true);
        }}
      >
        <input
          ref={inputRef}
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={ariaLabel}
          className="w-full bg-transparent text-sm text-white placeholder:text-slate-500 outline-none truncate"
        />

        {loading ? (
          <span className="material-symbols-rounded text-[13px] text-blue-400 tr-spin shrink-0 mx-1">
            progress_activity
          </span>
        ) : query ? (
          <button
            type="button"
            aria-label={`Clear ${ariaLabel}`}
            onClick={(e) => {
              e.stopPropagation();
              setQuery('');
              setResults([]);
              onChange(null);
              inputRef.current?.focus();
            }}
            className="text-slate-500 hover:text-white transition-colors shrink-0 flex items-center justify-center p-1"
          >
            <span className="material-symbols-rounded" style={{ fontSize: '16px' }}>close</span>
          </button>
        ) : null}

        {onPinClick && (
          <button
            type="button"
            title={pinTitle}
            aria-label={pinTitle}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
              onPinClick();
            }}
            className={`flex items-center justify-center p-1 transition-colors shrink-0 ${
              pinActive
                ? 'text-blue-400'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <span className="material-symbols-rounded" style={{ fontSize: '16px' }}>push_pin</span>
          </button>
        )}
      </div>

      {open && query.trim().length >= 2 && (!value || query.trim() !== value.label) && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-xl bg-[#080c18]/96 border border-white/[0.09] shadow-[0_18px_48px_rgba(0,0,0,0.72)] backdrop-blur-xl overflow-hidden">
          {loading && results.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-slate-400">
              Searching exact addresses…
            </div>
          ) : results.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-slate-400">
              No address found — use the pin icon inside the bar.
            </div>
          ) : (
            <ul className="max-h-80 overflow-y-auto py-1">
              {results.map((pt, idx) => (
                <li key={`${pt.lat}-${pt.lng}-${idx}`}>
                  <button
                    type="button"
                    onMouseEnter={() => setHighlight(idx)}
                    onClick={() => selectPlace(pt)}
                    className={`w-full flex items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors ${
                      idx === highlight
                        ? 'bg-blue-500/18 text-white'
                        : 'text-slate-200 hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className={`material-symbols-rounded mt-1 shrink-0 transition-colors ${
                        idx === highlight ? 'text-slate-300' : 'text-slate-600'
                      }`}
                      style={{ fontSize: '16px', fontVariationSettings: "'FILL' 0, 'wght' 300" }}
                    >
                      location_on
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{pt.label}</div>
                      {pt.sublabel && (
                        <div className="text-[11px] text-slate-400 truncate">
                          {pt.sublabel}
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
