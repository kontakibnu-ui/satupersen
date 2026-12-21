"use client";

import {
  Banknote,
  Briefcase,
  Bus,
  Clapperboard,
  Ellipsis,
  Gift,
  GraduationCap,
  HandCoins,
  Receipt,
  Store,
  Tag,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import { categoriesFor, categoryLabel, isCustomCategory, type CategoryNames, type EntryType } from "@/lib/expenses";
import { ChipChoice } from "./tool-fields";

/**
 * The icon of each built-in category in the list and the picker (EXP-3), and
 * one shared tag for the user's own (EXP-13). In the list every icon sits in
 * the same 36 px `primary-soft` circle (§14.3).
 */
const CATEGORY_ICONS: Record<EntryType, Record<string, LucideIcon>> = {
  expense: {
    makan: Utensils,
    transport: Bus,
    kuliah_kerja: GraduationCap,
    hiburan: Clapperboard,
    tagihan: Receipt,
    lainnya: Ellipsis,
  },
  income: {
    gaji: Banknote,
    uang_saku: HandCoins,
    usaha: Store,
    bonus: Gift,
    lainnya: Briefcase,
  },
};

export function categoryIcon(type: EntryType, category: string): LucideIcon {
  return isCustomCategory(category) ? Tag : (CATEGORY_ICONS[type][category] ?? CATEGORY_ICONS[type].lainnya);
}

export type CustomCategoryOption = { value: string; type: EntryType; name: string };

/**
 * The categories of one type as pills: the built-in ones, then the user's own.
 * An entry that carries one no longer offered (archived, or premium ended)
 * still shows it, so saving the entry never changes its category.
 */
export function CategoryChoice({
  type,
  value,
  onChange,
  custom,
  names,
}: {
  type: EntryType;
  value: string | null;
  onChange: (value: string) => void;
  custom: readonly CustomCategoryOption[];
  names: CategoryNames;
}) {
  const offered = [
    ...categoriesFor(type),
    ...custom.filter((entry) => entry.type === type).map((entry) => ({ value: entry.value, label: entry.name })),
  ];
  const options =
    value !== null && isCustomCategory(value) && !offered.some((entry) => entry.value === value)
      ? [...offered, { value, label: categoryLabel(value, type, names) }]
      : offered;

  return (
    <ChipChoice
      label="Kategori"
      name="category"
      options={options.map((entry) => {
        const Icon = categoryIcon(type, entry.value);

        return { ...entry, icon: <Icon aria-hidden="true" size={16} strokeWidth={2} className="shrink-0" /> };
      })}
      value={value}
      onChange={onChange}
    />
  );
}
