"use client";

import { useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "./dropdown-menu";
import { getBusinessDateIST } from "@/lib/format";
import { cn } from "@/lib/utils";

const weekdays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const dateParts = (value: string) => /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
const iso = (year: number, month: number, day: number) =>
  `${year.toString().padStart(4, "0")}-${(month + 1).toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;

export function DatePicker({ id, value, onChange, onBlur, disabled, error }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
  error?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => {
    const parts = dateParts(value || getBusinessDateIST());
    return new Date(Number(parts?.[1]), Number(parts?.[2]) - 1, 1);
  });
  const parts = dateParts(value);
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const offset = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const selected = (day: number) => iso(month.getFullYear(), month.getMonth(), day);

  return (
    <DropdownMenu open={open} onOpenChange={(next) => {
      if (next) {
        const current = dateParts(value || getBusinessDateIST());
        if (current) setMonth(new Date(Number(current[1]), Number(current[2]) - 1, 1));
      } else onBlur?.();
      setOpen(next);
    }} modal={false}>
      <DropdownMenuTrigger asChild>
        <button id={id} type="button" disabled={disabled}
          className={cn("flex h-11 w-full items-center justify-between rounded-xl border border-input bg-background px-3 text-left text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10 sm:text-sm", error && "border-destructive")}>
          <span>{parts ? `${parts[3]}/${parts[2]}/${parts[1]}` : "Select a date"}</span>
          <CalendarDays className="size-4 text-muted-foreground" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[min(19rem,calc(100vw-2rem))] p-3" onCloseAutoFocus={onBlur}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="grid size-9 place-items-center rounded-lg hover:bg-muted focus-visible:outline focus-visible:outline-ring"><ChevronLeft className="size-4" /></button>
          <span className="text-sm font-semibold" aria-live="polite">{month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</span>
          <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="grid size-9 place-items-center rounded-lg hover:bg-muted focus-visible:outline focus-visible:outline-ring"><ChevronRight className="size-4" /></button>
        </div>
        <div className="grid grid-cols-7 text-center text-xs text-muted-foreground" aria-hidden="true">{weekdays.map((day, index) => <span key={index} className="py-2">{day}</span>)}</div>
        <div className="grid grid-cols-7 gap-y-1" aria-label="Choose a date">
          {Array.from({ length: offset }, (_, i) => <span key={`blank-${i}`} />)}
          {Array.from({ length: days }, (_, i) => i + 1).map((day) => (
            <button key={day} type="button" aria-label={new Date(month.getFullYear(), month.getMonth(), day).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
              aria-pressed={selected(day) === value}
              onClick={() => { onChange(selected(day)); setOpen(false); onBlur?.(); }}
              className={cn("mx-auto grid size-9 place-items-center rounded-lg text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring", selected(day) === value && "bg-primary font-semibold text-primary-foreground hover:bg-primary/90")}>{day}</button>
          ))}
        </div>
        <div className="mt-3 border-t border-border pt-2 text-right"><button type="button" onClick={() => { onChange(getBusinessDateIST()); setOpen(false); onBlur?.(); }} className="rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-muted focus-visible:outline focus-visible:outline-ring">Today</button></div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
