import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { isValidTimeZone, todayKey, type DateKey } from "@/lib/dates";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * What the screens behind Uang share (Dompet, Target tabungan, Transaksi rutin,
 * Kategori & budget; DESIGN.md §24): who is asking, read on the server, and the
 * header with the way back.
 */
export async function loadToolPage(): Promise<{
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  userId: string;
  today: DateKey;
  isPremium: boolean;
}> {
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;

  if (!userId) {
    throw new Error("Halaman ini butuh sesi yang masih berlaku");
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("timezone, plan")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw new Error("Profil tidak bisa dibaca, jadi halaman ini belum bisa ditampilkan");
  }

  const timeZone = profile?.timezone && isValidTimeZone(profile.timezone) ? profile.timezone : "Asia/Jakarta";

  return { supabase, userId, today: todayKey(timeZone), isPremium: profile?.plan === "premium" };
}

export function ToolHeader({
  title,
  description,
  backHref = "/expenses",
  backLabel = "Uang",
}: {
  title: string;
  description?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <PageHeader
      eyebrow={
        <Link href={backHref} className="-ml-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary">
          <ChevronLeft aria-hidden="true" size={18} strokeWidth={1.8} />
          {backLabel}
        </Link>
      }
      title={title}
      description={description}
    />
  );
}

/** Stands where the add button would be once the free plan's slots are full (SUB-1). */
export function LimitNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-4 rounded-xl bg-surface-muted px-4 py-3 text-sm text-text">
      {children}{" "}
      <Link href="/settings/plan" className="inline-flex min-h-11 items-center font-semibold text-primary">
        Lihat Premium
      </Link>
    </p>
  );
}
