import type { LucideIcon } from "lucide-react";
import { Card, IconBadge } from "@/components/ui/card";

/** The empty state of DESIGN.md §14.3 with the words of §22.2; `children` is the sentence, `action` what follows it. */
export function NoticeCard({
  icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <Card className="mt-6 flex flex-col items-center py-10 text-center">
      <IconBadge icon={icon} size="lg" />
      <h2 className="mt-4 font-heading text-base font-bold text-text">{title}</h2>
      <p className="mt-1 max-w-sm text-base text-text-muted">{children}</p>
      {action}
    </Card>
  );
}
