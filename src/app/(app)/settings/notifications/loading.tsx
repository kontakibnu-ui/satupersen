import { Bar, HeaderShape, LoadingPage } from "@/components/loading-shapes";

/** The outline of Notifikasi while the server reads the settings (DESIGN.md §15.5, §22). */
export default function NotificationsLoading() {
  return (
    <LoadingPage>
      <HeaderShape eyebrow />
      <div className="mt-6 flex flex-col items-center rounded-[14px] border border-border bg-surface px-[18px] py-10 md:px-6">
        <span className="size-14 rounded-full bg-surface-muted" />
        <Bar className="mt-4 w-40" />
        <Bar className="mt-3 w-64 max-w-full" />
      </div>
    </LoadingPage>
  );
}
