import { ButtonShape, HeaderShape, HeadShape, LoadingPage, RowShape, SheetShape } from "@/components/loading-shapes";

/** Transaksi rutin while it loads (DESIGN.md §15.5, §24.4): the rules, the button. */
export default function RecurringLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <SheetShape className="mt-6">
        <HeadShape />
        <RowShape width="w-full" />
        <RowShape width="w-48" />
      </SheetShape>
      <ButtonShape className="mt-2" />
    </LoadingPage>
  );
}
