"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import type { User } from "firebase/auth"
import {
  addCatalogProduct,
  deleteCatalogProduct,
  isAdminUser,
  logoutUser,
  observeAuthState,
  observeProductCategories,
  observeProducts,
  PRODUCT_CATEGORIES,
  PRODUCT_SIZES,
  renameProductsCategory,
  saveProductCategories,
  updateCatalogProduct,
  type CatalogProduct,
  type NewCatalogProduct,
  type ProductStock,
} from "@/lib/firebase"
import { uploadCloudinaryImage } from "@/lib/cloudinary"

const emptyStock: ProductStock = { S: 0, M: 0, L: 0, XL: 0, "2XL": 0, "3XL": 0 }

function createEmptyProduct(): NewCatalogProduct {
  return {
    productName: "",
    category: "",
    imageUrl: "",
    price: 0,
    availability: "in_stock",
    description: "",
    stockBySize: { ...emptyStock },
  }
}

function normalizeCategory(category: string) {
  return category.trim().toLocaleLowerCase()
}

function mergeCategoryNames(...categoryLists: string[][]) {
  const categoriesByName = new Map<string, string>()
  for (const categoryList of categoryLists) {
    for (const category of categoryList) {
      const trimmedCategory = category.trim()
      const normalizedCategory = normalizeCategory(trimmedCategory)
      if (trimmedCategory && !categoriesByName.has(normalizedCategory)) {
        categoriesByName.set(normalizedCategory, trimmedCategory)
      }
    }
  }
  return Array.from(categoriesByName.values()).sort((first, second) => first.localeCompare(second))
}

function formatCurrency(price: number) {
  return new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
  }).format(price)
}

function getAdminErrorMessage(error: unknown, action: "check" | "read" | "write") {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? error.code
      : undefined

  if (code === "permission-denied") {
    if (action === "write") {
      return "Firestore denied writing products or categories. Publish the current firestore.rules and verify that /admin/admin has the signed-in email and role \"admin\"."
    }
    if (action === "read") {
      return "Firestore denied reading products or categories. Publish the current firestore.rules in the same Firebase project used by the app."
    }
    return "Firestore denied the admin check. Publish the current firestore.rules and verify that /admin/admin has the signed-in email and role \"admin\"."
  }

  return error instanceof Error ? error.message : "Unexpected Firebase error."
}

