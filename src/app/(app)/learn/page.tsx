import { BookOpen, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHead } from "@/components/notebook";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { isValidTimeZone, todayKey } from "@/lib/dates";
import { nextReviewLine, questionCount, reviewDeck, type DeckQuestion } from "@/lib/study/deck";
import { canAddMaterial } from "@/lib/study/limits";
import { materialState, reviewDayLabel, type MaterialState } from "@/lib/study/schedule";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { BookShelf, BookShelfUnavailable, type ShelfBook } from "./book-shelf";
import { ReviewDeck } from "./review-deck";
import { StepDots } from "./step-dots";

export const metadata: Metadata = {
  title: "Belajar · Satu Persen",
};

type MaterialRow = { id: string; title: string; status: "draft" | "active" };

function statusLine(state: MaterialState, today: string): string {
  switch (state.kind) {
    case "draft":
      return "Belum diperiksa";
    case "due":
      return `${state.dueCount} pertanyaan menunggu hari ini`;
    case "waiting":
      return `Review berikutnya ${reviewDayLabel(state.nextDue, today)}`;
    case "finished":
      return "Selesai, semua pertanyaan sudah nempel";
  }
}

/**
 * Belajar (PRD.md LEARN-1, LEARN-5; DESIGN.md §2, §6, §20). The focus is "Review
 * hari ini", a row of sticky notes, when something is due; otherwise the list of
 * materials. "Tambah materi" is the primary button only while there is no
 * material; after that it is a link, or the free plan's note when the one
 * material is used. From 1024 px the page takes the 1040 px frame: the notes
 * across the top, Materimu and Ruang baca side by side below.
 *
 * Everything is read with the user's session, so row level security keeps other
 * users out; "today" is the profile's local day.
 */
