"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import type { User } from "firebase/auth"
import {
  isAdminUser,
  logoutUser,
  observeAdminOrders,
  observeAuthState,
  updateAdminOrderStatus,
  type AdminOrder,
  type AdminOrderStatus,
} from "@/lib/firebase"
import { getCloudinaryReceiptUrl } from "@/lib/cloudinary"

type OrderFilter = "all" | "delivered" | "in_production" | "cancelled"

const orderStatuses: { value: AdminOrderStatus; label: string }[] = [
  { value: "new_order", label: "New order" },
  { value: "in_production", label: "In production" },
  { value: "in_transit", label: "In transit" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
]

function normalizeStatus(status: string) {
  const normalized = status.toLowerCase().replace(/[_-]+/g, " ").trim()
  if (normalized === "pending" || normalized === "awaiting review") return "new order"
  if (normalized === "processing") return "in production"
  if (normalized === "shipped") return "in transit"
  return normalized
}

function getStatusLabel(status: string) {
  const normalized = normalizeStatus(status)
  return orderStatuses.find((item) => item.label.toLowerCase() === normalized)?.label ?? normalized.replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function getStatusStyle(status: string) {
  switch (normalizeStatus(status)) {
    case "new order":
      return "bg-[#d7f451] text-[#26320b]"
    case "in production":
      return "bg-[#e6f4f7] text-[#087e9d]"
    case "in transit":
      return "bg-[#e4f3eb] text-[#217654]"
    case "delivered":
      return "bg-[#e9f2dd] text-[#47772b]"
    case "cancelled":
      return "bg-[#f9e6e6] text-[#a54c4c]"
    default:
      return "bg-[#edf0f1] text-[#52636a]"
  }
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(amount)
}

function formatOrderNumber(id: string) {
  return `FL-${id.slice(-4).toUpperCase()}`
}

function formatDate(value: string | null) {
  if (!value) return "Date not provided"
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat("en-PH", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date)
}

function getAdminErrorMessage(error: unknown, action: "check" | "read" | "write") {
  const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined
  if (code === "permission-denied") {
    if (action === "write") return "Firestore denied the status update. Publish the current firestore.rules and verify the admin account."
    if (action === "read") return "Firestore denied reading orders. Publish the current firestore.rules in the Firebase project used by the app."
    return "Firestore denied the admin check. Verify the admin/admin document and publish the current firestore.rules."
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

export default function AdminOrdersPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [orders, setOrders] = useState<AdminOrder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingOrders, setIsLoadingOrders] = useState(false)
  const [isAdmin, setIsAdmin] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [filter, setFilter] = useState<OrderFilter>("all")
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [isStatusDialogOpen, setIsStatusDialogOpen] = useState(false)
  const [selectedStatus, setSelectedStatus] = useState<AdminOrderStatus | null>(null)
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false)
  const [successMessage, setSuccessMessage] = useState("")
  const [receiptDeliveryUrl, setReceiptDeliveryUrl] = useState("")
  const [isLoadingReceipt, setIsLoadingReceipt] = useState(false)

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

  const filteredOrders = useMemo(
    () => orders.filter((order) => filter === "all" || normalizeStatus(order.status).replace(/ /g, "_") === filter),
    [filter, orders],
  )
  const selectedOrder = orders.find((order) => order.id === selectedOrderId) ?? null
  const newOrdersCount = orders.filter((order) => normalizeStatus(order.status) === "new order").length
  const shownPieces = filteredOrders.reduce((total, order) => total + order.pieces, 0)
  const nextStep = newOrdersCount > 0 ? "Review details" : "Keep orders moving"
  const nextStepDescription = newOrdersCount > 0 ? "Confirm each new request before production" : "Check order progress and delivery details"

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

  async function handleUpdateStatus() {
    if (!selectedOrder || !selectedStatus) return
    setIsUpdatingStatus(true)
    setErrorMessage("")
    setSuccessMessage("")
    try {
      await updateAdminOrderStatus(selectedOrder.id, selectedStatus)
      setIsStatusDialogOpen(false)
      setSelectedStatus(null)
      setSuccessMessage(`Order ${formatOrderNumber(selectedOrder.id)} updated to ${getStatusLabel(selectedStatus)}.`)
    } catch (error) {
      setErrorMessage(getAdminErrorMessage(error, "write"))
    } finally {
      setIsUpdatingStatus(false)
    }
  }

  async function handleLoadReceipt() {
    if (!selectedOrder || !user) return
    setIsLoadingReceipt(true)
    setErrorMessage("")
    try {
      setReceiptDeliveryUrl(await getCloudinaryReceiptUrl(selectedOrder.id, user))
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to load the GCash receipt.")
    } finally {
      setIsLoadingReceipt(false)
    }
  }

  function openStatusDialog(status?: AdminOrderStatus) {
    if (!selectedOrder) return
    setSelectedStatus(status ?? (orderStatuses.find((item) => item.label.toLowerCase() === normalizeStatus(selectedOrder.status))?.value ?? "new_order"))
    setIsStatusDialogOpen(true)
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
            <a href="/admin/orders" aria-current="page" className="font-bold text-[#008bab]">Orders</a>
            <a href="/admin/reports" className="text-[#34464c] transition hover:text-[#008bab]">Reports</a>
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden max-w-[180px] truncate text-xs text-[#657d86] sm:inline">{user.email}</span>
            <button type="button" onClick={handleLogout} disabled={isLoggingOut} className="rounded-md px-3 py-2 text-xs font-bold text-[#008bab] transition hover:bg-[#eef8fa] disabled:opacity-60">{isLoggingOut ? "Logging out..." : "Log out"}</button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1440px] px-6 py-8 sm:px-10 sm:py-9">
        {selectedOrder ? (
          <>
            <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-[#74858a]"><button type="button" onClick={() => { setSelectedOrderId(null); setReceiptDeliveryUrl("") }} className="hover:text-[#008bab]">Orders</button><span className="px-2">/</span>#{formatOrderNumber(selectedOrder.id)}</p>
                <div className="mt-3 flex flex-wrap items-center gap-4">
                  <h1 className="text-2xl font-bold uppercase tracking-tight sm:text-[28px]">Order #{formatOrderNumber(selectedOrder.id)}</h1>
                  <span className={`rounded-full px-3 py-1.5 text-[10px] font-bold uppercase ${getStatusStyle(selectedOrder.status)}`}>{getStatusLabel(selectedOrder.status)}</span>
                </div>
                <p className="mt-2 text-xs text-[#74858a]">Placed {formatDate(selectedOrder.placedAt)} <span className="px-1">·</span> {selectedOrder.pieces} pieces</p>
              </div>
              <button type="button" onClick={() => { setSelectedOrderId(null); setReceiptDeliveryUrl("") }} className="rounded-lg border border-[#d6e0e0] bg-white px-5 py-2.5 text-xs font-semibold text-[#34464c] hover:bg-[#f7f9f8]">Back to orders</button>
            </div>

            {successMessage && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{successMessage}</p>}
            {errorMessage && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{errorMessage}</p>}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.8fr)_minmax(290px,0.95fr)]">
              <div className="space-y-4">
                <section className="rounded-xl border border-[#dce5e4] bg-white p-5 sm:p-6" aria-labelledby="order-items-heading">
                  <div className="flex items-center justify-between">
                    <h2 id="order-items-heading" className="text-[11px] font-bold uppercase">Order items</h2>
                    <span className="text-[11px] text-[#829198]">1 product</span>
                  </div>
                  <div className="mt-4 grid grid-cols-[minmax(0,1fr)_50px_95px_100px] gap-3 rounded-sm bg-[#eef5f5] px-3 py-2 text-[10px] font-bold text-[#34464c]">
                    <span>Product</span><span>Qty</span><span>Unit price</span><span>Amount</span>
                  </div>
                  <div className="grid grid-cols-[minmax(0,1fr)_50px_95px_100px] items-center gap-3 border-b border-[#e3e9e8] px-0 py-4 text-xs">
                    <div className="flex min-w-0 items-center gap-3">
                      {selectedOrder.imageUrl ? <img src={selectedOrder.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded bg-[#f2f3ef] object-cover" /> : <div aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded bg-[#f2f3ef] text-2xl text-[#9ba7a5]">▧</div>}
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#243d43]">{selectedOrder.productName}</p>
                        <p className="mt-1 text-[10px] text-[#829198]">{selectedOrder.sku || "Custom team apparel"}{selectedOrder.color ? ` · ${selectedOrder.color}` : ""}</p>
                        {selectedOrder.details && <p className="mt-1 text-[10px] text-[#829198]">{selectedOrder.details}</p>}
                      </div>
                    </div>
                    <span className="font-medium">{selectedOrder.pieces}</span>
                    <span className="font-medium">{selectedOrder.unitPrice !== null ? formatCurrency(selectedOrder.unitPrice) : "—"}</span>
                    <span className="font-semibold">{formatCurrency(selectedOrder.total)}</span>
                  </div>
                  {Object.keys(selectedOrder.sizeBreakdown).length > 0 && (
                    <div className="pt-4">
                      <h3 className="text-[10px] font-bold uppercase">Size breakdown</h3>
                      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
                        {Object.entries(selectedOrder.sizeBreakdown).map(([size, quantity]) => (
                          <div key={size} className="rounded bg-[#f5f5f1] px-2 py-2 text-center">
                            <p className="text-[10px] text-[#829198]">{size}</p>
                            <p className="mt-1 text-xs font-semibold">{quantity} pcs</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-[#dce5e4] bg-white p-5 sm:p-6">
                  <h2 className="text-[11px] font-bold uppercase">Fulfillment &amp; customization</h2>
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {orderStatuses.slice(0, 4).map((status, index) => {
                      const currentIndex = orderStatuses.findIndex((item) => item.label.toLowerCase() === normalizeStatus(selectedOrder.status))
                      const isCurrent = currentIndex === index
                      const isComplete = currentIndex > index
                      return <div key={status.value} className={`rounded-md px-3 py-2 text-[10px] ${isCurrent ? "bg-[#d7f451] font-semibold text-[#26320b]" : isComplete ? "bg-[#e7f2ef] text-[#527068]" : "bg-[#f1f5f4] text-[#829198]"}`}><span className="mr-2 font-bold">{String(index + 1).padStart(2, "0")}</span>{status.label}</div>
                    })}
                    {normalizeStatus(selectedOrder.status) === "cancelled" && <div className="rounded-md bg-[#f9e6e6] px-3 py-2 text-[10px] font-semibold text-[#a54c4c]">Cancelled</div>}
                  </div>
                  <h3 className="mt-4 text-[11px] font-semibold">Production notes</h3>
                  <p className="mt-1 text-xs leading-5 text-[#829198]">{selectedOrder.productionNotes || "No production notes provided."}</p>
                </section>
              </div>

              <aside className="space-y-4">
                <section className="rounded-xl border border-[#dce5e4] bg-white p-5">
                  <h2 className="text-[11px] font-bold uppercase">Customer &amp; delivery</h2>
                  <p className="mt-4 text-sm font-semibold text-[#303b3c]">{selectedOrder.customerName || "Customer details needed"}</p>
                  <p className="mt-3 text-[10px] text-[#829198]">Delivery address</p>
                  <p className="mt-1 text-xs leading-5 text-[#303b3c]">{selectedOrder.deliveryAddress || "Address not provided"}</p>
                  <div className="mt-4 flex justify-between gap-3 border-t border-[#e3e9e8] pt-3 text-xs">
                    <span className="text-[#829198]">Delivery method</span><span className="text-right">{selectedOrder.deliveryMethod || "Standard delivery"}</span>
                  </div>
                  <div className="mt-4 border-t border-[#e3e9e8] pt-3">
                    <p className="text-[10px] text-[#829198]">GCash payment receipt</p>
                    {selectedOrder.receiptPublicId ? (
                      receiptDeliveryUrl ? (
                        <a href={receiptDeliveryUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex text-xs font-semibold text-[#008bab] hover:underline">Open secure receipt image ↗</a>
                      ) : (
                        <button type="button" onClick={handleLoadReceipt} disabled={isLoadingReceipt} className="mt-2 text-xs font-semibold text-[#008bab] hover:underline disabled:opacity-60">{isLoadingReceipt ? "Loading receipt..." : "View GCash receipt →"}</button>
                      )
                    ) : <p className="mt-1 text-xs text-[#829198]">No receipt uploaded.</p>}
                  </div>
                </section>
                <section className="rounded-xl border border-[#dce5e4] bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[11px] font-bold uppercase">Payment summary</h2>
                    <span className={`rounded-full px-3 py-1 text-[9px] font-bold uppercase ${selectedOrder.amountPaid !== null && selectedOrder.amountPaid >= selectedOrder.total + (selectedOrder.deliveryFee ?? 0) ? "bg-[#e9f2dd] text-[#47772b]" : "bg-[#fff1cf] text-[#927200]"}`}>{selectedOrder.amountPaid !== null && selectedOrder.amountPaid >= selectedOrder.total + (selectedOrder.deliveryFee ?? 0) ? "Paid" : selectedOrder.receiptPublicId ? "Proof pending" : "Unpaid"}</span>
                  </div>
                  <div className="mt-4 space-y-3 text-xs">
                    <div className="flex justify-between gap-4 text-[#748078]"><span>Subtotal ({selectedOrder.pieces} pcs)</span><span className="text-[#303b3c]">{formatCurrency(selectedOrder.total)}</span></div>
                    <div className="flex justify-between gap-4 text-[#748078]"><span>Delivery fee</span><span className="text-[#303b3c]">{formatCurrency(selectedOrder.deliveryFee ?? 0)}</span></div>
                    <div className="flex justify-between gap-4 border-t border-[#e3e9e8] pt-3 font-semibold"><span>Order total</span><span>{formatCurrency(selectedOrder.total + (selectedOrder.deliveryFee ?? 0))}</span></div>
                    <div className="flex justify-between gap-4 text-[#748078]"><span>Amount paid</span><span className="text-[#303b3c]">{formatCurrency(selectedOrder.amountPaid ?? 0)}</span></div>
                    <div className="flex justify-between gap-4 rounded bg-[#eef7f8] px-3 py-2.5 font-semibold text-[#008bab]"><span>Balance due</span><span>{formatCurrency(Math.max(0, selectedOrder.total + (selectedOrder.deliveryFee ?? 0) - (selectedOrder.amountPaid ?? 0)))}</span></div>
                  </div>
                </section>
              </aside>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#dce5e4] pt-4">
              <p className="text-xs text-[#748078]">Next step: review order details with the customer.</p>
              <div className="flex gap-3">
                <button type="button" onClick={() => openStatusDialog("cancelled")} disabled={normalizeStatus(selectedOrder.status) === "cancelled"} className="rounded-lg border border-[#d6e0e0] bg-white px-5 py-2.5 text-xs font-semibold text-[#34464c] hover:bg-[#f7f9f8] disabled:opacity-50">Cancel order</button>
                <button type="button" onClick={() => openStatusDialog()} className="rounded-lg bg-[#d7f451] px-5 py-2.5 text-xs font-bold text-[#26320b] hover:bg-[#c9eb3d]">Update status <span aria-hidden="true">⌄</span></button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <h1 className="text-[28px] font-bold uppercase tracking-tight sm:text-[32px]">Orders</h1>
              <p className="mt-2 text-sm text-[#829198]">Review new requests and keep every team order moving.</p>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-bold uppercase text-[#52636a]">
              <span className="mr-1">Sort by status:</span>
              {([
                ["all", "All orders"],
                ["delivered", "Delivered"],
                ["in_production", "In production"],
                ["cancelled", "Cancelled"],
              ] as const).map(([value, label]) => (
                <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value} className={`px-4 py-2.5 transition ${filter === value ? "bg-[#d7f451] text-[#26320b]" : "text-[#748078] hover:bg-white"}`}>{label}</button>
              ))}
            </div>

            {errorMessage && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{errorMessage}</p>}
            {successMessage && <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{successMessage}</p>}

            <section className="mt-5 overflow-hidden rounded-xl border border-[#dce5e4] bg-white" aria-label="Orders">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] border-collapse text-left">
                  <thead className="bg-[#0b3541] text-[10px] font-bold uppercase text-white">
                    <tr>
                      <th scope="col" className="px-5 py-4">Order / Product</th>
                      <th scope="col" className="px-5 py-4">Pieces</th>
                      <th scope="col" className="px-5 py-4">Customer</th>
                      <th scope="col" className="px-5 py-4">Delivery address</th>
                      <th scope="col" className="px-5 py-4">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7eceb]">
                    {filteredOrders.map((order, index) => (
                      <tr key={order.id} className={`text-xs ${index % 2 ? "bg-[#f7f9f9]" : "bg-white"}`}>
                        <td className="px-5 py-5">
                          <p className="font-semibold text-[#294a54]">{order.productName}</p>
                          <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[9px] font-bold uppercase ${getStatusStyle(order.status)}`}>{getStatusLabel(order.status)}</span>
                        </td>
                        <td className="px-5 py-5 font-semibold text-[#294a54]">{order.pieces}</td>
                        <td className="px-5 py-5 text-[#526d76]">{order.customerName || "Customer details needed"}</td>
                        <td className="max-w-[220px] px-5 py-5 text-[#829198]">{order.deliveryAddress || "Address not provided"}</td>
                        <td className="px-5 py-5">
                          <button type="button" onClick={() => { setSelectedOrderId(order.id); setReceiptDeliveryUrl(""); setErrorMessage(""); setSuccessMessage("") }} className="rounded-md bg-[#e6f4f7] px-4 py-2.5 font-semibold text-[#008bab] transition hover:bg-[#d5edf1]">View details <span aria-hidden="true">→</span></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {isLoadingOrders && <p className="px-6 py-8 text-center text-sm text-[#657d86]" role="status">Loading orders...</p>}
              {!isLoadingOrders && filteredOrders.length === 0 && !errorMessage && (
                <div className="px-6 py-12 text-center">
                  <h2 className="font-semibold text-[#294a54]">{orders.length ? "No orders in this status" : "No orders yet"}</h2>
                  <p className="mt-2 text-sm text-[#829198]">{orders.length ? "Choose another status filter to view orders." : "New customer requests will appear here when they are placed."}</p>
                </div>
              )}
              <div className="flex justify-between border-t border-[#e5ebeb] px-5 py-3 text-[10px] text-[#829198]">
                <span>Showing {filteredOrders.length} of {orders.length} orders</span><span>Live orders</span>
              </div>
            </section>

            <div className="mt-8 grid gap-4 sm:grid-cols-3">
              <article className="rounded-xl border border-[#dce5e4] bg-white p-5"><p className="text-xs text-[#829198]">Orders shown</p><p className="mt-2 text-2xl font-bold">{filteredOrders.length}</p><p className="mt-1 text-[10px] text-[#829198]">Requests in this view</p></article>
              <article className="rounded-xl border border-[#dce5e4] bg-white p-5"><p className="text-xs text-[#829198]">Ordered pieces</p><p className="mt-2 text-2xl font-bold">{shownPieces}</p><p className="mt-1 text-[10px] text-[#829198]">Across the selected view</p></article>
              <article className="rounded-xl border border-[#dce5e4] bg-white p-5"><p className="text-xs text-[#829198]">Next step</p><p className="mt-2 text-xl font-bold">{nextStep}</p><p className="mt-1 text-[10px] text-[#829198]">{nextStepDescription}</p></article>
            </div>

            <aside className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-xl bg-[#0b3541] px-5 py-5 text-xs text-white sm:px-7">
              <span className="font-bold uppercase text-[#d7f451]">Before production</span>
              <span><span className="mr-2 text-[#d7f451]">01</span>Confirm artwork &amp; roster</span>
              <span><span className="mr-2 text-[#d7f451]">02</span>Check sizes &amp; payment</span>
              <span><span className="mr-2 text-[#d7f451]">03</span>Agree delivery details</span>
            </aside>
          </>
        )}
      </section>

      {isStatusDialogOpen && selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#061f28]/50 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsStatusDialogOpen(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="status-dialog-heading" className="my-auto w-full max-w-[540px] rounded-xl bg-white p-6 shadow-2xl sm:p-7">
            <h2 id="status-dialog-heading" className="text-2xl font-bold text-[#12313b]">Update order status</h2>
            <p className="mt-2 text-xs text-[#829198]">Choose the status to apply to order #{formatOrderNumber(selectedOrder.id)}.</p>
            <div className="mt-5 space-y-2">
              {orderStatuses.map((status) => (
                <button key={status.value} type="button" onClick={() => setSelectedStatus(status.value)} aria-pressed={selectedStatus === status.value} className={`w-full rounded-lg border px-3 py-3 text-left text-xs font-semibold transition ${selectedStatus === status.value ? status.value === "cancelled" ? "border-[#efcccc] bg-[#faeeee] text-[#a54c4c]" : "border-[#cfe0e0] bg-[#f0f6f5] text-[#294a54]" : "border-[#dce5e4] bg-white text-[#526d76] hover:bg-[#f7f9f8]"}`}>{status.label}</button>
              ))}
            </div>
            <p className="mt-3 text-[10px] leading-5 text-[#829198]">Confirm artwork, payment and availability before moving an order into production.</p>
            <button type="button" onClick={handleUpdateStatus} disabled={!selectedStatus || isUpdatingStatus || selectedStatus === orderStatuses.find((item) => item.label.toLowerCase() === normalizeStatus(selectedOrder.status))?.value} className="mt-4 w-full rounded-lg bg-[#d7f451] px-4 py-3 text-xs font-bold text-[#26320b] transition hover:bg-[#c9eb3d] disabled:cursor-not-allowed disabled:opacity-60">{isUpdatingStatus ? "Updating..." : "Apply status"}</button>
            <button type="button" onClick={() => setIsStatusDialogOpen(false)} className="mt-2 w-full rounded-lg px-4 py-2 text-xs font-semibold text-[#526d76] hover:bg-[#f4f7f6]">Keep current status</button>
          </section>
        </div>
      )}
    </main>
  )
}
