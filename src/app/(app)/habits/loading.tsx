import { HeaderShape, HeadShape, LoadingPage, RowShape, SheetShape } from "@/components/loading-shapes";

/**
 * Tujuan & Kebiasaan while it loads (DESIGN.md §15.5, §17.5): the goal rows,
 * then today's checklist on its sheet.
 */
export default function HabitsLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <div className="mt-6">
        <HeadShape />
        <RowShape width="w-52" />
        <RowShape width="w-40" />
      </div>
      <SheetShape className="mt-6">
        <HeadShape />
        <RowShape lead="box" />
        <RowShape lead="box" width="w-32" />
        <RowShape lead="box" width="w-48" />
      </SheetShape>
    </LoadingPage>
  );
}
