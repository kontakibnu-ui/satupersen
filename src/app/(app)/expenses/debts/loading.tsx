import { Bar, ButtonShape, HeaderShape, HeadShape, LoadingPage, RowShape, SheetShape } from "@/components/loading-shapes";

/** Hutang & piutang while it loads (DESIGN.md §15.5, §18.5): the summary, the button, the list. */
export default function DebtsLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <SheetShape className="mt-6">
        <Bar className="h-3.5 w-52" />
        <Bar className="mt-2 h-9 w-44" />
        <Bar className="mt-3 h-3.5 w-24" />
        <div className="mt-4 border-t-[3px] border-double border-rule-strong pt-3">
          <Bar className="h-3.5 w-52" />
          <Bar className="mt-2 h-6 w-32" />
        </div>
      </SheetShape>
      <ButtonShape className="mt-2" />
      <SheetShape className="mt-6">
        <HeadShape />
        <RowShape width="w-full" />
        <RowShape width="w-48" />
      </SheetShape>
    </LoadingPage>
  );
}
