import {
  AlertOctagon,
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
} from "lucide-react";

interface PriorityBadgeProps {
  priority: string;
  label?: string;
}

export function PriorityBadge({ priority, label }: PriorityBadgeProps) {
  const code = ["P0", "P1", "P2", "P3", "P4"].includes(priority) ? priority : "P4";
  const Icon =
    code === "P0"
      ? AlertOctagon
      : code === "P1"
        ? AlertTriangle
        : code === "P2"
          ? Clock
          : code === "P3"
            ? BookOpenCheck
            : CheckCircle2;

  return (
    <span className={`prio-badge prio-${code}`}>
      <Icon size={13} strokeWidth={1.9} aria-hidden="true" />
      <span translate="no">{code}</span>
      {label ? <span>· {label}</span> : null}
    </span>
  );
}
