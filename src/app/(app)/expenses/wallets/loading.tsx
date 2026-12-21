import { Bar, ButtonShape, HeaderShape, HeadShape, LoadingPage, RowShape, SheetShape } from "@/components/loading-shapes";

/** Dompet while it loads (DESIGN.md §15.5, §24.2): the sum, the wallets, the button. */
export default function WalletsLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <SheetShape className="mt-6">
        <Bar className="h-3.5 w-32" />
        <Bar className="mt-2 mb-4 h-9 w-44" />
        <HeadShape />
        <RowShape width="w-full" />
        <RowShape width="w-48" />
      </SheetShape>
      <ButtonShape className="mt-2" />
    </LoadingPage>
  );
}