export default async function LearnPage() {
  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;

  if (!userId) {
    throw new Error("Halaman ini butuh sesi yang masih berlaku");
  }

  const [profileResult, materialsResult, questionsResult, booksResult, bookCountResult] = await Promise.all([
    supabase.from("profiles").select("timezone, plan, study_materials_created").eq("id", userId).maybeSingle(),
    supabase
      .from("study_materials")
      .select("id, title, status")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase.from("study_questions").select("material_id, position, prompt, step, due_date").eq("user_id", userId),
    supabase
      .from("books")
      .select("id, title, format, size_bytes, progress, status, opened_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    // Read on its own, so the materials still load if Ruang baca's column is missing.
    supabase.from("profiles").select("books_created").eq("id", userId).maybeSingle(),
  ]);

  if (profileResult.error || materialsResult.error || questionsResult.error) {
    throw new Error("Materi belajar tidak bisa dibaca, jadi halaman ini belum bisa ditampilkan");
  }

  // Ruang baca failing to load must not take the materials down with it.
  const shelfError = booksResult.error ?? bookCountResult.error;

  if (shelfError) {
    console.error("reading the books for Ruang baca failed", { userId, code: shelfError.code });
  }

  const bookRows = (booksResult.data ?? []) as {
    id: string;
    title: string;
    format: ShelfBook["format"];
    size_bytes: number;
    progress: number | string | null;
    status: "uploading" | "ready";
    opened_at: string | null;
  }[];
  const shelf = shelfError ? (
    <BookShelfUnavailable />
  ) : (
    <BookShelf
      books={bookRows
        .filter((book) => book.status === "ready")
        .map((book) => ({
          id: book.id,
          title: book.title,
          format: book.format,
          sizeBytes: Number(book.size_bytes),
          progress: book.progress === null ? null : Number(book.progress),
          openedAt: book.opened_at,
        }))}
      plan={profileResult.data?.plan === "premium" ? "premium" : "free"}
      booksCreated={Number(bookCountResult.data?.books_created ?? 0)}
      userId={userId}
    />
  );

  const profile = profileResult.data;
  const timeZone = profile?.timezone && isValidTimeZone(profile.timezone) ? profile.timezone : "Asia/Jakarta";
  const plan = profile?.plan === "premium" ? "premium" : "free";
  const today = todayKey(timeZone);
  const canAdd = canAddMaterial(plan, Number(profile?.study_materials_created ?? 0));

  const questions: DeckQuestion[] = (
    (questionsResult.data ?? []) as { material_id: string; position: number; prompt: string; step: number; due_date: string | null }[]
  ).map((question) => ({
    materialId: question.material_id,
    position: question.position,
    prompt: question.prompt,
    step: question.step,
    dueDate: question.due_date,
  }));
  const dueDatesByMaterial = new Map<string, (string | null)[]>();

  for (const question of questions) {
    const list = dueDatesByMaterial.get(question.materialId) ?? [];
    list.push(question.dueDate);
    dueDatesByMaterial.set(question.materialId, list);
  }

  const materialRows = (materialsResult.data ?? []) as MaterialRow[];
  const materials = materialRows.map((material) => ({
    ...material,
    state: materialState(material.status, dueDatesByMaterial.get(material.id) ?? [], today),
  }));
  // Only what the notes show goes to the browser: no answers, no other questions.
  const deck = reviewDeck(materialRows, questions, today);
  const dueTotal = deck.reduce((sum, note) => sum + note.dueCount, 0);

  const addLink = canAdd ? (
    <Link href="/learn/new" className={buttonVariants({ variant: "link", className: "gap-2 text-sm font-semibold text-primary" })}>
      <Plus aria-hidden="true" size={18} strokeWidth={1.8} />
      Tambah materi
    </Link>
  ) : (
    <p className="mt-4 text-sm text-text-muted">
      Paket gratis memuat 1 materi. Materi tanpa batas ada di Premium.{" "}
      <Link href="/settings/plan" className={buttonVariants({ variant: "link", size: "inline", className: "font-semibold text-primary" })}>
        Lihat paket
      </Link>
    </p>
  );

  return (
    <main data-split="" className="py-6 md:py-10">
      <PageHeader title="Belajar" description="Biar materi nempel, bukan cuma lewat." />

      {materials.length === 0 ? (
        <Card as="div" className="mt-6 lg:max-w-[640px]">
          <CardHeader title="Cara kerjanya" icon={BookOpen} />
          <ol className="mt-4 flex flex-col gap-3">
            {[
              "Tempel bahan yang mau kamu pelajari.",
              "Jelaskan dengan kata sendiri tanpa melihat bahan. AI memeriksanya dari bahanmu.",
              "Jawab pertanyaan review dengan jarak yang makin panjang: 1, 3, 7, 14, lalu 30 hari.",
            ].map((step, index) => (
              <li key={step} className="flex gap-3 text-base text-text">
                <span
                  aria-hidden="true"
                  className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary tabular-nums"
                >
                  {index + 1}
                </span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>

          {canAdd ? (
            <Link href="/learn/new" className={buttonVariants({ className: "mt-6 w-full sm:w-auto" })}>
              Tambah materi
            </Link>
          ) : (
            addLink
          )}
        </Card>
      ) : null}

      {materials.length === 0 ? (
        <div className="lg:max-w-[640px]">{shelf}</div>
      ) : (
        <>
          {deck.length > 0 ? (
            <section className="mt-6" aria-labelledby="review-today">
              <SectionHead id="review-today" title="Review hari ini" aside={questionCount(dueTotal)} />
              <ReviewDeck notes={deck} nextLine={nextReviewLine(materialRows, questions, today)} />
            </section>
          ) : null}

          <div className="lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-12">
            <section className="mt-6" aria-labelledby="my-materials">
              <SectionHead id="my-materials" title="Materimu" aside={`${materials.length} materi`} />
              <MaterialLinks materials={materials} today={today} />
              {addLink}
            </section>

            {shelf}
          </div>
        </>
      )}
    </main>
  );
}

/** Rows of 56 px on pale rules (§14.3 "Kepala bagian"), each ending in the material's three steps (§20). */
function MaterialLinks({ materials, today }: { materials: (MaterialRow & { state: MaterialState })[]; today: string }) {
  return (
    <ul className="flex flex-col">
      {materials.map((material) => (
        <li key={material.id} className="border-b border-rule">
          <Link
            href={`/learn/${material.id}`}
            className="flex min-h-14 items-center gap-3 py-2 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold text-text">{material.title}</span>
              <span className="block text-sm text-text-muted">{statusLine(material.state, today)}</span>
            </span>
            <StepDots state={material.state.kind} />
          </Link>
        </li>
      ))}
    </ul>
  );
}
