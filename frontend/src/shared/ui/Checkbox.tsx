import { Check } from "lucide-react";
import { useId } from "react";

interface CheckboxProps {
  id?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  pill?: boolean;
  disabled?: boolean;
}

export function Checkbox({
  id,
  checked,
  onChange,
  label,
  pill = false,
  disabled = false,
}: CheckboxProps) {
  const autoId = useId();
  const inputId = id ?? `chk-${autoId}`;

  return (
    <label
      htmlFor={inputId}
      className={`checkbox-field${pill ? " checkbox-field--pill" : ""}${checked ? " is-checked" : ""}${disabled ? " is-disabled" : ""}`}
    >
      <span className="checkbox-control">
        <input
          id={inputId}
          type="checkbox"
          className="checkbox-input"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="checkbox-box" aria-hidden="true">
          <Check size={12} strokeWidth={2.6} className="checkbox-icon" />
        </span>
      </span>
      <span className="checkbox-label">{label}</span>
    </label>
  );
}
