import type { Metadata } from "next";

import { SkazyChecker } from "@/components/SkazyChecker";
import { t } from "@/lib/strings";

export const metadata: Metadata = { title: t.sentences };

export default function SkazyPage() {
  return <SkazyChecker />;
}
