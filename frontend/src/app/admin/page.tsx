"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import {
  ApiError,
  createReferralCode,
  createTelegramGrant,
  deleteReferralCode,
  deleteTelegramGrant,
  getAdminOverview,
  updateReferralCode,
  updateTelegramGrant,
} from "@/lib/api";
import { useTelegram } from "@/lib/telegram";
import type { ReferralCode, TelegramGrant } from "@/lib/types";

function clampExtra(value: string): number {
  const num = Number.parseInt(value, 10);
  if (Number.isNaN(num)) return 10;
  return Math.min(10000, Math.max(1, num));
}

function StatusPill({ enabled }: { enabled: boolean }) {
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
        enabled ? "bg-yes-bg text-yes-fg" : "border border-no-border bg-no-bg text-no-fg"
      }`}
    >
      {enabled ? "active" : "disabled"}
    </span>
  );
}

function DeleteControl({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  const [confirming, setConfirming] = useState(false);

  if (confirming) {
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setConfirming(false);
            onConfirm();
          }}
          className="rounded-lg border border-no-border bg-no-bg px-3 py-1.5 text-xs font-medium text-no-fg hover:brightness-95 disabled:opacity-50"
        >
          Confirm delete
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirming(false)}
          className="rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-xs font-medium text-ink hover:border-rust disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => setConfirming(true)}
      className="rounded-lg border border-no-border bg-no-bg px-3 py-1.5 text-xs font-medium text-no-fg hover:brightness-95 disabled:opacity-50"
    >
      Delete
    </button>
  );
}

function CodeRow({
  item,
  onToggle,
  onSaveExtra,
  onDelete,
  busy,
}: {
  item: ReferralCode;
  onToggle: (code: string, enabled: boolean) => void;
  onSaveExtra: (code: string, extra: number) => void;
  onDelete: (code: string) => void;
  busy: boolean;
}) {
  const [extra, setExtra] = useState(String(item.extra_credits));
  const [copied, setCopied] = useState(false);

  const shareHref =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/ref/${item.code}`
      : `/api/ref/${item.code}`;

  function copyLink() {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    navigator.clipboard.writeText(shareHref).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    });
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded border border-line bg-paper px-2 py-0.5 text-sm font-semibold text-ink">
            {item.code}
          </code>
          {item.label && <span className="text-sm text-muted">{item.label}</span>}
          <StatusPill enabled={item.enabled} />
        </div>
        <span className="text-sm text-muted">
          This week: <strong className="text-ink">{item.used_this_week}</strong> / {item.limit}
        </span>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-line pt-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={copyLink}
            className="rounded-lg border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-rust"
          >
            {copied ? "Link copied" : `Copy /api/ref/${item.code}`}
          </button>

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-muted">
              Extra:
              <input
                type="number"
                min={1}
                max={10000}
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                className="w-20 rounded-lg border border-line-strong bg-paper px-2 py-1 text-sm text-ink"
              />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSaveExtra(item.code, clampExtra(extra))}
              className="rounded-lg border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-rust disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onToggle(item.code, !item.enabled)}
            className="rounded-lg border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-rust disabled:opacity-50"
          >
            {item.enabled ? "Disable" : "Enable"}
          </button>
          <DeleteControl busy={busy} onConfirm={() => onDelete(item.code)} />
        </div>
      </div>
    </li>
  );
}

function GrantRow({
  item,
  onToggle,
  onSaveExtra,
  onDelete,
  busy,
}: {
  item: TelegramGrant;
  onToggle: (id: number, enabled: boolean) => void;
  onSaveExtra: (id: number, extra: number) => void;
  onDelete: (id: number) => void;
  busy: boolean;
}) {
  const [extra, setExtra] = useState(String(item.extra_credits));

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <code className="rounded border border-line bg-paper px-2 py-0.5 text-sm font-semibold text-ink">
            tg:{item.telegram_user_id}
          </code>
          {item.label && <span className="text-sm text-muted">{item.label}</span>}
          <StatusPill enabled={item.enabled} />
        </div>
        <span className="text-sm text-muted">
          This week: <strong className="text-ink">{item.used_this_week}</strong> / {item.limit}
        </span>
      </div>

      <div className="flex flex-col gap-2.5 border-t border-line pt-3 text-sm">
        <div className="flex items-center justify-end gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted">
            Extra:
            <input
              type="number"
              min={1}
              max={10000}
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              className="w-20 rounded-lg border border-line-strong bg-paper px-2 py-1 text-sm text-ink"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => onSaveExtra(item.telegram_user_id, clampExtra(extra))}
            className="rounded-lg border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-rust disabled:opacity-50"
          >
            Save
          </button>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onToggle(item.telegram_user_id, !item.enabled)}
            className="rounded-lg border border-line-strong bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-rust disabled:opacity-50"
          >
            {item.enabled ? "Disable" : "Enable"}
          </button>
          <DeleteControl busy={busy} onConfirm={() => onDelete(item.telegram_user_id)} />
        </div>
      </div>
    </li>
  );
}

