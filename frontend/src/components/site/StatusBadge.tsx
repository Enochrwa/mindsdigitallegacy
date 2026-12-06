import { OFFER_STATUS_LABEL } from "@/lib/content";
import type { OfferStatus } from "@/lib/content";

const TONE: Record<OfferStatus, string> = {
  open: "border-accent/50 bg-accent/15 text-foreground",
  pilot: "border-primary/40 bg-primary/10 text-primary",
  soon: "border-border bg-muted text-muted-foreground",
};

/** The one place an offer's status is drawn (Sprint 7, G3). The words come from OFFER_STATUS_LABEL. */
export function StatusBadge({
  status,
  className = "",
}: {
  status: OfferStatus;
  className?: string;
}) {
  return (
    <span
      data-status={status}
      className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold ${TONE[status]} ${className}`}
    >
      {OFFER_STATUS_LABEL[status]}
    </span>
  );
}
