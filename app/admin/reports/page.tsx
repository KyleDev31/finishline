"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import type { User } from "firebase/auth"
import { isAdminUser, logoutUser, observeAdminOrders, observeAuthState, type AdminOrder } from "@/lib/firebase"

function localDateValue(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount)
}

function normalizeStatus(status: string) {
  const normalized = status.toLowerCase().replace(/[_-]+/g, " ").trim()
  if (normalized === "pending" || normalized === "awaiting review") return "new order"
  if (normalized === "processing") return "in production"
  if (normalized === "shipped") return "in transit"
  return normalized
}

function formatShortDate(value: string) {
  const date = new Date(`${value}T12:00:00`)
  return date.toLocaleDateString("en-PH", { month: "short", day: "numeric" })
}

function getAdminErrorMessage(error: unknown, action: "check" | "read") {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined
  if (code === "permission-denied") {
    return action === "read"
      ? "Firestore denied reading orders. Publish the current firestore.rules in the Firebase project used by the app."
      : "Firestore denied the admin check. Verify the admin/admin document and publish the current firestore.rules."
  }
  return error instanceof Error ? error.message : "Unexpected Firebase error."
}

function FinishlineBrand() {
  return (
    <a href="/admin/products" className="flex items-center gap-3" aria-label="Finishline admin">
      <img src="/finishlinelogo.png" alt="Finishline Sublimation" className="h-10 w-16 object-contain" />
      <span className="hidden text-lg font-black italic tracking-tight text-[#17262a] sm:inline">FINISHLINE</span>
      <span className="hidden border-l border-[#cbd8dc] pl-3 text-[10px] tracking-[0.35em] text-[#50636a] sm:inline">SUBLIMATION</span>
    </a>
  )
}