export default function AdminPage() {
  const { inTelegram } = useTelegram();
  const queryClient = useQueryClient();

  const [newCode, setNewCode] = useState("");
  const [newCodeLabel, setNewCodeLabel] = useState("");
  const [newCodeExtra, setNewCodeExtra] = useState("10");

  const [newTgId, setNewTgId] = useState("");
  const [newTgLabel, setNewTgLabel] = useState("");
  const [newTgExtra, setNewTgExtra] = useState("10");
  const [actionError, setActionError] = useState<string | null>(null);

  const overview = useQuery({
    queryKey: ["admin-overview", inTelegram],
    queryFn: ({ signal }) => getAdminOverview(signal),
    retry: false,
  });

  const refresh = () => {
    setActionError(null);
    void queryClient.invalidateQueries({ queryKey: ["admin-overview"] });
    void queryClient.invalidateQueries({ queryKey: ["ai-credits"] });
  };

  const onError = (err: Error) => {
    setActionError(err instanceof ApiError ? err.detail : err.message);
  };

  const createCodeMut = useMutation({
    mutationFn: createReferralCode,
    onSuccess: () => {
      setNewCode("");
      setNewCodeLabel("");
      setNewCodeExtra("10");
      refresh();
    },
    onError,
  });

  const updateCodeMut = useMutation({
    mutationFn: ({
      code,
      body,
    }: {
      code: string;
      body: { label?: string; extra_credits?: number; enabled?: boolean };
    }) => updateReferralCode(code, body),
    onSuccess: refresh,
    onError,
  });

  const deleteCodeMut = useMutation({
    mutationFn: deleteReferralCode,
    onSuccess: refresh,
    onError,
  });

  const createGrantMut = useMutation({
    mutationFn: createTelegramGrant,
    onSuccess: () => {
      setNewTgId("");
      setNewTgLabel("");
      setNewTgExtra("10");
      refresh();
    },
    onError,
  });

  const updateGrantMut = useMutation({
    mutationFn: ({
      id,
      body,
    }: {
      id: number;
      body: { label?: string; extra_credits?: number; enabled?: boolean };
    }) => updateTelegramGrant(id, body),
    onSuccess: refresh,
    onError,
  });

  const deleteGrantMut = useMutation({
    mutationFn: deleteTelegramGrant,
    onSuccess: refresh,
    onError,
  });

  const busy =
    createCodeMut.isPending ||
    updateCodeMut.isPending ||
    deleteCodeMut.isPending ||
    createGrantMut.isPending ||
    updateGrantMut.isPending ||
    deleteGrantMut.isPending;

  function submitCode(e: FormEvent) {
    e.preventDefault();
    createCodeMut.mutate({
      ...(newCode.trim() ? { code: newCode.trim() } : {}),
      label: newCodeLabel.trim(),
      extra_credits: clampExtra(newCodeExtra),
    });
  }

  function submitGrant(e: FormEvent) {
    e.preventDefault();
    const id = Number.parseInt(newTgId.trim(), 10);
    if (!Number.isFinite(id) || id <= 0) {
      setActionError("Enter a valid positive Telegram user ID.");
      return;
    }
    createGrantMut.mutate({
      telegram_user_id: id,
      label: newTgLabel.trim(),
      extra_credits: clampExtra(newTgExtra),
    });
  }

  return (
    <div className="flex max-w-2xl flex-col gap-6 pt-4 md:gap-8 md:pt-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-sans text-2xl font-semibold tracking-[-0.02em] text-ink">
          AI Quotas Admin
        </h1>
        {!inTelegram && (
          <Link href="/" className="text-sm text-muted hover:text-ink">
            ← Back to search
          </Link>
        )}
      </div>

      {overview.isLoading && <p className="text-sm text-muted">Loading…</p>}

      {overview.error && (
        <div className="rounded-xl border border-no-border bg-no-bg p-4 text-sm text-no-fg">
          {overview.error instanceof ApiError && overview.error.status === 403
            ? "Access denied. Open this Mini App in Telegram from an allowlisted admin account (ADMIN_TELEGRAM_IDS)."
            : "Failed to load admin overview."}
        </div>
      )}

      {overview.data && (
        <>
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-line bg-raised p-4">
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted">Week (UTC)</span>
              <span className="text-sm font-semibold text-ink">{overview.data.week}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted">Base limit</span>
              <span className="text-sm font-semibold text-ink">{overview.data.base_limit}</span>
            </div>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted">Today</span>
              <span className="text-sm font-semibold text-ink">
                {overview.data.global_used_today} / {overview.data.global_daily_limit}
              </span>
            </div>
          </div>

          {actionError && (
            <div className="rounded-xl border border-no-border bg-no-bg p-3 text-sm text-no-fg">
              {actionError}
            </div>
          )}

          <section className="flex flex-col gap-4">
            <h2 className="text-lg font-medium text-ink">Referral codes (shared weekly pool)</h2>
            <form
              onSubmit={submitCode}
              className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-raised p-4"
            >
              <label className="flex flex-col gap-1 text-xs text-muted">
                Code (optional)
                <input
                  type="text"
                  placeholder="auto-generate"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="w-36 rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
                Label
                <input
                  type="text"
                  placeholder="e.g. Friends group"
                  value={newCodeLabel}
                  onChange={(e) => setNewCodeLabel(e.target.value)}
                  className="min-w-36 rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">
                Extra (1–10000)
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={newCodeExtra}
                  onChange={(e) => setNewCodeExtra(e.target.value)}
                  className="w-24 rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-rust px-4 py-1.5 text-sm font-medium text-on-rust hover:bg-rust-hover disabled:opacity-50"
              >
                Create
              </button>
            </form>

            {overview.data.codes.length === 0 ? (
              <p className="text-sm text-muted">No referral codes yet.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {overview.data.codes.map((item) => (
                  <CodeRow
                    key={`${item.code}-${item.extra_credits}`}
                    item={item}
                    busy={busy}
                    onToggle={(code, enabled) => updateCodeMut.mutate({ code, body: { enabled } })}
                    onSaveExtra={(code, extra_credits) =>
                      updateCodeMut.mutate({ code, body: { extra_credits } })
                    }
                    onDelete={(code) => deleteCodeMut.mutate(code)}
                  />
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-4">
            <h2 className="text-lg font-medium text-ink">Telegram users</h2>
            <form
              onSubmit={submitGrant}
              className="flex flex-wrap items-end gap-3 rounded-xl border border-line bg-raised p-4"
            >
              <label className="flex flex-col gap-1 text-xs text-muted">
                Telegram User ID
                <input
                  type="number"
                  required
                  placeholder="123456789"
                  value={newTgId}
                  onChange={(e) => setNewTgId(e.target.value)}
                  className="w-36 rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-xs text-muted">
                Label
                <input
                  type="text"
                  placeholder="e.g. Me"
                  value={newTgLabel}
                  onChange={(e) => setNewTgLabel(e.target.value)}
                  className="min-w-36 rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">
                Extra (1–10000)
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={newTgExtra}
                  onChange={(e) => setNewTgExtra(e.target.value)}
                  className="w-24 rounded-lg border border-line-strong bg-paper px-2.5 py-1.5 text-sm text-ink"
                />
              </label>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-rust px-4 py-1.5 text-sm font-medium text-on-rust hover:bg-rust-hover disabled:opacity-50"
              >
                Add user
              </button>
            </form>

            {overview.data.telegram_grants.length === 0 ? (
              <p className="text-sm text-muted">No Telegram user grants yet.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {overview.data.telegram_grants.map((item) => (
                  <GrantRow
                    key={`${item.telegram_user_id}-${item.extra_credits}`}
                    item={item}
                    busy={busy}
                    onToggle={(id, enabled) => updateGrantMut.mutate({ id, body: { enabled } })}
                    onSaveExtra={(id, extra_credits) =>
                      updateGrantMut.mutate({ id, body: { extra_credits } })
                    }
                    onDelete={(id) => deleteGrantMut.mutate(id)}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
