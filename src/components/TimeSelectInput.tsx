import React, { useState, useEffect, useRef } from 'react';

export const TIME_OPTIONS: string[] = [];
for (let h = 7; h <= 22; h++) {
  for (let m = 0; m < 60; m += 15) {
    const hh = String(h).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    TIME_OPTIONS.push(`${hh}:${mm}`);
  }
}

export interface TimeSelectInputProps {
  value: string;
  placeholder: string;
  onChange: (val: string) => void;
  isInvalid?: boolean;
  openUpward?: boolean;
  id?: string;
  inputClassName?: string;
}

export function TimeSelectInput({
  value,
  placeholder,
  onChange,
  isInvalid,
  openUpward = false,
  id,
  inputClassName,
}: TimeSelectInputProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedOptionRef = useRef<HTMLDivElement>(null);

  const displayOptions = isSearching && searchQuery.trim() !== ''
    ? TIME_OPTIONS.filter(opt => opt.toLowerCase().includes(searchQuery.trim().toLowerCase()))
    : TIME_OPTIONS;

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setIsSearching(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
        setIsSearching(false);
      }
    };
    document.addEventListener('keydown', handleEscape, true);
    return () => document.removeEventListener('keydown', handleEscape, true);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && selectedOptionRef.current) {
      selectedOptionRef.current.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative w-full">
      <input
        id={id}
        type="text"
        placeholder={placeholder}
        value={value}
        onFocus={() => {
          setIsSearching(false);
          setSearchQuery('');
          setIsOpen(true);
        }}
        onChange={(e) => {
          const newVal = e.target.value;
          onChange(newVal);
          setSearchQuery(newVal);
          setIsSearching(true);
          setIsOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && isOpen) {
            e.stopPropagation();
            setIsOpen(false);
            setIsSearching(false);
          }
        }}
        className={`w-full bg-[var(--bg-app)] text-[var(--text-main)] rounded-lg outline-none transition-all ${
          inputClassName ?? 'px-2.5 py-1.5 text-xs'
        } ${
          isInvalid
            ? 'border-2 border-[var(--color-danger)] focus-visible:ring-0'
            : 'border border-[var(--border-subtle)] focus-visible:border-[var(--color-primary)] focus-visible:ring-1 focus-visible:ring-[var(--color-primary)]'
        }`}
      />
      
      {isOpen && (
        <div className={`absolute left-0 w-full max-h-36 overflow-y-auto bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-lg shadow-xl z-[250] py-1 select-none ${
          openUpward ? 'bottom-full mb-1' : 'top-full mt-1'
        }`}>
          {displayOptions.length > 0 ? (
            displayOptions.map((opt) => {
              const isSelected = value === opt;
              return (
                <div
                  key={opt}
                  ref={isSelected ? selectedOptionRef : undefined}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(opt);
                    setIsOpen(false);
                    setIsSearching(false);
                  }}
                  className={`touch-option px-3 py-1 text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-[var(--color-primary-solid)] text-white font-medium'
                      : 'text-[var(--text-main)] hover:bg-[var(--color-primary-light)] hover:text-[var(--color-primary)]'
                  }`}
                >
                  {opt}
                </div>
              );
            })
          ) : (
            <div className="px-3 py-1.5 text-xs text-[var(--text-muted)] text-center">
              No hay coincidencias
            </div>
          )}
        </div>
      )}
    </div>
  );
}
