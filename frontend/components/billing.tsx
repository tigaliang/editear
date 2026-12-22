"use client"
import { useEffect, useRef, useState } from "react"
import { ArrowUpRight, CreditCard, X } from "lucide-react"
import { api } from "../lib/api"
import { track } from "../lib/analytics"
import { type Messages } from "../lib/locale"
import type { BillingStatus, Locale, PaidPlan } from "../lib/types"
import { ErrorMessage } from "./brand"
import { ActionButton, LoadingStatus } from "./ui"

const managedStatuses = new Set([
  "active",
  "trialing",
  "incomplete",
  "past_due",
  "unpaid",
  "paused",
])

export function BillingPanel({
  m,
  locale,
  returned,
  onClose,
}: {
  m: Messages
  locale: Locale
  returned: string | null
  onClose: () => void
}) {
  const [billing, setBilling] = useState<BillingStatus | null>(null)
  const [pending, setPending] = useState<"load" | PaidPlan | "portal" | null>("load")
  const [error, setError] = useState<string | null>(null)
  const mounted = useRef(true)
  const action = useRef(false)
  useEffect(() => {
    mounted.current = true
    void refresh(returned === "success" || returned === "1")
    return () => {
      mounted.current = false
    }
  }, [])

  async function refresh(sync: boolean) {
    setPending("load")
    setError(null)
    try {
      let result = await api<BillingStatus>("/billing")
      if (mounted.current) setBilling(result)
      if (sync && result.enabled && result.configured && result.hasCustomer) {
        result = await api<BillingStatus>("/billing/sync", "POST")
        if (mounted.current) setBilling(result)
      }
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    } finally {
      if (mounted.current) setPending(null)
    }
  }
  async function redirect(target: "checkout" | "portal", plan?: PaidPlan) {
    if (action.current) return
    action.current = true
    setPending(plan ?? "portal")
    setError(null)
    try {
      const result = await api<{ url: string }>(
        `/billing/${target}${plan ? `?plan=${plan}` : ""}`,
        "POST",
      )
      if (mounted.current) {
        if (target === "checkout" && plan)
          track("begin_checkout", { plan, currency: "USD", value: plan === "creator" ? 19 : 49 })
        else track("billing_portal_opened")
        location.assign(result.url)
      }
    } catch (e) {
      action.current = false
      if (mounted.current) {
        setError((e as Error).message)
        setPending(null)
      }
    }
  }
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const paid = billing?.enabled && billing.plan !== "free"
  const plans: { id: PaidPlan; name: string; price: number; action: string; change: string }[] = [
    {
      id: "creator",
      name: m.creatorPlan,
      price: 19,
      action: m.subscribeCreator,
      change: m.switchToCreator,
    },
    {
      id: "studio",
      name: m.studioPlan,
      price: 49,
      action: m.subscribeStudio,
      change: m.switchToStudio,
    },
  ]
  const selectedPlan = returned === "studio" ? "studio" : "creator"
  const managed = billing?.enabled && managedStatuses.has(billing.status)
  const date =
    billing?.enabled && billing.periodEnd
      ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
          new Date(billing.periodEnd * 1000),
        )
      : null
  const needsPayment =
    billing?.enabled && ["past_due", "unpaid", "incomplete", "paused"].includes(billing.status)
  return (
    <div className="billing-panel">
      <div className="dialog-heading">
        <h2 id="billing-heading">{m.planUsage}</h2>
        <button
          className="icon-button quiet"
          aria-label={m.close}
          disabled={pending !== null && pending !== "load"}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      <ErrorMessage m={m} error={error} />
      {!billing && pending === "load" && <LoadingStatus>{m.loading}</LoadingStatus>}
      {!billing && !pending && (
        <ActionButton onClick={() => void refresh(true)}>{m.retry}</ActionButton>
      )}
      {billing && !billing.enabled && <p className="subtle">{m.billing_unconfigured}</p>}
      {billing?.enabled && (
        <>
          <div className="billing-plan row-between">
            <div>
              <span className="small subtle">{m.currentPlan}</span>
              <h2>{paid ? plans.find((plan) => plan.id === billing.plan)?.name : m.freePlan}</h2>
            </div>
            {(paid || needsPayment) && (
              <span className={`badge ${paid ? "success" : "warning"}`}>
                {paid ? m.subscriptionActive : m.paymentNeedsAttention}
              </span>
            )}
          </div>
          <div className="billing-usage">
            <div className="row-between">
              <strong>{m.audioAllowance}</strong>
              <span className="mono">
                {number.format(billing.remainingMinutes)} / {number.format(billing.limitMinutes)}{" "}
                {m.minutesUnit}
              </span>
            </div>
            <div
              className="billing-progress"
              role="progressbar"
              aria-label={m.audioAllowance}
              aria-valuemin={0}
              aria-valuemax={billing.limitMinutes}
              aria-valuenow={Math.min(
                billing.limitMinutes,
                billing.usedMinutes + billing.reservedMinutes,
              )}
            >
              <span
                className="billing-used"
                style={{
                  width: `${Math.min(100, (billing.usedMinutes / billing.limitMinutes) * 100)}%`,
                }}
              />
              <span
                className="billing-reserved"
                style={{
                  width: `${Math.min(Math.max(0, 100 - (billing.usedMinutes / billing.limitMinutes) * 100), (billing.reservedMinutes / billing.limitMinutes) * 100)}%`,
                }}
              />
            </div>
            <div className="row-between small subtle">
              <span>
                {m.usedMinutes} {number.format(billing.usedMinutes)}
              </span>
              <span>
                {m.reservedMinutes} {number.format(billing.reservedMinutes)}
              </span>
            </div>
            <p className="small subtle">{m.cachedAudioFree}</p>
          </div>
          {paid && date && (
            <p className={billing.cancelAtPeriodEnd ? "warning" : "subtle"}>
              {billing.cancelAtPeriodEnd ? m.subscriptionEnds : m.subscriptionRenews}{" "}
              <strong>{date}</strong>
            </p>
          )}
          {returned === "success" && !paid && !needsPayment && (
            <p role="status" className="small subtle">
              {m.paymentProcessing}
            </p>
          )}
          {returned === "cancel" && !paid && (
            <p role="status" className="small subtle">
              {m.checkoutCanceled}
            </p>
          )}
          {!billing.configured && <p className="small subtle">{m.billing_unconfigured}</p>}
          <div className="billing-actions">
            {!managed &&
              plans.map((plan) => (
                <ActionButton
                  key={plan.id}
                  className={plan.id === selectedPlan ? "primary" : ""}
                  icon={<ArrowUpRight size={16} />}
                  loading={pending === plan.id}
                  disabled={pending !== null || !billing.configured}
                  onClick={() => void redirect("checkout", plan.id)}
                >
                  {plan.action} · ${plan.price}
                  {m.perMonth}
                </ActionButton>
              ))}
            {paid &&
              !billing.cancelAtPeriodEnd &&
              plans
                .filter((plan) => plan.id !== billing.plan)
                .map((plan) => (
                  <ActionButton
                    key={plan.id}
                    className="primary"
                    icon={<ArrowUpRight size={16} />}
                    loading={pending === plan.id}
                    disabled={pending !== null || !billing.configured}
                    onClick={() => void redirect("portal", plan.id)}
                  >
                    {plan.change} · ${plan.price}
                    {m.perMonth}
                  </ActionButton>
                ))}
            {paid && !billing.cancelAtPeriodEnd && (
              <p className="small subtle">{m.planChangeNote}</p>
            )}
            {billing.hasCustomer && billing.status !== "none" && (
              <ActionButton
                icon={<CreditCard size={16} />}
                loading={pending === "portal"}
                disabled={pending !== null || !billing.configured}
                onClick={() => void redirect("portal")}
              >
                {m.manageSubscription}
              </ActionButton>
            )}
            <ActionButton
              className="quiet"
              loading={pending === "load"}
              disabled={pending !== null}
              onClick={() => void refresh(true)}
            >
              {m.refreshBilling}
            </ActionButton>
          </div>
        </>
      )}
    </div>
  )
}
