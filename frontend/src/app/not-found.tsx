import Link from "next/link";

import { t } from "@/lib/strings";

export default function NotFound() {
  return (
    <div className="flex flex-col items-start gap-4 pt-[72px]">
      <h1 className="text-[40px] leading-[1.05] font-medium tracking-[-0.03em]">{t.notAWord}</h1>
      <p className="text-base text-muted">{t.invalidInput}</p>
      <Link href="/" className="flex min-h-11 items-center text-base font-medium text-rust">
        {t.toSearch}
      </Link>
    </div>
  );
}
