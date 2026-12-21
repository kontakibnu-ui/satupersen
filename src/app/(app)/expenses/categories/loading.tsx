import { HeaderShape, HeadShape, LoadingPage, RowShape, SheetShape } from "@/components/loading-shapes";

/** Kategori & budget while it loads (DESIGN.md §15.5, §24.5): the categories of money out. */
export default function CategoriesLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <SheetShape className="mt-6">
        <HeadShape />
        <RowShape width="w-full" />
        <RowShape width="w-48" />
        <RowShape width="w-full" />
        <RowShape width="w-40" />
      </SheetShape>
    </LoadingPage>
  );
}