export default function AdminReportsPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingOrders, setIsLoadingOrders] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [startDate, setStartDate] = useState(() => localDateValue(new Date(new Date().getFullYear(), new Date().getMonth(), 1)))
  const [endDate, setEndDate] = useState(() => localDateValue(new Date()))

  useEffect(() => {
    let active = true
    let unsubscribeOrders: (() => void) | undefined

    async function checkAccess(currentUser: User | null) {
      if (!currentUser) {
        router.replace("/login?next=admin")
        return
      }

      setUser(currentUser)
      try {
        if (!currentUser.email) {
          setErrorMessage("This account does not have an email address to verify admin access.")
          setIsLoading(false)
          return
        }

        const authorized = await isAdminUser(currentUser.email)
        if (!active) return
        setIsAdmin(authorized)
        setIsLoading(false)
        if (!authorized) return

        setIsLoadingOrders(true)
        unsubscribeOrders = observeAdminOrders(
          (adminOrders) => {
            setOrders(adminOrders)
            setIsLoadingOrders(false)
            setErrorMessage("")
          },
          (error) => {
            setErrorMessage(getAdminErrorMessage(error, "read"))
            setIsLoadingOrders(false)
          },
        )
      } catch (error) {
        if (!active) return
        setErrorMessage(getAdminErrorMessage(error, "check"))
        setIsLoading(false)
      }
    }

    try {
      const unsubscribeAuth = observeAuthState(
        (currentUser) => void checkAccess(currentUser),
        (error) => {
          setErrorMessage(error.message)
          setIsLoading(false)
        },
      )
      return () => {
        active = false
        unsubscribeAuth()
        unsubscribeOrders?.()
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to verify your sign-in.")
      setIsLoading(false)
      return () => {
        active = false
        unsubscribeOrders?.()
      }
    }
  }, [router])

  const rangeIsValid = Boolean(startDate && endDate && startDate <= endDate)
  const reportOrders = useMemo(() => {
    if (!rangeIsValid) return []
    return orders.filter((order) => {
      if (!order.placedAt) return false
      const orderDate = new Date(order.placedAt)
      if (Number.isNaN(orderDate.getTime())) return false
      const day = localDateValue(orderDate)
      return day >= startDate && day <= endDate
    })
  }, [endDate, orders, rangeIsValid, startDate])

  const salesOrders = reportOrders.filter((order) => normalizeStatus(order.status) !== "cancelled")
  const grossSales = salesOrders.reduce((sum, order) => sum + order.total, 0)
  const refunds = salesOrders.reduce((sum, order) => sum + Math.max(0, order.refundAmount ?? 0), 0)
  const netSales = grossSales - refunds
  const unconfirmedCount = reportOrders.filter((order) => normalizeStatus(order.status) === "new order").length
  const inTransitCount = reportOrders.filter((order) => normalizeStatus(order.status) === "in transit").length
  const awaitingFulfillmentCount = reportOrders.filter((order) => normalizeStatus(order.status) === "new order").length
  const inProductionCount = reportOrders.filter((order) => normalizeStatus(order.status) === "in production").length
  const shippedCount = reportOrders.filter((order) => ["in transit", "delivered"].includes(normalizeStatus(order.status))).length
  const cohortCount = awaitingFulfillmentCount + inProductionCount + shippedCount

  const topProducts = useMemo(() => {
    const quantities = new Map<string, number>()
    for (const order of salesOrders) {
      quantities.set(order.productName, (quantities.get(order.productName) ?? 0) + order.pieces)
    }
    return Array.from(quantities.entries())
      .map(([productName, pieces]) => ({ productName, pieces }))
      .sort((a, b) => b.pieces - a.pieces)
      .slice(0, 3)
  }, [salesOrders])

  const activeOrders = reportOrders.filter((order) => normalizeStatus(order.status) !== "cancelled")
  const proofsAwaitingApproval = activeOrders.filter((order) =>
    ["pending", "submitted", "awaiting approval"].includes((order.proofStatus ?? "").toLowerCase().replace(/[_-]+/g, " ").trim()),
  ).length
  const readyToFulfill = activeOrders.filter((order) => {
    const status = normalizeStatus(order.status)
    return status === "ready to fulfill" || status === "ready for fulfillment"
  }).length
  const paymentsToFollowUp = activeOrders.filter((order) => {
    const paymentStatus = (order.paymentStatus ?? "").toLowerCase().replace(/[_-]+/g, " ").trim()
    const amountDue = order.amountPaid !== null && order.amountPaid < order.total + (order.deliveryFee ?? 0)
    return amountDue || ["unpaid", "pending", "partial", "partially paid"].includes(paymentStatus)
  }).length

  const chartData = useMemo(() => {
    if (!rangeIsValid) return []
    const [startYear, startMonth, startDay] = startDate.split("-").map(Number)
    const [endYear, endMonth, endDay] = endDate.split("-").map(Number)
    const start = Date.UTC(startYear, startMonth - 1, startDay)
    const end = Date.UTC(endYear, endMonth - 1, endDay)
    const dayCount = Math.floor((end - start) / 86_400_000) + 1
    if (dayCount < 1) return []
    const bucketSize = Math.max(1, Math.ceil(dayCount / 31))
    const buckets = Array.from({ length: Math.ceil(dayCount / bucketSize) }, (_, index) => {
      const bucketStart = new Date(start + index * bucketSize * 86_400_000)
      const bucketEnd = new Date(Math.min(end, start + ((index + 1) * bucketSize - 1) * 86_400_000))
      return {
        label: formatShortDate(localDateValue(bucketStart)),
        endLabel: formatShortDate(localDateValue(bucketEnd)),
        sales: 0,
      }
    })

    for (const order of salesOrders) {
      if (!order.placedAt) continue
      const orderDate = new Date(order.placedAt)
      if (Number.isNaN(orderDate.getTime())) continue
      const orderDay = Date.UTC(orderDate.getFullYear(), orderDate.getMonth(), orderDate.getDate())
      const offset = Math.floor((orderDay - start) / 86_400_000)
      if (offset >= 0 && offset < dayCount) buckets[Math.floor(offset / bucketSize)].sales += order.total
    }
    return buckets
  }, [endDate, rangeIsValid, salesOrders, startDate])

  const chartMax = Math.max(...chartData.map((item) => item.sales), 0)
  const chartTicks = Array.from(new Set([0, Math.floor((chartData.length - 1) / 4), Math.floor((chartData.length - 1) / 2), Math.floor(3 * (chartData.length - 1) / 4), chartData.length - 1])).filter((index) => index >= 0)
  const hasUndatedOrders = orders.some((order) => !order.placedAt || Number.isNaN(new Date(order.placedAt).getTime()))

  async function handleLogout() {
    setErrorMessage("")
    setIsLoggingOut(true)
    try {
      await logoutUser()
      router.replace("/login")
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to log out. Please try again.")
    } finally {
      setIsLoggingOut(false)
    }
  }

  if (isLoading) {
    return <main className="flex min-h-screen items-center justify-center bg-[#f4f7f6] text-sm text-[#657d86]" aria-live="polite">Verifying admin access...</main>
  }

  if (!user || errorMessage.startsWith("Firebase is not configured")) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f7f6] px-6 text-center">
        <div className="max-w-lg">
          <p role="alert" className="text-sm text-red-700">{errorMessage || "Please log in to continue."}</p>
          <a href="/shop" className="mt-5 inline-block text-sm font-semibold text-[#008bab] hover:underline">Return to shop</a>
        </div>
      </main>
    )
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f7f6] px-6 text-center">
        <div className="max-w-lg">
          <h1 className="text-xl font-bold text-[#12313b]">Admin access required</h1>
          <p className="mt-3 text-sm leading-6 text-[#657d86]">Access requires the Firestore <code>admin/admin</code> document to contain this signed-in email and <code>role: &quot;admin&quot;</code>.</p>
          {errorMessage && <p role="alert" className="mt-4 text-sm text-red-700">{errorMessage}</p>}
          <button type="button" onClick={handleLogout} disabled={isLoggingOut} className="mt-5 rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34]">{isLoggingOut ? "Logging out..." : "Log out"}</button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#f4f7f6] font-sans text-[#12313b]">
      <header className="border-b border-[#e2e8e7] bg-white">
        <div className="mx-auto flex min-h-[76px] max-w-[1440px] items-center justify-between gap-6 px-6 sm:px-10">
          <FinishlineBrand />
          <nav className="flex items-center gap-5 text-xs sm:gap-10" aria-label="Admin navigation">
            <a href="/admin/products" className="text-[#34464c] transition hover:text-[#008bab]">Products</a>
            <a href="/admin/orders" className="text-[#34464c] transition hover:text-[#008bab]">Orders</a>
            <a href="/admin/reports" aria-current="page" className="font-bold text-[#008bab]">Reports</a>
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden max-w-[180px] truncate text-xs text-[#657d86] sm:inline">{user.email}</span>
            <button type="button" onClick={handleLogout} disabled={isLoggingOut} className="rounded-md px-3 py-2 text-xs font-bold text-[#008bab] transition hover:bg-[#eef8fa] disabled:opacity-60">{isLoggingOut ? "Logging out..." : "Log out"}</button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1240px] px-6 py-8 sm:px-10 sm:py-9">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[28px] font-bold uppercase tracking-tight sm:text-[32px]">Reports</h1>
            <p className="mt-2 text-sm text-[#829198]">A clear view of sales, orders and fulfillment.</p>
          </div>
          <fieldset className="flex flex-wrap items-center gap-2">
            <legend className="sr-only">Report period</legend>
            <span className="mr-1 text-[10px] font-bold uppercase text-[#52636a]">Report period</span>
            <label htmlFor="report-start" className="sr-only">Start date</label>
            <input id="report-start" type="date" required value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)} className="h-9 rounded-md border border-[#d6e0e0] bg-white px-2 text-xs focus:border-[#008bab] focus:outline-none focus:ring-2 focus:ring-[#008bab]/20" />
            <span className="text-xs text-[#829198]">to</span>
            <label htmlFor="report-end" className="sr-only">End date</label>
            <input id="report-end" type="date" required value={endDate} min={startDate} onChange={(event) => setEndDate(event.target.value)} className="h-9 rounded-md border border-[#d6e0e0] bg-white px-2 text-xs focus:border-[#008bab] focus:outline-none focus:ring-2 focus:ring-[#008bab]/20" />
          </fieldset>
        </div>

        {errorMessage && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{errorMessage}</p>}
        {!rangeIsValid && <p role="alert" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">The start date must be on or before the end date.</p>}
        {hasUndatedOrders && <p className="mt-4 text-xs text-[#829198]">Orders without a recorded creation date are excluded from this period.</p>}

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-xl bg-[#0b3541] p-5 text-white">
            <p className="text-xs text-[#c2d4d9]">Gross sales · selected period</p>
            <p className="mt-2 text-2xl font-bold">{formatCurrency(grossSales)}</p>
          </article>
          <article className="rounded-xl border border-[#dce5e4] bg-white p-5">
            <p className="text-xs text-[#526d76]">Orders</p><p className="mt-2 text-2xl font-bold text-[#1a1e1d]">{reportOrders.length}</p>
          </article>
          <article className="rounded-xl border border-[#dce5e4] bg-white p-5">
            <p className="text-xs text-[#526d76]">Unconfirmed</p><p className="mt-2 text-2xl font-bold text-[#1a1e1d]">{unconfirmedCount}</p>
          </article>
          <article className="rounded-xl border border-[#dce5e4] bg-white p-5">
            <p className="text-xs text-[#526d76]">In transit</p><p className="mt-2 text-2xl font-bold text-[#1a1e1d]">{inTransitCount}</p>
          </article>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(300px,1fr)]">
          <section className="rounded-xl border border-[#dce5e4] bg-white p-5 sm:p-6" aria-labelledby="sales-chart-title">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="sales-chart-title" className="text-base font-bold text-[#2c3130]">Sales over time</h2><p className="mt-1 text-[11px] text-[#829198]">Daily sales · {startDate && endDate ? `${formatShortDate(startDate)}–${formatShortDate(endDate)}` : "selected period"}</p></div>
              <span className="mt-1 inline-flex items-center gap-2 text-[10px] font-medium text-[#087e9d]"><span className="h-2 w-2 rounded-full bg-[#00aeef]" />Sales</span>
            </div>
            {chartData.length > 0 ? (
              <figure className="mt-5" role="img" aria-label={`Sales chart for ${formatShortDate(startDate)} to ${formatShortDate(endDate)}`}>
                <div className="relative h-40 border-b border-[#e6ebe9]">
                  <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
                    {[0, 1, 2].map((tick) => <div key={tick} className="border-t border-[#edf0ed]" />)}
                  </div>
                  <div className="absolute inset-0 flex items-end justify-around gap-1 px-2">
                    {chartData.map((bucket, index) => (
                      <div key={index} className="flex h-full min-w-0 flex-1 items-end justify-center">
                        <div title={`${bucket.label}${bucket.endLabel !== bucket.label ? `–${bucket.endLabel}` : ""}: ${formatCurrency(bucket.sales)}`} className={`w-full max-w-5 rounded-t-[2px] ${bucket.sales > 0 ? "bg-[#00aeef]" : "bg-transparent"}`} style={{ height: chartMax > 0 ? `${Math.max(3, (bucket.sales / chartMax) * 100)}%` : "0%" }} />
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-2 flex justify-between px-1 text-[9px] text-[#829198]">
                  {chartTicks.map((index) => <span key={index}>{chartData[index] ? chartData[index].label : ""}</span>)}
                </div>
              </figure>
            ) : <p className="py-16 text-center text-sm text-[#829198]">No orders to chart for this date range.</p>}
          </section>

          <section className="rounded-xl border border-[#dce5e4] bg-[#eeefe8] p-5 sm:p-6" aria-labelledby="fulfillment-heading">
            <h2 id="fulfillment-heading" className="text-sm font-bold text-[#2c3130]">Fulfillment cohort</h2>
            <p className="mt-1 text-[11px] text-[#829198]">{cohortCount} active orders tracked in this period</p>
            <div className="mt-4 flex h-2 overflow-hidden rounded-sm bg-[#dfe2d9]" aria-label="Fulfillment distribution">
              <span className="bg-[#00aeef]" style={{ width: cohortCount ? `${(awaitingFulfillmentCount / cohortCount) * 100}%` : "0%" }} />
              <span className="bg-[#d6cdb5]" style={{ width: cohortCount ? `${(inProductionCount / cohortCount) * 100}%` : "0%" }} />
              <span className="bg-[#171a17]" style={{ width: cohortCount ? `${(shippedCount / cohortCount) * 100}%` : "0%" }} />
            </div>
            <div className="mt-2 divide-y divide-[#d9ddd4]">
              {[
                { label: "Awaiting fulfillment", count: awaitingFulfillmentCount, color: "bg-[#00aeef]" },
                { label: "In production", count: inProductionCount, color: "bg-[#d6cdb5]" },
                { label: "Shipped", count: shippedCount, color: "bg-[#171a17]" },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between py-2.5 text-xs">
                  <span className="flex items-center gap-3"><span className={`h-2 w-2 ${item.color}`} />{item.label}</span><strong>{item.count}</strong>
                </div>
              ))}
            </div>
            <a href="/admin/orders" className="mt-3 flex items-center justify-between border-t border-[#d9ddd4] pt-3 text-[10px] font-semibold text-[#2d3633] hover:text-[#008bab]">
              Review {awaitingFulfillmentCount} unconfirmed orders <span aria-hidden="true">↗</span>
            </a>
          </section>
        </div>

        <section className="mt-6" aria-labelledby="report-summaries-heading">
          <div className="flex items-baseline gap-4">
            <h2 id="report-summaries-heading" className="text-lg font-bold text-[#2c3130]">Report summaries</h2>
            <span className="text-[10px] text-[#829198]">{formatShortDate(startDate)}–{formatShortDate(endDate)}</span>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <article className="rounded-lg border border-[#dce5e4] bg-white p-4">
              <h3 className="text-xs font-bold">Sales breakdown</h3>
              <dl className="mt-3 space-y-2.5 text-[10px]">
                <div className="flex justify-between gap-4 text-[#748078]"><dt>Gross sales</dt><dd className="font-medium text-[#2c3130]">{formatCurrency(grossSales)}</dd></div>
                <div className="flex justify-between gap-4 text-[#748078]"><dt>Refunds</dt><dd className="font-medium text-[#2c3130]">−{formatCurrency(refunds)}</dd></div>
                <div className="flex justify-between gap-4 border-t border-[#e6ebe9] pt-2 font-semibold"><dt>Net sales</dt><dd>{formatCurrency(netSales)}</dd></div>
              </dl>
            </article>
            <article className="rounded-lg border border-[#dce5e4] bg-white p-4">
              <h3 className="text-xs font-bold">Top-selling jerseys</h3>
              {topProducts.length > 0 ? <ol className="mt-3 space-y-2.5 text-[10px]">
                {topProducts.map((item, index) => <li key={item.productName} className="flex justify-between gap-4"><span className="min-w-0 truncate text-[#748078]"><span className="mr-2">{String(index + 1).padStart(2, "0")}</span>{item.productName}</span><strong className="shrink-0">{item.pieces} units</strong></li>)}
              </ol> : <p className="mt-3 text-[10px] text-[#829198]">No product sales in this period.</p>}
            </article>
            <article className="rounded-lg border border-[#dce5e4] bg-[#eeefe8] p-4">
              <h3 className="text-xs font-bold">Next up</h3>
              <dl className="mt-3 space-y-2.5 text-[10px]">
                <div className="flex justify-between gap-4 text-[#748078]"><dt>Proofs awaiting approval</dt><dd className="font-semibold text-[#2c3130]">{proofsAwaitingApproval} orders</dd></div>
                <div className="flex justify-between gap-4 text-[#748078]"><dt>Ready to fulfill</dt><dd className="font-semibold text-[#2c3130]">{readyToFulfill} orders</dd></div>
                <div className="flex justify-between gap-4 text-[#748078]"><dt>Payments to follow up</dt><dd className="font-semibold text-[#2c3130]">{paymentsToFollowUp} orders</dd></div>
              </dl>
            </article>
          </div>
        </section>

        {isLoadingOrders && <p role="status" className="mt-4 text-center text-xs text-[#829198]">Loading live order data...</p>}
      </section>
    </main>
  )
}
