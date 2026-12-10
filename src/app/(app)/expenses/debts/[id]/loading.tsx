import { Bar, ButtonShape, HeaderShape, HeadShape, LoadingPage, RowShape } from "@/components/loading-shapes";

/** One debt while it loads (DESIGN.md §15.5, §18.5): the name, what is left, the history, the buttons. */
export default function DebtLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <Bar className="mt-6 h-11 w-40" />
      <Bar className="mt-3 h-4 w-56" />
      <Bar className="mt-3 h-1.5 w-full" />
      <div className="mt-8">
        <HeadShape />
        <RowShape width="w-full" />
        <RowShape width="w-48" />
      </div>
      <ButtonShape className="mt-8" />
    </LoadingPage>
  );
}
