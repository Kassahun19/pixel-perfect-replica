import { useState } from "react";
import { Check, Copy, ExternalLink, Globe } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ACCOUNT_HOLDER, PAYMENT_ACCOUNTS, YEBUNA_PAY_URL } from "@/lib/payment-info";
import { PRO_PRICE_ETB, formatETB } from "@/lib/access";

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          toast.success(`${label} copied`);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Couldn't copy. Please select the number and copy it.");
        }
      }}
      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[#aab2d8] transition-colors hover:border-[#3b9dff] hover:text-white"
    >
      {copied ? <Check className="h-4 w-4 text-[#2ee59d]" /> : <Copy className="h-4 w-4" />}
    </button>
  );
}

export function PayOnlineButton({ className }: { className?: string }) {
  return (
    <Button asChild variant="hero" size="lg" className={className}>
      <a href={YEBUNA_PAY_URL} target="_blank" rel="noopener noreferrer">
        <Globe /> Pay online with Ye-Buna <ExternalLink className="h-4 w-4" />
      </a>
    </Button>
  );
}

export function PaymentAccounts({ priceEtb = PRO_PRICE_ETB }: { priceEtb?: number }) {
  return (
    <div className="space-y-4">
      <div className="cosmic-honest rounded-2xl p-5">
        <p className="text-sm font-extrabold uppercase tracking-[0.18em] text-gold">
          Option 1 · Pay online
        </p>
        <p className="mt-1.5 text-base text-[#e4e8ff]">
          Pay {formatETB(priceEtb)} securely on Ye-Buna, then come back and submit your reference and receipt below.
        </p>
        <PayOnlineButton className="mt-4 w-full" />
      </div>

      <div className="rounded-2xl border border-white/12 bg-white/[0.04] p-5">
        <p className="text-sm font-extrabold uppercase tracking-[0.18em] text-[#27d7f0]">
          Option 2 · Bank, Telebirr or Bybit
        </p>
        <p className="mt-1.5 text-base text-[#aab2d8]">
          Send {formatETB(priceEtb)} to any account below. Account holder:{" "}
          <span className="font-bold text-white">{ACCOUNT_HOLDER}</span>
        </p>
        <ul className="mt-4 divide-y divide-white/10 overflow-hidden rounded-xl border border-white/12 bg-[#070b22]/80">
          {PAYMENT_ACCOUNTS.map((a) => (
            <li key={a.method} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[#aab2d8]">{a.label}</p>
                <p className="break-all font-mono text-base font-bold text-white">{a.number}</p>
              </div>
              <CopyButton value={a.number} label={a.label} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
