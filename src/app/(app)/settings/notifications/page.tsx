import { Bell, ChevronLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { indonesianZoneName, isValidTimeZone } from "@/lib/dates";
import { pushPublicKey } from "@/lib/push/send";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isWhatsAppConfigured } from "@/lib/whatsapp/client";
import { NoticeCard } from "./notice-card";
import { NotificationsPanel } from "./notifications-panel";

export const metadata: Metadata = {
  title: "Notifikasi · Satu Persen",
};

/**
 * Notifikasi (PRD.md NOTIF, DESIGN.md §22): which news comes at which hour, and
 * turning it on or off for this browser. What the server knows is read here;
 * what only the browser knows (support, permission) is found by the panel.
 */
export default async function NotificationsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;

  if (!userId) {
    throw new Error("Halaman ini butuh sesi yang masih berlaku");
  }

  const publicKey = pushPublicKey();
  const [profile, settings, devices, link] = await Promise.all([
    supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle(),
    supabase.from("push_settings").select("results, plan_morning, write_evening").eq("user_id", userId).maybeSingle(),
    supabase.from("push_subscriptions").select("id", { count: "exact", head: true }).eq("user_id", userId),
    supabase.from("whatsapp_links").select("verified_at, opted_in").eq("user_id", userId).maybeSingle(),
  ]);

  if (profile.error || settings.error || devices.error || link.error) {
    throw new Error("Pengaturan notifikasi tidak bisa dibaca, jadi halaman ini belum bisa ditampilkan");
  }

  const savedZone = (profile.data?.timezone as string | undefined) ?? "Asia/Jakarta";
  const timeZone = isValidTimeZone(savedZone) ? savedZone : "Asia/Jakarta";

  return (
    <main className="py-6 md:py-10">
      <PageHeader
        eyebrow={
          <Link href="/settings" className="-ml-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary">
            <ChevronLeft aria-hidden="true" size={18} strokeWidth={1.8} />
            Akun
          </Link>
        }
        title="Notifikasi"
        description="Tiga macam kabar, di jam yang tetap."
      />

      {publicKey ? (
        <NotificationsPanel
          publicKey={publicKey}
          zoneName={indonesianZoneName(timeZone) ?? timeZone}
          deviceCount={devices.count ?? 0}
          settings={{
            plan_morning: (settings.data?.plan_morning as boolean | undefined) ?? true,
            write_evening: (settings.data?.write_evening as boolean | undefined) ?? true,
            results: (settings.data?.results as boolean | undefined) ?? true,
          }}
          // The analysis at 22:00 is only made for people who linked WhatsApp (PRD.md §6).
          nightlyAnalysis={isWhatsAppConfigured() && Boolean(link.data?.verified_at) && Boolean(link.data?.opted_in)}
        />
      ) : (
        <NoticeCard icon={Bell} title="Segera dibuka">
          Notifikasi sedang disiapkan.
        </NoticeCard>
      )}
    </main>
  );
}
