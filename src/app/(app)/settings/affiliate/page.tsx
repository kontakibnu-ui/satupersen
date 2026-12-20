import { ChevronLeft, PauseCircle, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHead, StickyNote } from "@/components/notebook";
import { PageHeader } from "@/components/page-header";
import { Card, IconBadge } from "@/components/ui/card";
import { AFFILIATE } from "@/config/affiliate";
import { balanceOf, canRequestPayout } from "@/lib/affiliate/commission";
import { loadAffiliateScreen } from "@/lib/affiliate/data";
import { commissionDetail, packageLabel, paymentCount, referralCounts } from "@/lib/affiliate/words";
import { isValidTimeZone } from "@/lib/dates";
import { formatRupiah } from "@/lib/format";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { CopyLinkButton, JoinButton, PayoutButton } from "./affiliate-actions";

export const metadata: Metadata = {
  title: "Afiliasi · Satu Persen",
};

/** At most this many commissions are listed; the balance counts them all. */
const RECENT_LIMIT = 20;

/**
 * Afiliasi (PRD.md AFF-4, DESIGN.md §23, direction B "tautan dulu"): the link on
 * a sticky note with one button to copy it, then the commission in its states,
 * then the latest commissions. Nothing about the invited people is shown,
 * because nothing about them reaches this page: only counts (AFF-6).
 */
export default async function AffiliatePage() {
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;

  if (!userId) {
    throw new Error("Halaman ini butuh sesi yang masih berlaku");
  }

  const [screen, { data: profile, error: profileError }] = await Promise.all([
    loadAffiliateScreen(supabase, userId),
    supabase.from("profiles").select("timezone").eq("id", userId).maybeSingle(),
  ]);

  if (profileError) {
    throw new Error("Profil tidak bisa dibaca, jadi halaman ini belum bisa ditampilkan");
  }

  const savedZone = (profile?.timezone as string | undefined) ?? "Asia/Jakarta";
  const timeZone = isValidTimeZone(savedZone) ? savedZone : "Asia/Jakarta";
  const back = (
    <Link href="/settings" className="-ml-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary">
      <ChevronLeft aria-hidden="true" size={18} strokeWidth={1.8} />
      Akun
    </Link>
  );

  if (!screen.joined) {
    return (
      <main className="py-6 md:py-10">
        <PageHeader eyebrow={back} title="Afiliasi" />
        <Card className="mt-6 flex flex-col items-center py-10 text-center">
          <IconBadge icon={Users} size="lg" />
          <h2 className="mt-4 font-heading text-base font-bold text-text">
            Ajak teman, dapat {AFFILIATE.commissionPercent}%
          </h2>
          <p className="mt-1 max-w-sm text-base text-text-muted">
            Kamu dapat tautan sendiri. Kalau temanmu mendaftar lewat situ lalu bayar Premium,{" "}
            {AFFILIATE.commissionPercent}% dari tiap pembayarannya jadi komisimu.
          </p>
          <JoinButton />
        </Card>
      </main>
    );
  }

  const now = new Date();
  const balance = balanceOf(screen.commissions, now);
  const recent = screen.commissions.slice(0, RECENT_LIMIT);

  return (
    <main className="py-6 md:py-10">
      <PageHeader
        eyebrow={back}
        title="Afiliasi"
        description={`Ajak temanmu. Tiap kali mereka bayar Premium, ${AFFILIATE.commissionPercent}% untukmu.`}
      />

      {screen.status === "paused" ? (
        <Card className="mt-6 flex flex-col items-center py-8 text-center">
          <IconBadge icon={PauseCircle} size="lg" />
          <h2 className="mt-4 font-heading text-base font-bold text-text">Tautanmu sedang dijeda</h2>
          <p className="mt-1 max-w-sm text-base text-text-muted">
            Akun baru dari tautan ini tidak dihitung untuk sementara. Komisi yang sudah ada tetap milikmu.
          </p>
        </Card>
      ) : (
        <>
          <StickyNote className="mt-8">
            <h2 className="text-sm font-bold text-primary">Tautanmu</h2>
            <p className="mt-1 font-serif text-lg leading-relaxed text-text italic [overflow-wrap:anywhere]">
              {screen.link}
            </p>
          </StickyNote>
          <CopyLinkButton link={screen.link} />
        </>
      )}

      <section aria-labelledby="commission-title" className="mt-9">
        <SectionHead id="commission-title" title="Komisimu" aside={referralCounts(screen.signedUp, screen.premium)} />
        <ul>
          <MoneyRow label="Bisa dicairkan" amount={balance.available} />
          <MoneyRow
            label="Masih menunggu"
            detail={`Cair ${AFFILIATE.holdDays} hari setelah pembayaran`}
            amount={balance.waiting}
          />
          {balance.requested > 0 ? (
            <MoneyRow label="Sedang diproses" detail="Kami hubungi lewat emailmu" amount={balance.requested} />
          ) : null}
          <MoneyRow label="Sudah dibayar" amount={balance.paid} />
        </ul>

        {canRequestPayout(balance) ? (
          <PayoutButton amount={balance.available} />
        ) : (
          <p className="mt-3 text-sm text-text-muted">
            Bisa dicairkan mulai {formatRupiah(AFFILIATE.minimumPayout)}.
          </p>
        )}
      </section>

      <section aria-labelledby="recent-title" className="mt-9">
        <SectionHead
          id="recent-title"
          title="Komisi terbaru"
          aside={screen.commissions.length > 0 ? paymentCount(screen.commissions.length) : undefined}
        />
        {recent.length === 0 ? (
          <p className="py-4 text-base text-text-muted">
            Belum ada komisi. Yang pertama muncul di sini begitu temanmu bayar Premium.
          </p>
        ) : (
          <ul>
            {recent.map((row) => (
              <li key={row.id} className="flex min-h-14 items-center gap-3 border-b border-rule py-2">
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-base font-semibold", row.status === "void" ? "text-text-muted" : "text-text")}>
                    {packageLabel(row.planMonths)}
                  </span>
                  <span className="block text-sm text-text-muted">{commissionDetail(row, now, timeZone)}</span>
                </span>
                <span
                  className={cn(
                    "shrink-0 text-base tabular-nums",
                    row.status === "void" ? "text-text-muted line-through" : "font-bold text-text",
                  )}
                >
                  {formatRupiah(row.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function MoneyRow({ label, detail, amount }: { label: string; detail?: string; amount: number }) {
  return (
    <li className="flex min-h-14 items-center gap-3 border-b border-rule py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-base text-text">{label}</span>
        {detail ? <span className="block text-sm text-text-muted">{detail}</span> : null}
      </span>
      <span className="shrink-0 text-base font-bold text-text tabular-nums">{formatRupiah(amount)}</span>
    </li>
  );
}
