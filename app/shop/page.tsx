"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import type { User } from "firebase/auth"
import {
  createCustomerOrderId,
  logoutUser,
  observeAuthState,
  observeProductCategories,
  observeProducts,
  PRODUCT_CATEGORIES,
  PRODUCT_SIZES,
  submitCustomerOrder,
  type CatalogProduct,
  type ProductStock,
} from "@/lib/firebase"
import { uploadCloudinaryImage, type CloudinaryUploadResult } from "@/lib/cloudinary"

const emptySizeBreakdown: ProductStock = { S: 0, M: 0, L: 0, XL: 0, "2XL": 0, "3XL": 0 }
const DELIVERY_FEE = 150

function normalizeCategory(category: string) {
  return category.trim().toLocaleLowerCase()
}

function FinishlineMark() {
  return (
    <img
      src="/finishlinelogo.png"
      alt="Finishline Sublimation, since 2018"
      className="h-10 w-16 object-contain"
    />
  )
}

function formatCurrency(price: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(price)
}

export default function ShopPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [categories, setCategories] = useState<string[]>([...PRODUCT_CATEGORIES])
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingProducts, setIsLoadingProducts] = useState(true)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [productError, setProductError] = useState("")
  const [categoryError, setCategoryError] = useState("")
  const [selectedProduct, setSelectedProduct] = useState<CatalogProduct | null>(null)
  const [sizeBreakdown, setSizeBreakdown] = useState<ProductStock>({ ...emptySizeBreakdown })
  const [customerName, setCustomerName] = useState("")
  const [deliveryAddress, setDeliveryAddress] = useState("")
  const [productionNotes, setProductionNotes] = useState("")
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [receiptPreview, setReceiptPreview] = useState("")
  const [uploadedReceipt, setUploadedReceipt] = useState<CloudinaryUploadResult | null>(null)
  const [pendingOrderId, setPendingOrderId] = useState<string | null>(null)
  const [checkoutError, setCheckoutError] = useState("")
  const [copiedGcashField, setCopiedGcashField] = useState<"name" | "number" | null>(null)
  const [gcashCopyError, setGcashCopyError] = useState("")
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false)

  useEffect(() => {
    if (!receiptFile) {
      setReceiptPreview("")
      return
    }

    const previewUrl = URL.createObjectURL(receiptFile)
    setReceiptPreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [receiptFile])

  useEffect(() => {
    let unsubscribeProducts: (() => void) | undefined
    let unsubscribeCategories: (() => void) | undefined

    try {
      const unsubscribeAuth = observeAuthState(
        (currentUser) => {
          setUser(currentUser)
          setIsLoading(false)
          try {
            unsubscribeProducts?.()
            unsubscribeProducts = observeProducts(
              (catalogProducts) => {
                setProducts(catalogProducts)
                setIsLoadingProducts(false)
                setProductError("")
              },
              (error) => {
                setProductError(error.message)
                setIsLoadingProducts(false)
              },
            )
            unsubscribeCategories?.()
            unsubscribeCategories = observeProductCategories(
              (productCategories) => {
                setCategories(productCategories)
                setCategoryError("")
              },
              (error) => {
                setCategoryError(error.message)
              },
            )
          } catch (error) {
            setProductError(error instanceof Error ? error.message : "Unable to load products.")
            setIsLoadingProducts(false)
          }
        },
        (error) => {
          setErrorMessage(error.message)
          setIsLoading(false)
        },
      )
      return () => {
        unsubscribeAuth()
        unsubscribeProducts?.()
        unsubscribeCategories?.()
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

  function openCheckout(product: CatalogProduct) {
    setSelectedProduct(product)
    setCopiedGcashField(null)
    setGcashCopyError("")
    setSizeBreakdown({ ...emptySizeBreakdown })
    setCustomerName("")
    setDeliveryAddress("")
    setProductionNotes("")
    setReceiptFile(null)
    setUploadedReceipt(null)
    setPendingOrderId(null)
    setCheckoutError("")
  }

  function closeCheckout() {
    if (isSubmittingOrder) return
    setSelectedProduct(null)
    setCopiedGcashField(null)
    setGcashCopyError("")
    setReceiptFile(null)
    setUploadedReceipt(null)
    setPendingOrderId(null)
    setCheckoutError("")
  }

  async function copyGcashDetail(value: string, field: "name" | "number") {
    setGcashCopyError("")
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard access is unavailable. Please copy the payment details manually.")
      }
      await navigator.clipboard.writeText(value)
      setCopiedGcashField(field)
    } catch (error) {
      setCopiedGcashField(null)
      setGcashCopyError(error instanceof Error ? error.message : "Unable to copy the payment detail.")
    }
  }

  async function handleSubmitOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCheckoutError("")

    if (!selectedProduct || !user) {
      setCheckoutError("Sign in again before placing your order.")
      return
    }
    if (!receiptFile && !uploadedReceipt) {
      setCheckoutError("Upload your GCash receipt to submit the order.")
      return
    }

    const pieces = PRODUCT_SIZES.reduce((sum, size) => sum + sizeBreakdown[size], 0)
    if (pieces < 1) {
      setCheckoutError("Choose at least one size and quantity.")
      return
    }

    setIsSubmittingOrder(true)
    try {
      const orderId = pendingOrderId ?? createCustomerOrderId()
      if (!pendingOrderId) setPendingOrderId(orderId)
      let receipt = uploadedReceipt
      if (!receipt) {
        if (!receiptFile) throw new Error("Choose your GCash receipt image.")
        receipt = await uploadCloudinaryImage(receiptFile, user, "receipt", orderId)
        setUploadedReceipt(receipt)
      }

      await submitCustomerOrder(orderId, user.uid, {
        productId: selectedProduct.id,
        productName: selectedProduct.productName,
        imageUrl: selectedProduct.imageUrl,
        sku: selectedProduct.sku,
        unitPrice: selectedProduct.price,
        pieces,
        total: selectedProduct.price * pieces,
        deliveryFee: DELIVERY_FEE,
        customerName: customerName.trim(),
        deliveryAddress: deliveryAddress.trim(),
        deliveryMethod: "Standard delivery",
        details: selectedProduct.description,
        productionNotes: productionNotes.trim(),
        sizeBreakdown,
        receiptPublicId: receipt.publicId,
        receiptVersion: receipt.version,
        receiptFormat: receipt.format,
      })

      closeCheckout()
      router.push("/orders")
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined
      setCheckoutError(
        code === "permission-denied"
          ? "The order could not be submitted. Please refresh the catalog and try again, or contact the team."
          : error instanceof Error ? error.message : "Unable to submit your order. Please try again.",
      )
    } finally {
      setIsSubmittingOrder(false)
    }
  }

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f8f7] text-sm text-[#657d86]" aria-live="polite">
        Checking your account...
      </main>
    )
  }

  const availableProducts = products.filter(
    (product) => product.availability === "in_stock" && product.totalStock > 0,
  )
  const shopCategories = [
    ...categories,
    ...products
      .map((product) => product.category.trim())
      .filter((category) => category && !categories.some(
        (defaultCategory) => normalizeCategory(defaultCategory) === normalizeCategory(category),
      ))
      .filter((category, index, allCategories) => allCategories.findIndex(
        (candidate) => normalizeCategory(candidate) === normalizeCategory(category),
      ) === index)
      .sort((first, second) => first.localeCompare(second)),
  ]
  const visibleProducts = selectedCategory
    ? availableProducts.filter((product) => normalizeCategory(product.category) === normalizeCategory(selectedCategory))
    : availableProducts
  const selectedPieces = PRODUCT_SIZES.reduce((sum, size) => sum + sizeBreakdown[size], 0)
  const selectedTotal = (selectedProduct?.price ?? 0) * selectedPieces
  const gcashAccountName = process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NAME
  const gcashAccountNumber = process.env.NEXT_PUBLIC_GCASH_ACCOUNT_NUMBER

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
            <a href="/shop" className="font-bold text-[#008bab]">Shop jerseys</a>
            <a href="/orders" className="text-[#34464c] transition hover:text-[#008bab]">My orders</a>
            <a href="/about" className="text-[#34464c] transition hover:text-[#008bab]">About us</a>
          </nav>

          <div className="flex items-center gap-3">
            {user ? (
              <>
                <span className="hidden max-w-[180px] truncate text-xs text-[#657d86] sm:inline">{user.email}</span>
                <button type="button" onClick={handleLogout} disabled={isLoggingOut} className="rounded-md px-3 py-2 text-xs font-bold text-[#008bab] transition hover:bg-[#eef8fa] disabled:opacity-60">
                  {isLoggingOut ? "Logging out..." : "Log out"}
                </button>
              </>
            ) : (
              <>
                <a href="/login" className="rounded-md px-3 py-2 text-xs font-bold text-[#008bab] transition hover:bg-[#eef8fa]">Log in</a>
                <a href="/signup" className="rounded-md bg-[#d7f451] px-3 py-2 text-xs font-bold text-[#102d34] transition hover:bg-[#c9eb3d]">Create account</a>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="min-h-[calc(100vh-118px)] bg-[radial-gradient(ellipse_at_55%_50%,#08b7f2_0%,#087ead_36%,#063342_75%,#061f28_100%)] px-4 py-8 text-white sm:px-10 sm:py-14">
        <div className="mx-auto max-w-[1440px]">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#d7f451]">Customer store</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Available jerseys</h1>
              <p className="mt-2 text-sm text-[#c2d4d9]">Find a look that brings your team together.</p>
            </div>
            <span className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-[#d7f451]">
              {availableProducts.length} {availableProducts.length === 1 ? "design" : "designs"} available
            </span>
          </div>

          <div className="grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
            <aside>
              <div className="rounded-xl bg-white p-4 text-[#12313b] shadow-lg lg:hidden">
                <label htmlFor="mobile-category" className="mb-2 block text-xs font-bold uppercase tracking-wide">Shop by category</label>
                <select
                  id="mobile-category"
                  value={selectedCategory ?? ""}
                  onChange={(event) => setSelectedCategory(event.target.value || null)}
                  className="h-11 w-full rounded-lg border border-[#d6e0e0] bg-white px-3 text-sm font-semibold text-[#12313b] outline-none focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20"
                >
                  <option value="">All products ({availableProducts.length})</option>
                  {shopCategories.map((category) => {
                    const count = availableProducts.filter(
                      (product) => normalizeCategory(product.category) === normalizeCategory(category),
                    ).length
                    return <option key={normalizeCategory(category)} value={category}>{category} ({count})</option>
                  })}
                </select>
              </div>
              <nav aria-label="Shop by category" className="hidden overflow-hidden rounded-xl bg-white py-4 text-[#12313b] shadow-lg lg:block">
                <h2 className="px-5 pb-3 text-xs font-bold uppercase tracking-wide">Shop by category</h2>
                <button
                  type="button"
                  aria-pressed={selectedCategory === null}
                  onClick={() => setSelectedCategory(null)}
                  className={`flex w-full items-center justify-between px-5 py-2 text-left text-sm font-bold uppercase transition ${selectedCategory === null ? "bg-[#d7f451] text-[#102d34]" : "text-[#008bab] hover:bg-[#f1f7f6]"}`}
                >
                  <span>All products</span>
                  <span className="ml-3 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0b3541] px-1 text-[10px] text-white">{availableProducts.length}</span>
                </button>
                {shopCategories.map((category) => {
                  const count = availableProducts.filter(
                    (product) => normalizeCategory(product.category) === normalizeCategory(category),
                  ).length
                  const isSelected = selectedCategory !== null && normalizeCategory(selectedCategory) === normalizeCategory(category)

                  return (
                    <button
                      key={normalizeCategory(category)}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedCategory(isSelected ? null : category)}
                      className={`flex w-full items-center justify-between px-5 py-2 text-left text-sm font-bold uppercase transition ${isSelected ? "bg-[#d7f451] text-[#102d34]" : "text-[#008bab] hover:bg-[#f1f7f6]"}`}
                    >
                      <span>{category}</span>
                      <span className="ml-3 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0b3541] px-1 text-[10px] text-white">{count}</span>
                    </button>
                  )
                })}
              </nav>
            </aside>

            <section aria-labelledby="catalog-heading" className="flex min-h-[420px] flex-col rounded-xl bg-[#f7faf9] p-4 text-[#12313b] shadow-lg sm:p-8">
              <div className="flex items-center justify-between border-b border-[#e5ebeb] pb-4">
                <h2 id="catalog-heading" className="text-lg font-bold">{selectedCategory ?? "Shop jerseys"}</h2>
                <span className="text-xs text-[#657d86]">{visibleProducts.length} available</span>
              </div>

              {productError && <p role="alert" className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{productError}</p>}
              {categoryError && <p role="alert" className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800">{categoryError}</p>}
              {isLoadingProducts ? (
                <div
                  className="grid flex-1 grid-cols-2 gap-3 pt-4 sm:gap-5 sm:pt-6 xl:grid-cols-3"
                  role="status"
                  aria-label="Loading products"
                >
                  {Array.from({ length: 6 }, (_, index) => (
                    <article
                      key={index}
                      aria-hidden="true"
                      className="overflow-hidden rounded-lg border border-[#e1e8e8] bg-white"
                    >
                      <div className="h-36 bg-[#e5eeee] motion-safe:animate-pulse sm:h-52" />
                      <div className="space-y-3 p-3 sm:p-4">
                        <div className="h-3 w-1/3 rounded bg-[#e5eeee] motion-safe:animate-pulse" />
                        <div className="h-5 w-3/4 rounded bg-[#e5eeee] motion-safe:animate-pulse" />
                        <div className="h-6 w-1/2 rounded bg-[#e5eeee] motion-safe:animate-pulse" />
                        <div className="h-4 w-full rounded bg-[#e5eeee] motion-safe:animate-pulse" />
                        <div className="h-4 w-2/3 rounded bg-[#e5eeee] motion-safe:animate-pulse" />
                        <div className="mt-4 h-10 w-full rounded-lg bg-[#e5eeee] motion-safe:animate-pulse" />
                      </div>
                    </article>
                  ))}
                </div>
              ) : visibleProducts.length > 0 ? (
                <div className="grid flex-1 grid-cols-2 gap-3 pt-4 sm:gap-5 sm:pt-6 xl:grid-cols-3">
                  {visibleProducts.map((product) => (
                    <article key={product.id} className="overflow-hidden rounded-lg border border-[#e1e8e8] bg-white">
                      <img src={product.imageUrl} alt={product.productName} loading="lazy" className="h-36 w-full bg-[#f0f3f2] object-cover sm:h-52" />
                      <div className="p-3 sm:p-4">
                        <p className="text-[9px] font-bold uppercase tracking-wide text-[#008bab] sm:text-[10px]">{product.category}</p>
                        <h3 className="text-sm font-semibold text-[#294a54] sm:text-base">{product.productName}</h3>
                        <p className="mt-1 text-base font-bold text-[#557d26] sm:text-lg">{formatCurrency(product.price)}</p>
                        <p className="mt-2 line-clamp-2 text-sm text-[#657d86]">{product.description}</p>
                        <p className="mt-3 text-[10px] text-[#829198] sm:text-xs">Sizes: {product.sizesAvailable.join(" · ") || "Contact us"}</p>
                        <button type="button" onClick={() => user ? openCheckout(product) : router.push("/login?next=shop")} className="mt-4 w-full rounded-lg bg-[#d7f451] px-2 py-2 text-xs font-bold text-[#102d34] transition hover:bg-[#c9eb3d] sm:px-4 sm:py-2.5 sm:text-sm">
                          {user ? "Order this jersey" : "Log in to order"}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center px-4 py-12 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#e6f7fa] text-3xl text-[#008bab]" aria-hidden="true">✦</div>
                  <h3 className="mt-5 text-xl font-bold">{selectedCategory ? `No ${selectedCategory} products yet` : "The collection is on its way"}</h3>
                  <p className="mt-2 max-w-md text-sm leading-6 text-[#657d86]">
                    {selectedCategory
                      ? "There are no available products in this category yet. Browse all products or check back later."
                      : "There are no products to display yet. New products will appear here once they&apos;re added to the catalog."}
                  </p>
                </div>
              )}
            </section>
          </div>

          {errorMessage && <p role="alert" className="mt-5 text-sm text-red-100">{errorMessage}</p>}
          <footer id="about" className="mt-10 flex flex-wrap justify-between gap-3 text-xs text-[#c2d4d9]">
            <p>FINISHLINE SUBLIMATION &nbsp;·&nbsp; Not just a jersey. Your identity.</p>
            <p>Custom team apparel made for the way you play.</p>
          </footer>
        </div>
      </section>

      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#061f28]/65 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeCheckout() }}>
          <section role="dialog" aria-modal="true" aria-labelledby="checkout-heading" className="my-auto w-full max-w-[760px] overflow-hidden rounded-xl bg-white text-[#12313b] shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#e5ebeb] px-5 py-4 sm:px-7">
              <div>
                <h2 id="checkout-heading" className="text-xl font-bold">Order {selectedProduct.productName}</h2>
                <p className="mt-1 text-xs text-[#829198]">Choose quantities, delivery details and upload your GCash receipt.</p>
              </div>
              <button type="button" onClick={closeCheckout} disabled={isSubmittingOrder} aria-label="Close order form" className="rounded-lg bg-[#f4f6f5] px-3 py-2 text-lg text-[#52636a] disabled:opacity-50">×</button>
            </div>

            <form onSubmit={handleSubmitOrder}>
              <div className="grid gap-6 px-5 py-5 sm:grid-cols-[minmax(0,1.15fr)_minmax(250px,0.85fr)] sm:px-7">
                <div className="space-y-5">
                  <div>
                    <h3 className="text-xs font-bold uppercase text-[#52636a]">Quantity by size</h3>
                    <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-6">
                      {PRODUCT_SIZES.map((size) => (
                        <label key={size} className="text-xs text-[#829198]">
                          {size}<span className="block text-[9px]">Stock {selectedProduct.stockBySize[size]}</span>
                          <input
                            type="number"
                            min="0"
                            max={selectedProduct.stockBySize[size]}
                            step="1"
                            value={sizeBreakdown[size]}
                            onChange={(event) => {
                              const quantity = Number(event.target.value)
                              setSizeBreakdown({ ...sizeBreakdown, [size]: Number.isInteger(quantity) ? Math.min(selectedProduct.stockBySize[size], Math.max(0, quantity)) : 0 })
                            }}
                            className="mt-1 h-10 w-full rounded-lg border border-[#d6e0e0] px-2 text-sm text-[#12313b] outline-none focus:border-[#008bab]"
                          />
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-[#657d86]">Total pieces: <strong>{selectedPieces}</strong></p>
                  </div>

                  <div>
                    <label htmlFor="buyer-name" className="text-xs font-bold text-[#52636a]">Customer name *</label>
                    <input id="buyer-name" required maxLength={100} value={customerName} onChange={(event) => setCustomerName(event.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#d6e0e0] px-3 text-sm outline-none focus:border-[#008bab]" />
                  </div>
                  <div>
                    <label htmlFor="buyer-address" className="text-xs font-bold text-[#52636a]">Delivery address *</label>
                    <textarea id="buyer-address" required maxLength={500} rows={2} value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} className="mt-1 w-full resize-y rounded-lg border border-[#d6e0e0] px-3 py-2 text-sm outline-none focus:border-[#008bab]" />
                  </div>
                  <div>
                    <label htmlFor="production-notes" className="text-xs font-bold text-[#52636a]">Team names, player names or production notes</label>
                    <textarea id="production-notes" maxLength={1000} rows={2} value={productionNotes} onChange={(event) => setProductionNotes(event.target.value)} className="mt-1 w-full resize-y rounded-lg border border-[#d6e0e0] px-3 py-2 text-sm outline-none focus:border-[#008bab]" />
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-lg bg-[#eef5f5] p-4">
                    <h3 className="text-xs font-bold uppercase text-[#294a54]">GCash payment</h3>
                    {gcashAccountName && gcashAccountNumber ? (
                      <div className="mt-3 space-y-3 text-xs leading-5 text-[#526d76]">
                        <div className="flex items-center justify-between gap-3">
                          <p className="min-w-0 break-words">Account name: <strong className="text-[#294a54]">{gcashAccountName}</strong></p>
                          <button
                            type="button"
                            onClick={() => { void copyGcashDetail(gcashAccountName, "name") }}
                            aria-label="Copy GCash account name"
                            className="shrink-0 rounded-md border border-[#cbd8dc] bg-white px-3 py-1.5 font-semibold text-[#008bab] transition hover:bg-[#f1f7f6]"
                          >
                            {copiedGcashField === "name" ? "Copied" : "Copy"}
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-3">
                          <p className="min-w-0 break-all">GCash number: <strong className="text-[#294a54]">{gcashAccountNumber}</strong></p>
                          <button
                            type="button"
                            onClick={() => { void copyGcashDetail(gcashAccountNumber, "number") }}
                            aria-label="Copy GCash number"
                            className="shrink-0 rounded-md border border-[#cbd8dc] bg-white px-3 py-1.5 font-semibold text-[#008bab] transition hover:bg-[#f1f7f6]"
                          >
                            {copiedGcashField === "number" ? "Copied" : "Copy"}
                          </button>
                        </div>
                        {copiedGcashField && (
                          <p role="status" className="text-xs font-medium text-green-700">
                            {copiedGcashField === "name" ? "Account name" : "GCash number"} copied to clipboard.
                          </p>
                        )}
                        {gcashCopyError && <p role="alert" className="text-xs text-red-700">{gcashCopyError}</p>}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs leading-5 text-[#657d86]">Confirm the Finishline GCash payment details with the team before sending payment.</p>
                    )}
                    <p className="mt-3 text-[10px] leading-5 text-[#657d86]">Upload a clear screenshot or photo of the completed payment. The team will verify it before production.</p>
                  </div>

                  <div>
                    <label htmlFor="gcash-receipt" className="text-xs font-bold text-[#52636a]">GCash receipt image *</label>
                    <input id="gcash-receipt" type="file" accept="image/jpeg,image/png,image/webp" required={!uploadedReceipt} onChange={(event) => { setReceiptFile(event.target.files?.[0] ?? null); setUploadedReceipt(null) }} className="mt-2 block w-full rounded-lg border border-[#d6e0e0] bg-white px-3 py-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-[#e6f4f7] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#087e9d]" />
                    {receiptPreview && <img src={receiptPreview} alt="GCash receipt preview" className="mt-3 max-h-40 w-full rounded-lg border border-[#e1e8e8] bg-[#f4f7f6] object-contain" />}
                    {uploadedReceipt && <p role="status" className="mt-2 text-xs font-medium text-green-700">Receipt uploaded securely and ready to submit.</p>}
                    <p className="mt-2 text-[10px] text-[#829198]">JPG, PNG or WebP · up to 10 MB</p>
                  </div>

                  <div className="rounded-lg border border-[#e1e8e8] p-4 text-xs">
                    <div className="flex justify-between gap-4 text-[#748078]"><span>{selectedPieces} pieces × {formatCurrency(selectedProduct.price)}</span><span>{formatCurrency(selectedTotal)}</span></div>
                    <div className="mt-2 flex justify-between gap-4 text-[#748078]"><span>Standard delivery</span><span>{formatCurrency(DELIVERY_FEE)}</span></div>
                    <div className="mt-3 flex justify-between gap-4 border-t border-[#e6ebe9] pt-3 font-bold"><span>Order total</span><span>{formatCurrency(selectedTotal + DELIVERY_FEE)}</span></div>
                  </div>
                </div>
              </div>

              {checkoutError && <p role="alert" className="mx-5 mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:mx-7">{checkoutError}</p>}
              <div className="flex flex-wrap justify-end gap-3 border-t border-[#e5ebeb] px-5 py-4 sm:px-7">
                <button type="button" onClick={closeCheckout} disabled={isSubmittingOrder} className="rounded-lg border border-[#d6e0e0] px-5 py-3 text-sm font-semibold text-[#34464c] hover:bg-[#f4f8f7] disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={isSubmittingOrder || selectedPieces === 0} className="rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34] hover:bg-[#c9eb3d] disabled:cursor-not-allowed disabled:opacity-60">
                  {isSubmittingOrder ? "Uploading receipt & placing order..." : "Submit order"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}