export default function AdminProductsPage() {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [categories, setCategories] = useState<string[]>([...PRODUCT_CATEGORIES])
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingProducts, setIsLoadingProducts] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [categoryError, setCategoryError] = useState("")
  const [successMessage, setSuccessMessage] = useState("")
  const [showAddProduct, setShowAddProduct] = useState(false)
  const [selectedProduct, setSelectedProduct] = useState<CatalogProduct | null>(null)
  const [editingProduct, setEditingProduct] = useState<CatalogProduct | null>(null)
  const [productToDelete, setProductToDelete] = useState<CatalogProduct | null>(null)
  const [filter, setFilter] = useState<"all" | "out_of_stock">("all")
  const [search, setSearch] = useState("")
  const [productForm, setProductForm] = useState<NewCatalogProduct>(createEmptyProduct)
  const [productImageFile, setProductImageFile] = useState<File | null>(null)
  const [productImagePreview, setProductImagePreview] = useState("")
  const [uploadedImageUrl, setUploadedImageUrl] = useState("")
  const [categoryName, setCategoryName] = useState("")
  const [editingCategory, setEditingCategory] = useState<string | null>(null)
  const [isSavingCategory, setIsSavingCategory] = useState(false)

  useEffect(() => {
    if (!productImageFile) {
      setProductImagePreview("")
      return
    }

    const previewUrl = URL.createObjectURL(productImageFile)
    setProductImagePreview(previewUrl)
    return () => URL.revokeObjectURL(previewUrl)
  }, [productImageFile])

  useEffect(() => {
    let active = true
    let unsubscribeProducts: (() => void) | undefined
    let unsubscribeCategories: (() => void) | undefined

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

        setIsLoadingProducts(true)
        unsubscribeProducts = observeProducts(
          (catalogProducts) => {
            setProducts(catalogProducts)
            setIsLoadingProducts(false)
            setErrorMessage("")
          },
          (error) => {
            setErrorMessage(getAdminErrorMessage(error, "read"))
            setIsLoadingProducts(false)
          },
        )
        unsubscribeCategories = observeProductCategories(
          (productCategories) => {
            setCategories(productCategories)
            setCategoryError("")
          },
          (error) => {
            setCategoryError(getAdminErrorMessage(error, "read"))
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
        (currentUser) => {
          void checkAccess(currentUser)
        },
        (error) => {
          setErrorMessage(error.message)
          setIsLoading(false)
        },
      )

      return () => {
        active = false
        unsubscribeAuth()
        unsubscribeProducts?.()
        unsubscribeCategories?.()
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to verify your sign-in.")
      setIsLoading(false)
      return () => {
        active = false
        unsubscribeProducts?.()
        unsubscribeCategories?.()
      }
    }
  }, [router])

  function openProductForm(product?: CatalogProduct) {
    setErrorMessage("")
    setEditingProduct(product ?? null)
    setProductForm(product
      ? {
          productName: product.productName,
          category: product.category,
          imageUrl: product.imageUrl,
          price: product.price,
          availability: product.availability,
          description: product.description,
          stockBySize: { ...product.stockBySize },
        }
      : createEmptyProduct())
    setProductImageFile(null)
    setUploadedImageUrl("")
    setShowAddProduct(true)
  }

  function closeProductForm() {
    if (isSaving) return
    setShowAddProduct(false)
    setEditingProduct(null)
    setProductForm(createEmptyProduct())
    setProductImageFile(null)
    setUploadedImageUrl("")
  }

  async function handleSaveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage("")
    setSuccessMessage("")

    const totalStock = PRODUCT_SIZES.reduce(
      (total, size) => total + productForm.stockBySize[size],
      0,
    )
    if (productForm.availability === "in_stock" && totalStock === 0) {
      setErrorMessage("Add stock for at least one size or set availability to out of stock.")
      return
    }
    if (!productForm.category.trim()) {
      setErrorMessage("Choose a product category.")
      return
    }
    if (!categoryNames.some((category) => normalizeCategory(category) === normalizeCategory(productForm.category))) {
      setErrorMessage("This category is no longer available. Choose an active category.")
      return
    }
    if (!editingProduct && !productImageFile) {
      setErrorMessage("Choose a product image to upload.")
      return
    }
    if (productImageFile && !user) {
      setErrorMessage("Sign in again before uploading a product image.")
      return
    }

    setIsSaving(true)
    try {
      let imageUrl = editingProduct?.imageUrl ?? ""
      if (productImageFile && user) {
        imageUrl = uploadedImageUrl || (await uploadCloudinaryImage(productImageFile, user, "product")).secureUrl
        setUploadedImageUrl(imageUrl)
      }
      const productData: NewCatalogProduct = {
        ...productForm,
        productName: productForm.productName.trim(),
        category: productForm.category.trim(),
        imageUrl,
        description: productForm.description.trim(),
      }

      if (editingProduct) {
        await updateCatalogProduct(editingProduct.id, productData)
      } else {
        await addCatalogProduct(productData)
      }

      setShowAddProduct(false)
      setEditingProduct(null)
      setProductForm(createEmptyProduct())
      setProductImageFile(null)
      setUploadedImageUrl("")
      setSuccessMessage(editingProduct ? "Product updated." : "Product added to the catalog.")
    } catch (error) {
      setErrorMessage(getAdminErrorMessage(error, "write"))
    } finally {
      setIsSaving(false)
    }
  }

  async function handleDeleteProduct() {
    if (!productToDelete) return
    setErrorMessage("")
    setIsDeleting(true)
    try {
      await deleteCatalogProduct(productToDelete.id)
      setSuccessMessage(`${productToDelete.productName} deleted from the catalog.`)
      setSelectedProduct((selected) => selected?.id === productToDelete.id ? null : selected)
      setProductToDelete(null)
    } catch (error) {
      setErrorMessage(getAdminErrorMessage(error, "write"))
    } finally {
      setIsDeleting(false)
    }
  }

  async function handleSaveCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage("")
    setSuccessMessage("")
    setCategoryError("")

    const trimmedName = categoryName.trim()
    if (!trimmedName || trimmedName.length > 50) {
      setErrorMessage("Enter a category name between 1 and 50 characters.")
      return
    }

    const duplicateCategory = categoryNames.find(
      (category) => normalizeCategory(category) === normalizeCategory(trimmedName),
    )
    if (duplicateCategory && (!editingCategory || normalizeCategory(duplicateCategory) !== normalizeCategory(editingCategory))) {
      setErrorMessage("A category with this name already exists.")
      return
    }

    setIsSavingCategory(true)
    try {
      const nextCategories = editingCategory
        ? categoryNames.map((category) =>
            normalizeCategory(category) === normalizeCategory(editingCategory) ? trimmedName : category,
          )
        : [...categoryNames, trimmedName]
      const normalizedNextCategories = mergeCategoryNames(nextCategories)

      if (editingCategory) {
        await renameProductsCategory(editingCategory, trimmedName)
      }
      await saveProductCategories(normalizedNextCategories)
      setCategories(normalizedNextCategories)
      setCategoryName("")
      setEditingCategory(null)
      setSuccessMessage(editingCategory ? "Category and assigned products updated." : "Category added.")
    } catch (error) {
      setErrorMessage(getAdminErrorMessage(error, "write"))
    } finally {
      setIsSavingCategory(false)
    }
  }

  async function handleDeleteCategory(categoryToDelete: string) {
      setErrorMessage("")
      setSuccessMessage("")
      setCategoryError("")

      if (isLoadingProducts) {
        setErrorMessage("Wait for the product catalog to finish loading before removing a category.")
        return
      }
      const assignedProducts = products.filter(
        (product) => normalizeCategory(product.category) === normalizeCategory(categoryToDelete),
      )
      if (assignedProducts.length > 0 && normalizeCategory(categoryToDelete) === "other") {
        setErrorMessage("Move products to another category before removing Other.")
        return
      }

      setIsSavingCategory(true)
      try {
        let nextCategories = categoryNames.filter(
          (category) => normalizeCategory(category) !== normalizeCategory(categoryToDelete),
        )
        if (assignedProducts.length > 0) {
          await renameProductsCategory(categoryToDelete, "Other")
          setProducts((currentProducts) => currentProducts.map((product) =>
            normalizeCategory(product.category) === normalizeCategory(categoryToDelete)
              ? { ...product, category: "Other" }
              : product,
          ))
          nextCategories = mergeCategoryNames(nextCategories, ["Other"])
        }
        await saveProductCategories(nextCategories)
        setCategories(nextCategories)
        if (editingCategory && normalizeCategory(editingCategory) === normalizeCategory(categoryToDelete)) {
          setEditingCategory(null)
          setCategoryName("")
        }
        setSuccessMessage(assignedProducts.length > 0
          ? `Category removed. ${assignedProducts.length} ${assignedProducts.length === 1 ? "product was" : "products were"} moved to Other.`
          : "Category removed.")
      } catch (error) {
        setErrorMessage(getAdminErrorMessage(error, "write"))
      } finally {
        setIsSavingCategory(false)
      }
  }

  async function handleLogout() {
    setIsLoggingOut(true)
    setErrorMessage("")
    try {
      await logoutUser()
      router.replace("/login")
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to log out. Please try again.")
    } finally {
      setIsLoggingOut(false)
    }
  }

  const totalStock = products.reduce((total, product) => total + product.totalStock, 0)
  const filteredProducts = products.filter((product) => {
    const matchesFilter = filter === "all" || product.totalStock === 0 || product.availability === "out_of_stock"
    const searchText = `${product.productName} ${product.sku} ${product.category}`.toLowerCase()
    return matchesFilter && searchText.includes(search.trim().toLowerCase())
  })
  const categoryNames = mergeCategoryNames(
    categories,
    products.map((product) => product.category),
  )

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f8f7] text-sm text-[#657d86]" aria-live="polite">
        Verifying admin access...
      </main>
    )
  }

  if (!user || errorMessage.startsWith("Firebase is not configured")) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f8f7] px-6 text-center">
        <div className="max-w-lg">
          <p role="alert" className="text-sm text-red-700">{errorMessage || "Please log in to continue."}</p>
          <a href="/shop" className="mt-5 inline-block text-sm font-semibold text-[#008bab] hover:underline">Return to shop</a>
        </div>
      </main>
    )
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#f4f8f7] px-6 text-center">
        <div className="max-w-lg">
          <h1 className="text-xl font-bold text-[#12313b]">Admin access required</h1>
          <p className="mt-3 text-sm leading-6 text-[#657d86]">
            Access requires the Firestore <code>admin/admin</code> document to contain this signed-in email and <code>role: &quot;admin&quot;</code>.
          </p>
          {errorMessage && <p role="alert" className="mt-4 text-sm text-red-700">{errorMessage}</p>}
          <button type="button" onClick={handleLogout} disabled={isLoggingOut} className="mt-5 rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34]">
            {isLoggingOut ? "Logging out..." : "Log out"}
          </button>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#f4f8f7] font-sans text-[#12313b]">
      <header className="border-b border-[#e5ebeb] bg-white">
        <div className="mx-auto flex min-h-[76px] max-w-[1440px] items-center justify-between gap-6 px-6 sm:px-10">
          <a href="/admin/products" className="flex items-center gap-3" aria-label="Finishline admin products">
            <img src="/finishlinelogo.png" alt="Finishline Sublimation" className="h-10 w-16 object-contain" />
            <span className="hidden text-lg font-black italic tracking-tight text-[#17262a] sm:inline">FINISHLINE</span>
            <span className="hidden border-l border-[#cbd8dc] pl-3 text-[10px] tracking-[0.35em] text-[#50636a] sm:inline">SUBLIMATION</span>
          </a>
          <nav className="hidden items-center gap-10 text-xs md:flex" aria-label="Admin navigation">
            <a href="/admin/products" aria-current="page" className="font-bold text-[#008bab]">Products</a>
            <a href="/admin/orders" className="text-[#829198] transition hover:text-[#008bab]">Orders</a>
            <a href="/admin/reports" className="text-[#829198] transition hover:text-[#008bab]">Reports</a>
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden max-w-[180px] truncate text-xs text-[#657d86] sm:inline">{user.email}</span>
            <button type="button" onClick={handleLogout} disabled={isLoggingOut} className="rounded-md px-3 py-2 text-xs font-bold text-[#008bab] transition hover:bg-[#eef8fa] disabled:opacity-60">
              {isLoggingOut ? "Logging out..." : "Log out"}
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-[1440px] px-6 py-9 sm:px-10">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div>
            <h1 className="text-[28px] font-bold uppercase tracking-tight text-[#12313b] sm:text-[32px]">Products</h1>
            <p className="mt-2 text-sm text-[#657d86]">Your product catalog, pricing and size availability in one place.</p>
          </div>
          <button type="button" onClick={() => openProductForm()} className="rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34] transition hover:bg-[#c9eb3d]">
            + Add product
          </button>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-[#52636a]">
            <span>Sort by status:</span>
            <button type="button" onClick={() => setFilter("all")} aria-pressed={filter === "all"} className={`px-5 py-2 ${filter === "all" ? "bg-[#d7f451] text-[#102d34]" : "bg-white text-[#52636a]"}`}>All</button>
            <button type="button" onClick={() => setFilter("out_of_stock")} aria-pressed={filter === "out_of_stock"} className={`px-5 py-2 ${filter === "out_of_stock" ? "bg-[#d7f451] text-[#102d34]" : "bg-white text-[#52636a]"}`}>Out of stock</button>
          </div>
          <label className="sr-only" htmlFor="product-search">Search products by name, SKU or category</label>
          <input id="product-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search products by name, SKU or category" className="h-10 w-full max-w-[360px] rounded-lg border border-[#d6e0e0] bg-white px-4 text-sm outline-none focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20" />
        </div>

        <details className="group mt-6 rounded-xl border border-[#d6e0e0] bg-white">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 sm:px-6 [&::-webkit-details-marker]:hidden">
            <div>
              <span className="block text-lg font-bold text-[#12313b]">Manage categories</span>
              <p className="mt-1 text-sm text-[#657d86]">{categoryNames.length} categories · shared with the customer shop</p>
            </div>
            <span aria-hidden="true" className="text-sm font-bold text-[#008bab] transition-transform group-open:rotate-180">⌄</span>
          </summary>

          <div className="border-t border-[#e5ebeb] p-5 sm:p-6">
            <p className="text-sm text-[#657d86]">Renaming also updates assigned products.</p>
            <form onSubmit={handleSaveCategory} className="mt-5 flex flex-col gap-3 sm:flex-row">
              <label htmlFor="category-name" className="sr-only">{editingCategory ? "Rename category" : "New category name"}</label>
              <input
                id="category-name"
                required
                maxLength={50}
                disabled={isSavingCategory}
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                placeholder={editingCategory ? "Enter the new category name" : "Add a category"}
                className="h-11 min-w-0 flex-1 rounded-lg border border-[#d6e0e0] px-3 text-sm outline-none focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20"
              />
              <button type="submit" disabled={isSavingCategory} className="rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34] hover:bg-[#c9eb3d] disabled:opacity-60">
                {isSavingCategory ? "Saving..." : editingCategory ? "Save category" : "Add category"}
              </button>
              {editingCategory && (
                <button
                  type="button"
                  disabled={isSavingCategory}
                  onClick={() => { setEditingCategory(null); setCategoryName("") }}
                  className="rounded-lg border border-[#d6e0e0] px-5 py-3 text-sm font-semibold text-[#34464c] hover:bg-[#f4f8f7] disabled:opacity-60"
                >
                  Cancel
                </button>
              )}
            </form>

            {categoryNames.length > 0 ? (
              <ul className="mt-5 divide-y divide-[#e5ebeb]">
                {categoryNames.map((category) => {
                  const productCount = products.filter(
                    (product) => normalizeCategory(product.category) === normalizeCategory(category),
                  ).length

                  return (
                    <li key={normalizeCategory(category)} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="text-sm font-semibold text-[#294a54]">{category}</p>
                        <p className="mt-1 text-xs text-[#829198]">
                          {productCount} {productCount === 1 ? "product" : "products"}
                          {productCount > 0
                            ? normalizeCategory(category) === "other"
                              ? " assigned; move them elsewhere before removing."
                              : " assigned; removal moves them to Other."
                            : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <button
                          type="button"
                          disabled={isSavingCategory}
                          onClick={() => { setErrorMessage(""); setEditingCategory(category); setCategoryName(category) }}
                          className="font-semibold text-[#008bab] hover:underline disabled:opacity-50"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={isSavingCategory || isLoadingProducts || (productCount > 0 && normalizeCategory(category) === "other")}
                          onClick={() => { void handleDeleteCategory(category) }}
                          className="font-semibold text-[#a54c4c] hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="mt-5 text-sm text-[#829198]">No categories yet. Add one before creating a product.</p>
            )}
          </div>
        </details>

        {errorMessage && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{errorMessage}</p>}
        {categoryError && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{categoryError}</p>}
        {successMessage && <p role="status" className="mt-4 rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">{successMessage}</p>}

        <section className="mt-4 overflow-hidden rounded-xl border border-[#d6e0e0] bg-white" aria-label="Product catalog">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] border-collapse text-left">
              <thead className="bg-[#0b3541] text-xs font-bold text-white">
                <tr>
                  <th scope="col" className="px-5 py-4">Product name</th>
                  <th scope="col" className="px-5 py-4">Category</th>
                  <th scope="col" className="px-5 py-4">Price</th>
                  <th scope="col" className="px-5 py-4">Quantity</th>
                  <th scope="col" className="px-5 py-4">Sizes available</th>
                  <th scope="col" className="px-5 py-4">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e1e8e8]">
                {filteredProducts.map((product) => (
                  <tr key={product.id} className="text-sm">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-4">
                        <img src={product.imageUrl} alt="" className="h-12 w-12 rounded-md bg-[#f0f3f2] object-cover" />
                        <div>
                          <p className="font-semibold text-[#294a54]">{product.productName}</p>
                          <p className="mt-1 text-xs text-[#829198]">{product.sku}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4"><span className="rounded-full bg-[#eef5f5] px-3 py-1 text-xs font-medium text-[#526d76]">{product.category}</span></td>
                    <td className="px-5 py-4 font-medium">{formatCurrency(product.price)}</td>
                    <td className="px-5 py-4">{product.totalStock}</td>
                    <td className="px-5 py-4 text-sm">{product.sizesAvailable.join(" | ") || "—"}</td>
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3 text-xs">
                        <button type="button" onClick={() => setSelectedProduct(product)} className="font-semibold text-[#008bab] hover:underline">Details</button>
                        <button type="button" onClick={() => openProductForm(product)} className="font-semibold text-[#526d76] hover:underline">Edit</button>
                        <button type="button" onClick={() => { setErrorMessage(""); setProductToDelete(product) }} className="font-semibold text-[#a54c4c] hover:underline">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isLoadingProducts && <p className="px-6 py-8 text-center text-sm text-[#657d86]" role="status">Loading products...</p>}
          {!isLoadingProducts && filteredProducts.length === 0 && !errorMessage && (
            <div className="px-6 py-10 text-center">
              <p className="font-semibold text-[#294a54]">{products.length === 0 ? "Your catalog is empty" : "No products match this filter"}</p>
              <p className="mt-2 text-sm text-[#829198]">{products.length === 0 ? "Add a product to make it available in the customer shop." : "Try another status or search term."}</p>
            </div>
          )}

          <div className="flex justify-between border-t border-[#e5ebeb] px-5 py-3 text-xs text-[#829198]">
            <span>Showing {filteredProducts.length} of {products.length} products</span>
            <span>Live catalog</span>
          </div>
        </section>

        <div className="mt-8 grid gap-5 sm:grid-cols-3">
          <div className="rounded-xl bg-[#edf4f2] p-6"><p className="text-sm text-[#829198]">Catalog products</p><p className="mt-2 text-3xl font-bold">{products.length}</p><p className="mt-2 text-xs text-[#829198]">Available in your catalog</p></div>
          <div className="rounded-xl bg-[#edf4f2] p-6"><p className="text-sm text-[#829198]">Total stock</p><p className="mt-2 text-3xl font-bold">{totalStock} pcs</p><p className="mt-2 text-xs text-[#829198]">Across all products</p></div>
          <div className="rounded-xl bg-[#edf4f2] p-6"><p className="text-sm text-[#829198]">Size range</p><p className="mt-2 text-3xl font-bold">S–3XL</p><p className="mt-2 text-xs text-[#829198]">6 sizes per product</p></div>
        </div>

        <aside className="mt-8 rounded-xl bg-[#0b3541] p-6 text-white sm:p-8">
          <p className="text-xs font-bold uppercase text-[#d7f451]">Keep the team game-ready</p>
          <h2 className="mt-3 text-xl font-bold">A complete listing makes ordering easier.</h2>
          <p className="mt-3 text-sm leading-6 text-[#c2d4d9]">Upload a clear product image, confirm the price, and keep stock by size up to date.</p>
          <p className="mt-2 text-sm text-[#c2d4d9]">Products added here will appear in the customer shop automatically.</p>
        </aside>
      </section>

      {showAddProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#061f28]/50 p-4" role="presentation">
          <section role="dialog" aria-modal="true" aria-labelledby="add-product-heading" className="my-auto w-full max-w-[900px] overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#e5ebeb] px-6 py-5 sm:px-8">
              <div>
                <h2 id="add-product-heading" className="text-2xl font-bold uppercase text-[#12313b]">{editingProduct ? "Edit product" : "Add product"}</h2>
                <p className="mt-1 text-sm text-[#829198]">{editingProduct ? "Update product details, category, pricing or stock." : "Add a new product to your catalog."}</p>
              </div>
              <button type="button" onClick={closeProductForm} aria-label="Close dialog" className="rounded-lg bg-[#f4f6f5] px-3 py-2 text-lg text-[#52636a] hover:bg-[#e9eeee]">×</button>
            </div>

            <form onSubmit={handleSaveProduct}>
              <div className="grid gap-7 px-6 py-6 sm:grid-cols-[230px_minmax(0,1fr)] sm:px-8">
                <div>
                  <label htmlFor="product-image-file" className="text-xs font-bold uppercase text-[#52636a]">Product image {editingProduct ? "(optional)" : "*"}</label>
                  <input id="product-image-file" type="file" accept="image/jpeg,image/png,image/webp" required={!editingProduct} onChange={(event) => { setProductImageFile(event.target.files?.[0] ?? null); setUploadedImageUrl("") }} className="mt-2 block w-full rounded-lg border border-[#d6e0e0] bg-white px-3 py-2 text-xs file:mr-3 file:rounded-md file:border-0 file:bg-[#e6f4f7] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#087e9d]" />
                  {productImagePreview || editingProduct?.imageUrl ? (
                    <img src={productImagePreview || editingProduct?.imageUrl} alt="Product preview" className="mt-4 h-48 w-full rounded-lg bg-[#f0f3f2] object-cover" />
                  ) : (
                    <div className="mt-4 flex h-48 items-center justify-center rounded-lg bg-[#f0f3f2] text-sm text-[#829198]">Image preview</div>
                  )}
                  <p className="mt-3 text-xs leading-5 text-[#829198]">{editingProduct ? "Choose a new JPG, PNG or WebP image to replace the current one." : "Upload a JPG, PNG or WebP image up to 10 MB. Images are stored in Cloudinary."}</p>
                </div>

                <div className="space-y-5">
                  <div>
                    <label htmlFor="product-name" className="text-xs font-bold text-[#52636a]">Product name *</label>
                    <input id="product-name" required maxLength={100} value={productForm.productName} onChange={(event) => setProductForm({ ...productForm, productName: event.target.value })} placeholder="e.g. Customized Pickleball Jersey" className="mt-2 h-11 w-full rounded-lg border border-[#d6e0e0] px-3 text-sm outline-none focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20" />
                  </div>

                  <div>
                    <label htmlFor="product-category" className="text-xs font-bold text-[#52636a]">Category *</label>
                    <select id="product-category" required value={productForm.category} onChange={(event) => setProductForm({ ...productForm, category: event.target.value })} className="mt-2 h-11 w-full rounded-lg border border-[#d6e0e0] bg-white px-3 text-sm outline-none focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20">
                      <option value="" disabled>Select a category</option>
                      {productForm.category && !categoryNames.includes(productForm.category) && (
                        <option value={productForm.category}>{productForm.category}</option>
                      )}
                      {categoryNames.map((category) => <option key={normalizeCategory(category)} value={category}>{category}</option>)}
                    </select>
                    <p className="mt-1 text-[10px] text-[#829198]">Add or edit categories above. Categories assigned to products cannot be removed.</p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="product-price" className="text-xs font-bold text-[#52636a]">Price per piece (PHP) *</label>
                      <input id="product-price" type="number" min="0.01" step="0.01" required value={productForm.price || ""} onChange={(event) => setProductForm({ ...productForm, price: Number(event.target.value) })} placeholder="450.00" className="mt-2 h-11 w-full rounded-lg border border-[#d6e0e0] px-3 text-sm outline-none focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20" />
                    </div>
                    <div>
                      <label htmlFor="product-availability" className="text-xs font-bold text-[#52636a]">Availability *</label>
                      <select id="product-availability" value={productForm.availability} onChange={(event) => setProductForm({ ...productForm, availability: event.target.value === "out_of_stock" ? "out_of_stock" : "in_stock" })} className="mt-2 h-11 w-full rounded-lg border border-[#d6e0e0] bg-white px-3 text-sm outline-none focus:border-[#008bab]">
                        <option value="in_stock">In stock</option>
                        <option value="out_of_stock">Out of stock</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="product-description" className="text-xs font-bold text-[#52636a]">Description</label>
                    <textarea id="product-description" rows={3} maxLength={500} value={productForm.description} onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} placeholder="Describe the jersey and customization options." className="mt-2 w-full resize-y rounded-lg border border-[#d6e0e0] px-3 py-2 text-sm outline-none focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20" />
                  </div>

                  <fieldset>
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <legend className="text-xs font-bold uppercase text-[#52636a]">Stock by size</legend>
                      <span className="text-xs font-bold text-[#008bab]">Total: {PRODUCT_SIZES.reduce((total, size) => total + productForm.stockBySize[size], 0)} pcs</span>
                    </div>
                    <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
                      {PRODUCT_SIZES.map((size) => (
                        <label key={size} className="text-xs text-[#829198]">
                          {size}
                          <input type="number" min="0" step="1" value={productForm.stockBySize[size]} onChange={(event) => setProductForm({ ...productForm, stockBySize: { ...productForm.stockBySize, [size]: Number(event.target.value) } })} className="mt-1 h-10 w-full rounded-lg border border-[#d6e0e0] px-2 text-sm text-[#12313b] outline-none focus:border-[#008bab]" />
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-[#829198]">{editingProduct ? `SKU: ${editingProduct.sku}` : "SKU is assigned automatically when the product is saved."}</p>
                  </fieldset>
                </div>
              </div>

              {errorMessage && <p role="alert" className="mx-6 mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 sm:mx-8">{errorMessage}</p>}
              <div className="flex justify-end gap-3 border-t border-[#e5ebeb] px-6 py-4 sm:px-8">
                <button type="button" onClick={closeProductForm} disabled={isSaving} className="rounded-lg border border-[#d6e0e0] px-5 py-3 text-sm font-semibold text-[#34464c] hover:bg-[#f4f8f7] disabled:opacity-50">Cancel</button>
                <button type="submit" disabled={isSaving} className="rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34] hover:bg-[#c9eb3d] disabled:cursor-not-allowed disabled:opacity-60">
                  {isSaving ? productImageFile ? "Uploading image & saving..." : "Saving product..." : editingProduct ? "Save changes" : "Add product"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#061f28]/50 p-4" role="presentation" onClick={() => setSelectedProduct(null)}>
          <section role="dialog" aria-modal="true" aria-labelledby="product-details-heading" onClick={(event) => event.stopPropagation()} className="w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="product-details-heading" className="text-xl font-bold text-[#12313b]">{selectedProduct.productName}</h2>
                <p className="mt-1 text-xs text-[#829198]">{selectedProduct.sku}</p>
              </div>
              <button type="button" onClick={() => setSelectedProduct(null)} aria-label="Close details" className="rounded-lg bg-[#f4f6f5] px-3 py-2 text-lg">×</button>
            </div>
            <img src={selectedProduct.imageUrl} alt={selectedProduct.productName} className="mt-5 max-h-64 w-full rounded-lg bg-[#f0f3f2] object-contain" />
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-[#008bab]">{selectedProduct.category}</p>
            <p className="mt-4 text-lg font-bold text-[#557d26]">{formatCurrency(selectedProduct.price)} per piece</p>
            <p className="mt-2 text-sm leading-6 text-[#657d86]">{selectedProduct.description || "No description provided."}</p>
            <p className="mt-4 text-sm text-[#52636a]">Availability: {selectedProduct.availability === "in_stock" ? "In stock" : "Out of stock"}</p>
            <p className="mt-2 text-sm text-[#52636a]">Stock: {PRODUCT_SIZES.map((size) => `${size}: ${selectedProduct.stockBySize[size]}`).join(" · ")}</p>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => { const product = selectedProduct; setSelectedProduct(null); openProductForm(product) }} className="flex-1 rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34] hover:bg-[#c9eb3d]">Edit product</button>
              <button type="button" onClick={() => { setProductToDelete(selectedProduct); setSelectedProduct(null) }} className="rounded-lg border border-[#efcccc] px-5 py-3 text-sm font-semibold text-[#a54c4c] hover:bg-[#faeeee]">Delete</button>
            </div>
          </section>
        </div>
      )}

      {productToDelete && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#061f28]/60 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !isDeleting) setProductToDelete(null) }}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="delete-product-heading" className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <h2 id="delete-product-heading" className="text-xl font-bold text-[#12313b]">Delete product?</h2>
            <p className="mt-3 text-sm leading-6 text-[#657d86]">Remove <strong>{productToDelete.productName}</strong> from the catalog? Existing orders will remain unchanged.</p>
            {errorMessage && <p role="alert" className="mt-4 text-sm text-red-700">{errorMessage}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => setProductToDelete(null)} disabled={isDeleting} className="rounded-lg border border-[#d6e0e0] px-4 py-2.5 text-sm font-semibold text-[#34464c] disabled:opacity-50">Keep product</button>
              <button type="button" onClick={() => void handleDeleteProduct()} disabled={isDeleting} className="rounded-lg bg-[#b84242] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">{isDeleting ? "Deleting..." : "Delete product"}</button>
            </div>
          </section>
        </div>
      )}
    </main>
  )
}
