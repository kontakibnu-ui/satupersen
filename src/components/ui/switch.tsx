import { cn } from "@/lib/utils";

/**
 * A switch (DESIGN.md §14 wireframe, §22) built on a native checkbox, so the
 * browser keeps its state and keys. It has no label of its own: wrap it in a
 * `label`, which is also what makes the target large enough (DESIGN.md §5).
 */
export function Switch({ className, ...props }: Omit<React.ComponentProps<"input">, "type" | "role">) {
  return (
    <span className={cn("relative inline-flex h-[30px] w-[52px] shrink-0", className)}>
      <input
        type="checkbox"
        role="switch"
        className="peer absolute inset-0 cursor-pointer appearance-none rounded-full border border-control bg-surface-muted transition-colors duration-200 checked:border-primary checked:bg-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        {...props}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute top-1 left-1 size-[22px] rounded-full bg-control transition-transform duration-200 peer-checked:translate-x-[22px] peer-checked:bg-surface"
      />
    </span>
  );
}
