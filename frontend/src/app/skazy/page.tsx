import type { Metadata } from "next";
import { cookies } from "next/headers";

import { SkazyChecker } from "@/components/SkazyChecker";
import { MODE_COOKIE, modeToStandard, parseMode } from "@/lib/mode";
import { t } from "@/lib/strings";

export const metadata: Metadata = { title: t.sentences };

export default async function SkazyPage() {
  const cookieMode = parseMode((await cookies()).get(MODE_COOKIE)?.value);
  const initialStandard = modeToStandard(cookieMode ?? "all");
  return <SkazyChecker initialStandard={initialStandard} />;
}
