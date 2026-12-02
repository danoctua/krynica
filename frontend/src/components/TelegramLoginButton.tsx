"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { loginWithTelegram } from "@/lib/api";
import { t } from "@/lib/strings";
import type { TelegramLoginPayload } from "@/lib/types";

declare global {
  interface Window {
    onKrynicaTelegramAuth?: (user: TelegramLoginPayload) => void;
  }
}

export function TelegramLoginButton({
  botUsername,
  onLoggedIn,
}: {
  botUsername: string;
  onLoggedIn?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onLoggedInRef = useRef(onLoggedIn);

  useEffect(() => {
    onLoggedInRef.current = onLoggedIn;
  }, [onLoggedIn]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !botUsername) return;

    window.onKrynicaTelegramAuth = async (user: TelegramLoginPayload) => {
      setBusy(true);
      setError(null);
      try {
        const updated = await loginWithTelegram(user);
        queryClient.setQueryData(["ai-credits"], updated);
        void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
        onLoggedInRef.current?.();
      } catch {
        setError(t.tgLoginFailed);
      } finally {
        setBusy(false);
      }
    };

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "medium");
    script.setAttribute("data-radius", "6");
    script.setAttribute("data-request-access", "write");
    script.setAttribute("data-onauth", "onKrynicaTelegramAuth(user)");
    container.replaceChildren(script);

    return () => {
      delete window.onKrynicaTelegramAuth;
      container.replaceChildren();
    };
  }, [botUsername, queryClient]);

  return (
    <div className="flex flex-col gap-1.5">
      <div
        ref={containerRef}
        className={`min-h-[28px] ${busy ? "pointer-events-none opacity-60" : ""}`}
      />
      {error && <p className="text-xs text-rust">{error}</p>}
    </div>
  );
}
