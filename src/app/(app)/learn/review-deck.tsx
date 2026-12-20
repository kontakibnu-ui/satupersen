"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { StickyNote } from "@/components/notebook";
import { buttonVariants } from "@/components/ui/button";
import { gapLine, questionCount, type DeckNote } from "@/lib/study/deck";
import { cn } from "@/lib/utils";

/** A note is 262 px wide with a 14 px gap, as on Paket (DESIGN.md §14.3). */
const NOTE_STEP = 276;
const SPACER = "w-[max(0px,calc(50%-145px))] shrink-0";

/**
 * "Review hari ini" as a row of sticky notes (DESIGN.md §20, direction C chosen
 * by the user 2026-12-16), built like the package notes on Paket: on a phone the
 * row scrolls sideways and snaps to the middle, and the note in the middle is
 * the chosen one; from 768 px the notes sit in a grid and a tap chooses. Each
 * note holds a real radio, so keys and screen readers choose too. One primary
 * button below follows the choice and opens that material's review.
 */
export function ReviewDeck({ notes, nextLine }: { notes: DeckNote[]; nextLine: string | null }) {
  const [index, setIndex] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const selected = notes[Math.min(index, notes.length - 1)];
  const several = notes.length > 1;

  function choose(position: number) {
    setIndex(position);
    row.current?.scrollTo({ left: position * NOTE_STEP, behavior: "smooth" });
  }

  return (
    <div className="lg:grid lg:grid-cols-3 lg:gap-x-6">
      <div
        ref={row}
        role="radiogroup"
        aria-labelledby="review-today"
        onScroll={(event) => {
          const next = Math.round(event.currentTarget.scrollLeft / NOTE_STEP);

          if (next !== index) {
            setIndex(Math.max(0, Math.min(notes.length - 1, next)));
          }
        }}
        className={cn(
          "-mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto pt-[26px] pb-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          "md:mx-0 md:grid md:grid-cols-2 md:gap-x-6 md:gap-y-8 md:overflow-visible md:snap-none",
          several ? "lg:col-span-2" : "lg:col-span-1 lg:grid-cols-1",
        )}
      >
        {/* Half the row minus half a note at each end, so the first and last note can snap to the middle. */}
        <span aria-hidden="true" className={cn(SPACER, "md:hidden")} />
        {notes.map((note, position) => (
          <StickyNote
            key={note.id}
            as="label"
            tilt={position % 2 === 0 ? "left" : "right"}
            className={cn(
              "flex w-[262px] shrink-0 cursor-pointer snap-center flex-col px-[18px] pt-5 pb-4 md:w-auto",
              "has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-primary",
              // On the grid the chosen note is marked, since it is not the one in the middle.
              several &&
                "md:has-checked:ring-2 md:has-checked:ring-primary md:has-checked:ring-offset-4 md:has-checked:ring-offset-background",
            )}
          >
            <input
              type="radio"
              name="review-material"
              value={note.id}
              checked={position === index}
              onChange={() => choose(position)}
              aria-label={note.title}
              aria-describedby={`review-note-${note.id}`}
              className="sr-only"
            />
            <span aria-hidden="true" className="line-clamp-2 font-serif text-xl leading-snug text-primary italic">
              {note.title}
            </span>
            <span id={`review-note-${note.id}`} className="block">
              <span className="mt-2.5 block font-heading text-[34px] leading-[1.1] font-bold tracking-[-0.02em] text-primary tabular-nums">
                {questionCount(note.dueCount)}
              </span>
              <span className="mt-1 block text-sm text-text-muted">{gapLine(note.gapDays)}</span>
              <span className="mt-3 line-clamp-3 border-t border-rule-strong pt-2.5 font-serif text-base leading-normal text-text">
                {note.firstPrompt}
              </span>
            </span>
          </StickyNote>
        ))}
        <span aria-hidden="true" className={cn(SPACER, "md:hidden")} />
      </div>

      {several ? (
        <div aria-hidden="true" className="flex justify-center gap-2 md:hidden">
          {notes.map((note, position) => (
            <span key={note.id} className={cn("size-2 rounded-full", position === index ? "bg-primary" : "bg-rule-strong")} />
          ))}
        </div>
      ) : null}

      <div className={cn("lg:flex lg:flex-col lg:justify-end lg:pb-4", !several && "lg:col-span-2 lg:max-w-[340px]")}>
        <Link
          href={`/learn/${selected.id}#review`}
          className={buttonVariants({ className: "mt-4 w-full min-w-0 md:mt-2 lg:mt-0" })}
        >
          <span className="truncate">Review {selected.title}</span>
        </Link>
        {nextLine ? <p className="mt-2.5 hidden text-center text-sm text-text-muted lg:block">{nextLine}</p> : null}
      </div>
    </div>
  );
}
