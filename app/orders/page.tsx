"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import type { User } from "firebase/auth"
import { logoutUser, observeAuthState, observeUserOrders, type CustomerOrder } from "@/lib/firebase"
import { getCloudinaryReceiptUrl } from "@/lib/cloudinary"

function FinishlineMark() {
  return (
    <img
      src="/finishlinelogo.png"
      alt="Finishline Sublimation, since 2018"
      className="h-10 w-16 object-contain"
    />
  )
}

function formatCurrency(total: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(total)
}

function formatStatus(status: string) {
  return status
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function statusStyle(status: string) {
  switch (status.toLowerCase()) {
    case "awaiting review":
    case "pending":
      return "bg-[#fff4cf] text-[#927200]"
    case "in transit":
    case "shipped":
      return "bg-[#dff3ea] text-[#217654]"
    case "cancelled":
      return "bg-[#f9e6e6] text-[#a54c4c]"
    case "in production":
    case "processing":
      return "bg-[#dff3f7] text-[#087e9d]"
    case "delivered":
      return "bg-[#e6f4dd] text-[#47772b]"
    default:
      return "bg-[#edf0f1] text-[#52636a]"
  }
}

export default function OrdersPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [orders, setOrders] = useState<CustomerOrder[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [receiptLink, setReceiptLink] = useState<{ orderId: string; url: string } | null>(null)
  const [loadingReceiptId, setLoadingReceiptId] = useState("")

  useEffect(() => {
    let unsubscribeOrders: (() => void) | undefined

    try {
      const unsubscribeAuth = observeAuthState(
        (currentUser) => {
          if (!currentUser) {
            router.replace("/login")
            return
          }

          setUser(currentUser)
          try {
            unsubscribeOrders?.()
            unsubscribeOrders = observeUserOrders(
              currentUser.uid,
              (userOrders) => {
                setOrders(userOrders)
                setIsLoading(false)
                setErrorMessage("")
              },
              (error) => {
                setErrorMessage(error.message)
                setIsLoading(false)
              },
            )
          } catch (error) {
            setErrorMessage(error instanceof Error ? error.message : "Unable to load your orders.")
            setIsLoading(false)
          }
        },
        (error) => {
          setErrorMessage(error.message)
          setIsLoading(false)
        },
      )

      return () => {
        unsubscribeAuth()
        unsubscribeOrders?.()
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to verify your sign-in.")
      setIsLoading(false)
    }
  }, [router])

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

  async function handleViewReceipt(orderId: string) {
    if (!user) return
    setLoadingReceiptId(orderId)
    setErrorMessage("")
    try {
      const url = await getCloudinaryReceiptUrl(orderId, user)
      setReceiptLink({ orderId, url })
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to load the GCash receipt.")
    } finally {
      setLoadingReceiptId("")
    }
  }

  if (isLoading && !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f8f7] text-sm text-[#657d86]" aria-live="polite">
        Checking your account...
      </main>
    )
  }

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f8f7] px-6 text-center text-sm text-red-700" role="alert">
        {errorMessage || "Please log in to view your orders."}
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#f4f8f7] font-sans text-[#12313b]">
      <div className="bg-[#1d2021] px-4 py-2 text-center text-[10px] font-semibold uppercase tracking-[0.12em] text-[#00d9ee]">
        Built for your team. Made to stand out.
      </div>

      <header className="border-b border-[#e5ebeb] bg-white">
        <div className="mx-auto flex min-h-[76px] max-w-[1440px] items-center justify-between gap-6 px-6 sm:px-10">
          <a href="/shop" className="flex items-center gap-3" aria-label="Finishline home">
            <FinishlineMark />
            <span className="hidden text-lg font-black italic tracking-tight text-[#17262a] sm:inline">FINISHLINE</span>
            <span className="hidden border-l border-[#cbd8dc] pl-3 text-[10px] tracking-[0.35em] text-[#50636a] sm:inline">SUBLIMATION</span>
          </a>

          <nav className="hidden items-center gap-10 text-xs md:flex" aria-label="Main navigation">
            <a href="/shop" className="text-[#34464c] transition hover:text-[#008bab]">Shop jerseys</a>
            <a href="/orders" aria-current="page" className="font-bold text-[#008bab]">My orders</a>
            <a href="/shop#about" className="text-[#34464c] transition hover:text-[#008bab]">About us</a>
          </nav>

          <div className="flex items-center gap-3">
            <span className="hidden max-w-[180px] truncate text-xs text-[#657d86] sm:inline">{user.email}</span>
            <button type="button" onClick={handleLogout} disabled={isLoggingOut} className="rounded-md px-3 py-2 text-xs font-bold text-[#008bab] transition hover:bg-[#eef8fa] disabled:opacity-60">
              {isLoggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </div>
      </header>

      <section className="min-h-[calc(100vh-118px)] px-6 py-10 sm:px-10 sm:py-14">
        <div className="mx-auto max-w-[1440px]">
          <h1 className="text-[28px] font-bold uppercase tracking-tight text-[#12313b] sm:text-[32px]">My orders</h1>
          <p className="mt-2 text-sm text-[#657d86]">Your team&apos;s journey, from first request to game day.</p>

          {errorMessage && <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{errorMessage}</p>}

          <div className="mt-10 overflow-hidden rounded-xl border border-[#d6e0e0] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left">
                <thead className="bg-[#0b3541] text-[11px] font-bold uppercase tracking-wide text-white">
                  <tr>
                    <th scope="col" className="px-5 py-4">Product</th>
                    <th scope="col" className="px-5 py-4">Pieces</th>
                    <th scope="col" className="px-5 py-4">Order total</th>
                    <th scope="col" className="px-5 py-4">Est. delivery</th>
                    <th scope="col" className="px-5 py-4">GCash receipt</th>
                    <th scope="col" className="px-5 py-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e1e8e8]">
                  {orders.map((order) => (
                    <tr key={order.id} className="text-sm">
                      <td className="px-5 py-5">
                        <p className="font-semibold text-[#294a54]">{order.productName}</p>
                        <p className="mt-1 text-xs text-[#829198]">{order.details || `Order #${order.id.slice(0, 8)}`}</p>
                      </td>
                      <td className="px-5 py-5 font-medium text-[#526d76]">{order.pieces}</td>
                      <td className="px-5 py-5 font-semibold text-[#294a54]">{formatCurrency(order.total)}</td>
                      <td className="px-5 py-5 text-[#829198]">{order.estimatedDelivery || "To be confirmed"}</td>
                      <td className="px-5 py-5 text-xs">
                        {order.receiptPublicId ? (
                          receiptLink?.orderId === order.id ? (
                            <a href={receiptLink.url} target="_blank" rel="noreferrer" className="font-semibold text-[#008bab] hover:underline">View receipt ↗</a>
                          ) : (
                            <button type="button" onClick={() => void handleViewReceipt(order.id)} disabled={loadingReceiptId === order.id} className="font-semibold text-[#008bab] hover:underline disabled:opacity-60">
                              {loadingReceiptId === order.id ? "Loading..." : "Receipt submitted · view"}
                            </button>
                          )
                        ) : <span className="text-[#829198]">Not submitted</span>}
                      </td>
                      <td className="px-5 py-5">
                        <span className={`inline-flex min-w-32 justify-center rounded-full px-3 py-2 text-xs font-semibold ${statusStyle(formatStatus(order.status))}`}>
                          {formatStatus(order.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {isLoading && (
              <div className="px-6 py-12 text-center text-sm text-[#657d86]" role="status" aria-live="polite">
                Loading your orders...
              </div>
            )}

            {!isLoading && !errorMessage && orders.length === 0 && (
              <div className="px-6 py-14 text-center">
                <h2 className="text-lg font-bold text-[#294a54]">No orders yet</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#829198]">
                  When you place an order, its progress and delivery details will appear here.
                </p>
              </div>
            )}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-5 rounded-xl bg-[#e5f0ed] px-6 py-5 sm:px-8">
            <div>
              <h2 className="font-bold text-[#294a54]">Every detail matters.</h2>
              <p className="mt-1 text-sm text-[#657d86]">Artwork, delivery timing and payment details are confirmed before production.</p>
            </div>
            <a href="/shop" className="rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34] transition hover:bg-[#c9eb3d]">
              Continue shopping <span aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </section>
    </main>
  )
}
