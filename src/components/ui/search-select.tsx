import { useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useUserRoles, orderUsers, ROLE_NAMES } from "@/lib/user-order";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";

export type SelectOption = { value: string; label: string; hint?: string };

/** When `byRole` is set, options are user IDs: sort by role hierarchy then name, and show the role. */
function useRoleOrdered(options: SelectOption[], byRole: boolean | undefined): SelectOption[] {
  const roles = useUserRoles(!!byRole).data;
  if (!byRole || !roles) return options;
  return orderUsers(options, roles, (o) => o.value, (o) => o.label).map((o) => {
    const role = roles[o.value];
    return role ? { ...o, hint: o.hint ? `${ROLE_NAMES[role]} · ${o.hint}` : ROLE_NAMES[role] } : o;
  });
}
/** Value used for an "Other" choice; callers show their own text field and never save it as a record ID. */
export const OTHER = "__other";

const triggerCls =
  "flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-left text-base disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-9 md:text-sm";

/** Searchable single choice. */
export function SearchSelect({
  options: rawOptions, value, onChange, placeholder = "Select…", noneLabel, disabled, className, byRole, "aria-label": ariaLabel,
}: {
  options: SelectOption[]; value: string | null | undefined; onChange: (v: string) => void;
  placeholder?: string; noneLabel?: string; disabled?: boolean; className?: string; byRole?: boolean; "aria-label"?: string;
}) {
  const options = useRoleOrdered(rawOptions, byRole);
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild disabled={disabled}>
        <button type="button" role="combobox" aria-expanded={open} aria-label={ariaLabel} className={cn(triggerCls, className)}>
          <span className={cn("truncate", !cur && "text-muted-foreground")}>{cur ? cur.label : value ? "Unavailable" : noneLabel ?? placeholder}</span>
          <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-56 p-0" align="start">
        <Command>
          <CommandInput placeholder="Type to search…" />
          <CommandList>
            <CommandEmpty>No matches.</CommandEmpty>
            <CommandGroup>
              {noneLabel !== undefined && (
                <CommandItem value="__none__" onSelect={() => { onChange(""); setOpen(false); }}>
                  <Check className={cn("size-4", !value ? "opacity-100" : "opacity-0")} />{noneLabel}
                </CommandItem>
              )}
              {options.map((o) => (
                <CommandItem key={o.value} value={`${o.label} ${o.hint ?? ""} ${o.value}`} onSelect={() => { onChange(o.value); setOpen(false); }}>
                  <Check className={cn("size-4", value === o.value ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Searchable multiple choice with optional Select all (applies only to the options listed now). */
export function MultiSearchSelect({
  options: rawOptions, value, onChange, placeholder = "Select…", selectAll, disabled, className, byRole, "aria-label": ariaLabel,
}: {
  options: SelectOption[]; value: string[]; onChange: (v: string[]) => void;
  placeholder?: string; selectAll?: boolean; disabled?: boolean; className?: string; byRole?: boolean; "aria-label"?: string;
}) {
  const options = useRoleOrdered(rawOptions, byRole);
  const [open, setOpen] = useState(false);
  const set = new Set(value);
  const toggle = (v: string) => onChange(set.has(v) ? value.filter((x) => x !== v) : [...value, v]);
  const allOn = options.length > 0 && options.every((o) => set.has(o.value));
  const chosen = value.map((v) => options.find((o) => o.value === v) ?? { value: v, label: "Unavailable" });
  return (
    <div className={cn("min-w-0 space-y-2", className)}>
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild disabled={disabled}>
          <button type="button" role="combobox" aria-expanded={open} aria-label={ariaLabel} className={triggerCls}>
            <span className={cn("truncate", !value.length && "text-muted-foreground")}>
              {value.length ? `${value.length} selected` : placeholder}
            </span>
            <ChevronsUpDown className="size-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-56 p-0" align="start">
          <Command>
            <CommandInput placeholder="Type to search…" />
            <CommandList>
              <CommandEmpty>No matches.</CommandEmpty>
              <CommandGroup>
                {selectAll && options.length > 0 && (
                  <CommandItem value="__select_all__" onSelect={() => onChange(allOn ? value.filter((v) => !options.some((o) => o.value === v)) : Array.from(new Set([...value, ...options.map((o) => o.value)])))}>
                    <Check className={cn("size-4", allOn ? "opacity-100" : "opacity-0")} />
                    <span className="font-medium">{allOn ? "Clear all" : "Select all"}</span>
                  </CommandItem>
                )}
                {options.map((o) => (
                  <CommandItem key={o.value} value={`${o.label} ${o.hint ?? ""} ${o.value}`} onSelect={() => toggle(o.value)}>
                    <Check className={cn("size-4", set.has(o.value) ? "opacity-100" : "opacity-0")} />
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.hint && <span className="text-xs text-muted-foreground">{o.hint}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {chosen.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {chosen.map((o) => (
            <span key={o.value} className="inline-flex max-w-full items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground">
              <span className="truncate">{o.label}</span>
              {!disabled && (
                <button type="button" aria-label={`Remove ${o.label}`} onClick={() => toggle(o.value)} className="rounded-full hover:text-destructive">
                  <X className="size-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
