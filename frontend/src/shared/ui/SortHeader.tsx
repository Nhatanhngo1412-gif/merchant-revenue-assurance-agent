import { ArrowDown, ArrowUp } from "lucide-react";

interface SortHeaderProps {
  label: string;
  direction: "ascending" | "descending";
  onToggle: () => void;
  numeric?: boolean;
}

export function SortHeader({
  label,
  direction,
  onToggle,
  numeric = false,
}: SortHeaderProps) {
  return (
    <th scope="col" className={numeric ? "num" : undefined} aria-sort={direction}>
      <button type="button" className="th-sort-btn" onClick={onToggle}>
        <span>{label}</span>
        {direction === "ascending" ? (
          <ArrowUp size={12} aria-hidden="true" />
        ) : (
          <ArrowDown size={12} aria-hidden="true" />
        )}
      </button>
    </th>
  );
}
