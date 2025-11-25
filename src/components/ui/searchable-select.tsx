"use client";

import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ChevronDown, Check } from "lucide-react";

export interface SearchableSelectOption<T = any> {
  value: string;
  label: string;
  data?: T;
  searchableText?: string; // Additional text to search (e.g., parent name)
  disabled?: boolean;
  badge?: string; // Optional badge text to display
}

interface SearchableSelectProps<T = any> {
  options: SearchableSelectOption<T>[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  noResultsMessage?: string;
  className?: string;
  buttonClassName?: string;
  maxHeight?: string;
  disabled?: boolean;
  required?: boolean;
}

export function SearchableSelect<T = any>({
  options,
  value,
  onValueChange,
  placeholder = "Select an option",
  searchPlaceholder = "Search...",
  emptyMessage = "No options available.",
  noResultsMessage = "No results found.",
  className,
  buttonClassName,
  maxHeight = "300px",
  disabled = false,
  required = false,
}: SearchableSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Filter options based on search query
  const filteredOptions = useMemo(() => {
    if (!searchQuery) return options.filter((opt) => !opt.disabled);

    const searchLower = searchQuery.toLowerCase();
    return options.filter((opt) => {
      if (opt.disabled) return false;
      return (
        opt.label.toLowerCase().includes(searchLower) ||
        opt.searchableText?.toLowerCase().includes(searchLower) ||
        opt.badge?.toLowerCase().includes(searchLower)
      );
    });
  }, [options, searchQuery]);

  // Get selected option display
  const getSelectedDisplay = (): string => {
    if (!value) return placeholder;
    const selected = options.find((opt) => opt.value === value);
    return selected ? selected.label : placeholder;
  };

  const handleSelect = (optionValue: string) => {
    onValueChange(optionValue);
    setOpen(false);
    setSearchQuery("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className={`w-full justify-between border-primary ${buttonClassName || ""}`}
          type="button"
        >
          <span className="truncate">{getSelectedDisplay()}</span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className={`w-[var(--radix-popover-trigger-width)] p-0 ${className || ""}`}
        align="start"
      >
        <div className="p-2">
          <Input
            placeholder={searchPlaceholder}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-9"
          />
        </div>
        <div style={{ maxHeight }} className="overflow-auto">
          {filteredOptions.length === 0 ? (
            <div className="px-2 py-6 text-center text-sm text-muted-foreground">
              {searchQuery ? noResultsMessage : emptyMessage}
            </div>
          ) : (
            filteredOptions.map((option) => {
              const isSelected = value === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => handleSelect(option.value)}
                  disabled={option.disabled}
                  className={`w-full flex items-center justify-between px-2 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground rounded-sm ${
                    isSelected ? "bg-accent" : ""
                  } ${option.disabled ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  <span className="truncate">
                    {option.label}
                    {option.searchableText && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {option.searchableText}
                      </span>
                    )}
                    {option.badge && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        ({option.badge})
                      </span>
                    )}
                  </span>
                  {isSelected && <Check className="h-4 w-4 shrink-0" />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
