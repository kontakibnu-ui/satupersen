import { ButtonShape, HeadShape, HeaderShape, LoadingPage, RowShape } from "@/components/loading-shapes";

/** The outline of Afiliasi while the server reads it (DESIGN.md §15.5, §23): note, button, commission rows. */
export default function AffiliateLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <div className="mt-8 h-24 rounded-[3px] bg-surface-muted" />
      <ButtonShape className="mt-6" />
      <div className="mt-9">
        <HeadShape />
        <RowShape width="w-32" />
        <RowShape width="w-36" />
        <RowShape width="w-28" />
      </div>
    </LoadingPage>
  );
}
