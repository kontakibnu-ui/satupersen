import { Bar, ButtonShape, HeaderShape, HeadShape, LoadingPage, RowShape } from "@/components/loading-shapes";

/**
 * Belajar while it loads (DESIGN.md §15.5, §20): the row of review notes with
 * its button, then the materials and the reading room, side by side from 1024 px.
 */
export default function LearnLoading() {
  return (
    <LoadingPage split>
      <HeaderShape />
      <div className="mt-6">
        <HeadShape />
        <div className="flex gap-3.5 overflow-hidden pt-[26px] pb-4 md:grid md:grid-cols-2 md:gap-6 lg:grid-cols-3">
          <NoteShape />
          <NoteShape className="hidden md:flex" />
        </div>
        <ButtonShape className="mt-4 md:mt-2 lg:hidden" />
      </div>
      <div className="lg:mt-4 lg:grid lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
        <div className="mt-6">
          <HeadShape />
          <RowShape width="w-44" />
          <RowShape width="w-36" />
        </div>
        <div className="mt-6">
          <HeadShape />
          <RowShape width="w-52" />
        </div>
      </div>
    </LoadingPage>
  );
}

/** A sticky note's outline: the soft ink field without its tilt or tape. */
function NoteShape({ className = "flex" }: { className?: string }) {
  return (
    <span className={`${className} h-[214px] w-[262px] shrink-0 flex-col gap-3 rounded-[3px] bg-surface-muted p-5 md:w-auto`}>
      <Bar className="w-36 bg-background/70" />
      <Bar className="h-8 w-44 bg-background/70" />
      <Bar className="w-40 bg-background/70" />
    </span>
  );
}
