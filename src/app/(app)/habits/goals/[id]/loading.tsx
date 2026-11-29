import { Bar, HeaderShape, HeadShape, LoadingPage, RowShape } from "@/components/loading-shapes";

/** A goal's page while it loads (DESIGN.md §15.5, §17.5): header, the figure, then the steps. */
export default function GoalLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <Bar className="mt-6 h-11 w-24" />
      <Bar className="mt-3 h-4 w-56" />
      <div className="mt-8">
        <HeadShape />
        <RowShape lead="box" />
        <RowShape lead="box" width="w-32" />
        <RowShape lead="box" width="w-48" />
      </div>
    </LoadingPage>
  );
}
