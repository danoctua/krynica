import { t } from "@/lib/strings";

export function Skeleton() {
  return (
    <div
      aria-busy="true"
      aria-label={t.loading}
      role="status"
      data-testid="skeleton"
      className="flex flex-col gap-5 rounded-card bg-raised px-[18px] py-5 md:p-10"
    >
      <div className="flex flex-col gap-2.5">
        <span className="skeleton h-11 w-[150px]" />
        <span className="skeleton h-3.5 w-[230px]" />
      </div>
      <div className="flex flex-col gap-1.5 md:max-w-[420px]">
        <span className="skeleton h-12 rounded-control" />
        <span className="skeleton h-12 rounded-control" />
      </div>
      <div className="flex flex-col gap-3">
        <span className="skeleton h-3.5 w-[90px]" />
        <span className="skeleton h-9" />
        <span className="skeleton h-9" />
      </div>
    </div>
  );
}
