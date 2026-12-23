import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import clsx from "clsx";
import { ArrowLeft, BadgeCheck, Bot, Check, Copy, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { orderActions, stayActions, tonesFor, waitingLine } from "../lib/actions";
import { problemOf } from "../lib/api";
import { orderExtras } from "../lib/drafts";
import {
  channelWord,
  currencyOf,
  formatDateTime,
  formatMoney,
  partyName,
  stateWord,
  TYPE_CLASS,
  TYPE_WORD,
  titleFor,
} from "../lib/format";
import { ownerLocale } from "../lib/geo";
import { usePhone } from "../lib/media";
import { isNotice, MOVED_LINE, NOTICE_LINE, wasNotice } from "../lib/notices";
import { useItem, useItemPayments, useReply, useSettings, useTransition } from "../lib/queries";
import { actsFor } from "../lib/spam";
import type { Party, Transition } from "../lib/types";
import { ActionBar } from "./ActionBar";
import { ActionConfirm } from "./ActionConfirm";
import { Conversation } from "./Conversation";
import { CustomerBlock } from "./Customer";
import { CustomerData } from "./CustomerData";
import { DraftCard } from "./Draft";
import { Emails } from "./Emails";
import { EventIcon } from "./EventIcon";
import { DetailSkeleton, ErrorState, Toast } from "./Feedback";
import { Details, Fields } from "./Fields";
import { JobBlock } from "./Job";
import { NoticeActs } from "./Notices";
import { OrderBlock } from "./OrderBlock";
import { AgentPayments, Payments, RefundAt } from "./Payments";
import { StatePill, TypePill } from "./Pills";
import { Receipts } from "./Receipts";
import { Sheet } from "./Sheet";
import { useSpamActions } from "./SpamActions";
import { WhyHere } from "./SpamWhy";
import { Timeline } from "./Timeline";

/** The order states in which a link may be on its way, so its payment is looked for now and then. */
const WAITING: ReadonlySet<string> = new Set(["accepted", "awaiting_payment", "payment_failed"]);

/**
 * One item: the typed card with who is asking, the facts and the valid next actions (happy path
 * first, destructive last), then the conversation and the timeline. A button opens an inline
 * confirmation (a sheet on phones).
 */
export function ItemDetailView({
  id,
  tz,
  business,
  currency,
}: {
  id: string;
  tz: string | undefined;
  business: string | undefined;
  currency: string | undefined;
}) {
  const query = useItem(id);
  // Pay links (ADR-023): an order's own, or, on a refund, the order's it pays back.
  const loaded = query.data?.item;
  const pays = useItemPayments(
    loaded?.type === "order" ? loaded.id : loaded?.type === "refund" ? loaded.linkedItemId : null,
    loaded?.type === "order" && WAITING.has(loaded.state),
  );
  const settings = useSettings();
  const minNoticeMin = settings.data?.doc.booking.minNoticeMin ?? 0;
  const transition = useTransition(id);
  const reply = useReply(id);
  const phone = usePhone();
  const [pending, setPending] = useState<Transition | null>(null);
  const spam = useSpamActions();
  const search = useSearch({ strict: false }) as { do?: string };
  const navigate = useNavigate();
  // Let in after its time passed: "Suggest another time" opens Propose here, once.
  const proposeAsked = search.do === "propose";
  const canPropose = query.data?.transitions.find((t) => t.event === "propose");
  useEffect(() => {
    if (!proposeAsked || !canPropose) return;
    setPending(canPropose);
    void navigate({
      to: ".",
      search: (prev) => {
        const { do: _done, ...rest } = prev as { do?: string } & Record<string, unknown>;
        return rest;
      },
      replace: true,
    });
  }, [proposeAsked, canPropose, navigate]);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const replyRef = useRef<HTMLTextAreaElement | null>(null);

  if (query.isPending) return <DetailSkeleton />;
  if (query.isError) {
    const p = problemOf(query.error);
    const gone = p.status === 404;
    return (
      <ErrorState
        title={gone ? "That item is not here" : "Could not load this item"}
        text={gone ? "It may have been removed, or the link is wrong." : p.detail}
        onRetry={gone ? undefined : () => void query.refetch()}
      >
        <Link to="/" search={(prev) => prev} className="btn btn-primary btn-sm">
          Back to the inbox
        </Link>
      </ErrorState>
    );
  }

  const { item, thread, events, party } = query.data;
  const payments = pays.data?.payments ?? [];
  // The order waits at a link the platform will mark paid on its own: nothing invites recording it
  // twice, and asking again sends that link.
  const openLink = item.type === "order" ? (payments.find((p) => p.state === "open") ?? null) : null;
  const paidBy = payments.find((p) => p.state === "paid" && p.payment_id) ?? null;
  const refundBy =
    item.type === "refund" && paidBy?.payment_id
      ? { provider: paidBy.provider, paymentRef: paidBy.payment_id, amount: item.payload.amount }
      : undefined;
  // What the spam filter decided (ADR-041 §11.2): its acts replace the item's own Mark as spam and Not spam.
  const spamActs = actsFor(query.data);
  const offered = item.type === "stay" ? stayActions(item.state, query.data.transitions) : query.data.transitions;
  const transitions = orderActions(
    offered.filter(
      (t) =>
        !(t.event === "mark_spam" && spamActs.includes("spam")) &&
        !(t.event === "unspam" && spamActs.includes("not_spam")) &&
        // A notice is answered by nobody: moved to the inbox, it is a conversation you may answer.
        !(t.event === "answer" && isNotice(item)),
    ),
  ).map((t) =>
    openLink && t.event === "record_payment"
      ? { ...t, label: "Paid another way…" }
      : refundBy && t.event === "refund"
        ? { ...t, label: `Refunded in ${refundBy.provider}` }
        : t,
  );
  // A stay's destructive actions are ink, behind their confirm step, never red (the design's own rule).
  const tones = tonesFor(transitions).map((tone) =>
    openLink && tone === "primary" ? "secondary" : item.type === "stay" && tone === "danger" ? "secondary" : tone,
  );
  const money = currencyOf(item) ?? currency ?? "EUR";
  const waiting = waitingLine(item, (iso) => formatDateTime(iso, tz), minNoticeMin);

  const pick = (t: Transition) => {
    setNotice(null);
    transition.reset();
    // Mark as spam and Not spam are one press with Undo, as everywhere (ADR-041 §11.3).
    if (t.event === "mark_spam" || t.event === "unspam") {
      spam.act(query.data, t.event === "mark_spam" ? "spam" : "not_spam");
      return;
    }
    if (t.event === "answer") {
      replyRef.current?.focus();
      replyRef.current?.scrollIntoView({ block: "center" });
      return;
    }
    setPending(t);
  };

  const run = async (t: Transition, input: Record<string, unknown> | undefined) => {
    // A press still waiting for its Undo goes first (a Let it in before the answer it allows); if it
    // was on this item, the answer is sent against the version it left.
    const moved = await spam.flush(item.id);
    const version = moved ? ((await query.refetch()).data?.item.version ?? item.version) : item.version;
    transition.mutate(
      { event: t.event, ...(input ? { input } : {}), expected_version: version },
      {
        onSuccess: (r) => {
          setPending(null);
          setNotice({ tone: "success", text: r.view.human });
        },
        onError: (e) => {
          const p = problemOf(e);
          if (p.code === "version_conflict" || p.code === "wrong_state") void query.refetch();
        },
      },
    );
  };

  const send = async (body: string, internal: boolean) => {
    await reply.mutateAsync({ body, internal });
    setNotice({ tone: "success", text: internal ? "Note added." : "Reply sent." });
  };

  const confirm = pending && (
    <ActionConfirm
      key={pending.event}
      transition={pending}
      tone={tones[transitions.indexOf(pending)] ?? "secondary"}
      item={item}
      currency={money}
      pending={transition.isPending}
      error={transition.error ? problemOf(transition.error) : null}
      showTitle={!phone}
      alternatives={transitions}
      onSubmit={(input) => void run(pending, input)}
      onCancel={() => setPending(null)}
      onSwitch={pick}
      payLink={openLink ? { provider: openLink.provider, customer: party?.name?.trim() || "the customer" } : undefined}
      refundBy={refundBy}
    />
  );

  return (
    <>
      <Link to="/" search={(prev) => prev} className="btn btn-ghost btn-sm back">
        <ArrowLeft className="icon" aria-hidden="true" />
        Inbox
      </Link>
      {notice && <Toast tone={notice.tone} text={notice.text} onDismiss={() => setNotice(null)} />}
      <article className="card glass" aria-labelledby="item-title">
        <div className="head">
          <TypePill type={item.type} />
          <StatePill state={item.state} />
          {item.flags.needsHuman && <span className="pill tint-warning">Needs you</span>}
          {item.flags.sandbox && (
            <span className="pill">
              <i className="dot" />
              Sandbox
            </span>
          )}
          <h2 id="item-title">{titleFor(item, ownerLocale(tz))}</h2>
        </div>
        <span className={clsx("rule card-rule", `rule-${TYPE_CLASS[item.type]}`)} aria-hidden="true" />
        <WhoLine party={party} channel={item.channel} />
        {isNotice(item) && (
          <div className="notice-bar">
            <p className="screen-top">{NOTICE_LINE}</p>
            <NoticeActs itemId={item.id} leaveOnDelete all />
          </div>
        )}
        {wasNotice(item) && <p className="hint">{MOVED_LINE}</p>}
        {query.data.spam && (
          <WhyHere view={query.data} tz={tz} acts={spamActs} onAct={(a) => spam.act(query.data, a)} />
        )}
        <CustomerBlock customer={query.data.customer} currency={money} tz={tz} />
        <Fields
          item={item}
          tz={tz}
          platform={
            item.type === "order" && payments.length > 0
              ? { linkIsOurs: pays.data?.link_is_ours ?? false, paidRef: paidBy?.payment_id ?? null }
              : undefined
          }
        />
        {item.type === "quote_request" && <JobBlock item={item} tz={tz} currency={money} />}
        {item.type === "order" && (
          <OrderBlock item={item} tz={tz} onDone={(text) => setNotice({ tone: "success", text })} />
        )}
        {item.type === "order" && (
          <Payments itemId={item.id} payments={payments} none={pays.data?.none ?? null} tz={tz} />
        )}
        {item.type === "order" && <AgentPayments itemId={item.id} payments={pays.data?.agent_payments ?? []} tz={tz} />}
        <Receipts receipts={query.data.receipts ?? []} tz={tz} />
        <Emails mail={query.data.mail ?? []} tz={tz} />
        <CustomerData
          partyId={party?.id}
          itemId={item.id}
          customer={query.data.customer}
          onDone={(text) => setNotice({ tone: "success", text })}
        />
        {query.data.draft && (
          <DraftCard
            itemId={item.id}
            draft={query.data.draft}
            tz={tz}
            extras={orderExtras(item).words}
            onDone={(text) => setNotice({ tone: "success", text })}
          />
        )}
        {waiting && <p className="hint">{waiting}</p>}
        {refundBy && paidBy && transitions.some((t) => t.event === "refund") && (
          <RefundAt payment={paidBy} owed={formatMoney(refundBy.amount)} />
        )}
        {transitions.length > 0 ? (
          <div className="actions">
            {transitions.map((t, i) => (
              <button
                key={t.event}
                type="button"
                className={clsx("btn", `btn-${tones[i] ?? "secondary"}`)}
                aria-expanded={pending?.event === t.event}
                onClick={() => pick(t)}
              >
                <EventIcon event={t.event} />
                {t.label}
              </button>
            ))}
          </div>
        ) : (
          <p className="hint">
            Nothing to do here: this {TYPE_WORD[item.type].toLowerCase()} is {stateWord(item.state).toLowerCase()}.
          </p>
        )}
        {!phone && confirm}
        <Details item={item} tz={tz} />
      </article>
      <Conversation
        entries={thread}
        party={party}
        tz={tz}
        business={business}
        replyRef={replyRef}
        onSend={send}
        sending={reply.isPending}
        error={reply.error ? problemOf(reply.error) : null}
        notesOnly={isNotice(item)}
      />
      <Timeline events={events} type={item.type} tz={tz} />
      {phone && <ActionBar transitions={transitions} tones={tones} onPick={pick} more={item.type === "stay"} />}
      {phone && pending && (
        <Sheet title={pending.label} onClose={() => setPending(null)}>
          {confirm}
        </Sheet>
      )}
    </>
  );
}

/** Who is asking, how they came in, and how to reach them: copyable, linkable, never for customers' eyes. */
function WhoLine({ party, channel }: { party: Party | undefined; channel: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (text: string) => {
    void navigator.clipboard.writeText(text).then(() => setCopied(text));
  };
  const email = party?.email;
  const phone = party?.phone;
  return (
    <div className="who-line">
      {party?.kind === "agent" ? (
        <Bot className="icon" aria-hidden="true" />
      ) : (
        <UserRound className="icon" aria-hidden="true" />
      )}
      <span className="name">{partyName(party)}</span>
      {party?.verified && (
        <span className="pill tint-success pill-xs">
          <BadgeCheck className="icon-xs" aria-hidden="true" />
          Verified
        </span>
      )}
      {party?.kind === "agent" && <span className="pill pill-xs">Agent</span>}
      <span className="sep">·</span>
      <span>via {channelWord(channel)}</span>
      {email && (
        <>
          <span className="sep">·</span>
          <a href={`mailto:${email}`}>{email}</a>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-icon"
            aria-label={copied === email ? "Email copied" : `Copy ${email}`}
            onClick={() => copy(email)}
          >
            {copied === email ? (
              <Check className="icon-sm" aria-hidden="true" />
            ) : (
              <Copy className="icon-sm" aria-hidden="true" />
            )}
          </button>
        </>
      )}
      {phone && (
        <>
          <span className="sep">·</span>
          <a href={`tel:${phone.replace(/\s+/g, "")}`}>{phone}</a>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-icon"
            aria-label={copied === phone ? "Phone copied" : `Copy ${phone}`}
            onClick={() => copy(phone)}
          >
            {copied === phone ? (
              <Check className="icon-sm" aria-hidden="true" />
            ) : (
              <Copy className="icon-sm" aria-hidden="true" />
            )}
          </button>
        </>
      )}
    </div>
  );
}
