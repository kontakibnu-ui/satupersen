import { Bar, ButtonShape, HeaderShape, HeadShape, LoadingPage, RowShape } from "@/components/loading-shapes";

/** One savings goal while it loads (DESIGN.md §15.5, §24.3): its name, what is set aside, the buttons, the history. */
export default function SavingsGoalLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <Bar className="mt-6 h-11 w-44" />
      <Bar className="mt-3 h-4 w-52" />
      <Bar className="mt-3 h-1.5 w-full" />
      <ButtonShape className="mt-6" />
      <div className="mt-8">
        <HeadShape />
        <RowShape width="w-full" />
        <RowShape width="w-48" />
      </div>
    </LoadingPage>
  );
}
