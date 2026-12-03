import { getApp, getApps, initializeApp } from "firebase/app"
import {
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth"
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore"

function getFirebaseServices() {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  }

  if (Object.values(config).some((value) => !value)) {
    throw new Error("Firebase is not configured. Add your Firebase settings to .env.local.")
  }

  const app = getApps().length ? getApp() : initializeApp(config)
  return { auth: getAuth(app), db: getFirestore(app) }
}

export async function registerUser(name: string, email: string, password: string) {
  const { auth, db } = getFirebaseServices()
  const credential = await createUserWithEmailAndPassword(auth, email, password)

  const profileWrite = setDoc(doc(db, "users", credential.user.uid), {
    uid: credential.user.uid,
    name,
    email: credential.user.email,
    createdAt: serverTimestamp(),
  })

  return { profileWrite }
}

export async function loginUser(email: string, password: string) {
  const { auth } = getFirebaseServices()
  await signInWithEmailAndPassword(auth, email, password)
}

export function observeAuthState(onChange: (user: User | null) => void, onError: (error: Error) => void) {
  const { auth } = getFirebaseServices()
  return onAuthStateChanged(auth, onChange, onError)
}

export async function logoutUser() {
  const { auth } = getFirebaseServices()
  await signOut(auth)
}

export const PRODUCT_SIZES = ["S", "M", "L", "XL", "2XL", "3XL"] as const
export const PRODUCT_CATEGORIES = ["Jersey", "Shirt", "Shorts", "Cap", "Hoodie", "Accessories", "Other"] as const
const PRODUCT_CATEGORIES_DOCUMENT = ["settings", "productCategories"] as const

export type ProductSize = (typeof PRODUCT_SIZES)[number]
export type ProductAvailability = "in_stock" | "out_of_stock"

export interface ProductStock {
  S: number
  M: number
  L: number
  XL: number
  "2XL": number
  "3XL": number
}

export interface CatalogProduct {
  id: string
  sku: string
  productName: string
  category: string
  imageUrl: string
  price: number
  availability: ProductAvailability
  description: string
  stockBySize: ProductStock
  totalStock: number
  sizesAvailable: ProductSize[]
}

export interface NewCatalogProduct {
  productName: string
  category: string
  imageUrl: string
  price: number
  availability: ProductAvailability
  description: string
  stockBySize: ProductStock
}

export function observeProductCategories(
  onCategories: (categories: string[]) => void,
  onError: (error: Error) => void,
) {
  const { db } = getFirebaseServices()

  return onSnapshot(
    doc(db, ...PRODUCT_CATEGORIES_DOCUMENT),
    (snapshot) => {
      if (!snapshot.exists()) {
        onCategories([...PRODUCT_CATEGORIES])
        return
      }

      const categories = snapshot.data().categories
      if (
        !Array.isArray(categories) ||
        categories.some((category) =>
          typeof category !== "string" || category.trim().length === 0 || category.trim().length > 50,
        )
      ) {
        onError(new Error("The product category list has invalid data."))
        return
      }

      onCategories(categories.map((category: string) => category.trim()))
    },
    onError,
  )
}

export async function saveProductCategories(categories: string[]) {
  const normalizedCategories = categories.map((category) => category.trim())
  const uniqueNames = new Set(normalizedCategories.map((category) => category.toLocaleLowerCase()))
  if (
    normalizedCategories.some((category) => category.length === 0 || category.length > 50) ||
    uniqueNames.size !== normalizedCategories.length
  ) {
    throw new Error("Categories must be unique and between 1 and 50 characters.")
  }

  const { db } = getFirebaseServices()
  await setDoc(doc(db, ...PRODUCT_CATEGORIES_DOCUMENT), {
    categories: normalizedCategories,
    updatedAt: serverTimestamp(),
  })
}

export async function renameProductsCategory(previousName: string, nextName: string) {
  const { db } = getFirebaseServices()
  const productsSnapshot = await getDocs(collection(db, "products"))
  const normalizedPreviousName = previousName.trim().toLocaleLowerCase()
  const matchingProducts = productsSnapshot.docs.filter((product) => {
    const category = product.data().category
    return typeof category === "string" && category.trim().toLocaleLowerCase() === normalizedPreviousName
  })

  for (let index = 0; index < matchingProducts.length; index += 450) {
    const batch = writeBatch(db)
    for (const product of matchingProducts.slice(index, index + 450)) {
      batch.update(product.ref, { category: nextName.trim(), updatedAt: serverTimestamp() })
    }
    await batch.commit()
  }
}

export async function isAdminUser(email: string) {
  const { db } = getFirebaseServices()
  try {
    const adminDocument = await getDoc(doc(db, "admin", "admin"))
    if (!adminDocument.exists()) return false

    const data = adminDocument.data()
    return data.email === email && data.role === "admin"
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "permission-denied"
    ) {
      return false
    }

    throw error
  }
}

function parseCatalogProduct(id: string, data: Record<string, unknown>): CatalogProduct {
  const stock = data.stockBySize
  const category = data.category === undefined ? "Jersey" : data.category
  if (
    typeof data.sku !== "string" ||
    typeof data.productName !== "string" ||
    typeof category !== "string" ||
    category.trim().length === 0 ||
    category.length > 50 ||
    typeof data.imageUrl !== "string" ||
    typeof data.price !== "number" ||
    !Number.isFinite(data.price) ||
    data.price < 0 ||
    (data.availability !== "in_stock" && data.availability !== "out_of_stock") ||
    typeof data.description !== "string" ||
    !isRecord(stock)
  ) {
    throw new Error(`Product ${id} has invalid or incomplete data.`)
  }

  const stockBySize: ProductStock = { S: 0, M: 0, L: 0, XL: 0, "2XL": 0, "3XL": 0 }
  for (const size of PRODUCT_SIZES) {
    const quantity = stock[size]
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0) {
      throw new Error(`Product ${id} has invalid stock for size ${size}.`)
    }
    stockBySize[size] = quantity
  }

  return {
    id,
    sku: data.sku,
    productName: data.productName,
    category: category.trim(),
    imageUrl: data.imageUrl,
    price: data.price,
    availability: data.availability,
    description: data.description,
    stockBySize,
    totalStock: PRODUCT_SIZES.reduce((total, size) => total + stockBySize[size], 0),
    sizesAvailable: PRODUCT_SIZES.filter((size) => stockBySize[size] > 0),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function observeProducts(
  onProducts: (products: CatalogProduct[]) => void,
  onError: (error: Error) => void,
) {
  const { db } = getFirebaseServices()

  return onSnapshot(
    collection(db, "products"),
    (snapshot) => {
      try {
        onProducts(snapshot.docs.map((product) => parseCatalogProduct(product.id, product.data())))
      } catch (error) {
        onError(error instanceof Error ? error : new Error("Unable to read product data."))
      }
    },
    onError,
  )
}

export async function addCatalogProduct(product: NewCatalogProduct) {
  const { db } = getFirebaseServices()
  const productDocument = doc(collection(db, "products"))
  const totalStock = PRODUCT_SIZES.reduce((total, size) => total + product.stockBySize[size], 0)

  await setDoc(productDocument, {
    ...product,
    category: product.category.trim(),
    sku: `FIN-${productDocument.id.toUpperCase()}`,
    totalStock,
    sizesAvailable: PRODUCT_SIZES.filter((size) => product.stockBySize[size] > 0),
    createdAt: serverTimestamp(),
  })
}

export async function updateCatalogProduct(productId: string, product: NewCatalogProduct) {
  const { db } = getFirebaseServices()
  const totalStock = PRODUCT_SIZES.reduce((total, size) => total + product.stockBySize[size], 0)

  await updateDoc(doc(db, "products", productId), {
    ...product,
    category: product.category.trim(),
    totalStock,
    sizesAvailable: PRODUCT_SIZES.filter((size) => product.stockBySize[size] > 0),
    updatedAt: serverTimestamp(),
  })
}

export async function deleteCatalogProduct(productId: string) {
  const { db } = getFirebaseServices()
  await deleteDoc(doc(db, "products", productId))
}

export interface CustomerOrder {
  id: string
  productName: string
  pieces: number
  total: number
  estimatedDelivery: string | null
  status: string
  details: string | null
  receiptUrl: string | null
  receiptPublicId: string | null
}

export interface CustomerOrderSubmission {
  productId: string
  productName: string
  imageUrl: string
  sku: string
  unitPrice: number
  pieces: number
  total: number
  deliveryFee: number
  customerName: string
  deliveryAddress: string
  deliveryMethod: string
  details: string
  productionNotes: string
  sizeBreakdown: ProductStock
  receiptPublicId: string
  receiptVersion: number
  receiptFormat: string
}

export function createCustomerOrderId() {
  const { db } = getFirebaseServices()
  return doc(collection(db, "orders")).id
}

export async function submitCustomerOrder(
  orderId: string,
  userId: string,
  order: CustomerOrderSubmission,
) {
  const { db } = getFirebaseServices()
  await setDoc(doc(db, "orders", orderId), {
    ...order,
    userId,
    receiptVersion: order.receiptVersion,
    receiptFormat: order.receiptFormat,
    status: "new_order",
    estimatedDelivery: null,
    amountPaid: 0,
    paymentStatus: "receipt_submitted",
    proofStatus: "awaiting approval",
    placedAt: serverTimestamp(),
  })
}

export type AdminOrderStatus = "new_order" | "in_production" | "in_transit" | "delivered" | "cancelled"

export interface AdminOrder extends CustomerOrder {
  customerName: string | null
  deliveryAddress: string | null
  deliveryMethod: string | null
  unitPrice: number | null
  deliveryFee: number | null
  amountPaid: number | null
  refundAmount: number | null
  paymentStatus: string | null
  proofStatus: string | null
  receiptUrl: string | null
  receiptPublicId: string | null
  receiptVersion: number | null
  receiptFormat: string | null
  productionNotes: string | null
  imageUrl: string | null
  sku: string | null
  color: string | null
  sizeBreakdown: Record<string, number>
  placedAt: string | null
}

function parseAdminOrder(id: string, data: Record<string, unknown>): AdminOrder {
  if (
    typeof data.userId !== "string" ||
    typeof data.productName !== "string" ||
    typeof data.pieces !== "number" ||
    !Number.isInteger(data.pieces) ||
    data.pieces < 1 ||
    typeof data.total !== "number" ||
    !Number.isFinite(data.total) ||
    data.total < 0 ||
    typeof data.status !== "string"
  ) {
    throw new Error(`Order ${id} has invalid or incomplete data.`)
  }

  const optionalString = (field: string) => {
    const value = data[field]
    if (value !== undefined && value !== null && typeof value !== "string") {
      throw new Error(`Order ${id} has invalid ${field} data.`)
    }
    return typeof value === "string" ? value : null
  }
  const optionalNumber = (field: string) => {
    const value = data[field]
    if (value !== undefined && value !== null && (typeof value !== "number" || !Number.isFinite(value))) {
      throw new Error(`Order ${id} has invalid ${field} data.`)
    }
    return typeof value === "number" ? value : null
  }

  const rawSizes = data.sizeBreakdown
  const sizeBreakdown: Record<string, number> = {}
  if (rawSizes !== undefined && rawSizes !== null) {
    if (!isRecord(rawSizes)) throw new Error(`Order ${id} has invalid size breakdown data.`)
    for (const [size, quantity] of Object.entries(rawSizes)) {
      if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0) {
        throw new Error(`Order ${id} has invalid quantity for size ${size}.`)
      }
      sizeBreakdown[size] = quantity
    }
  }

  const rawPlacedAt = data.placedAt ?? data.createdAt
  let placedAt: string | null = null
  if (typeof rawPlacedAt === "string") {
    placedAt = rawPlacedAt
  } else if (isRecord(rawPlacedAt) && typeof rawPlacedAt.toDate === "function") {
    const date = rawPlacedAt.toDate()
    if (date instanceof Date && !Number.isNaN(date.getTime())) placedAt = date.toISOString()
  } else if (rawPlacedAt instanceof Date && !Number.isNaN(rawPlacedAt.getTime())) {
    placedAt = rawPlacedAt.toISOString()
  }

  return {
    id,
    productName: data.productName,
    pieces: data.pieces,
    total: data.total,
    estimatedDelivery: optionalString("estimatedDelivery"),
    status: data.status,
    details: optionalString("details"),
    customerName: optionalString("customerName"),
    deliveryAddress: optionalString("deliveryAddress"),
    deliveryMethod: optionalString("deliveryMethod"),
    unitPrice: optionalNumber("unitPrice"),
    deliveryFee: optionalNumber("deliveryFee"),
    amountPaid: optionalNumber("amountPaid"),
    refundAmount: optionalNumber("refundAmount"),
    paymentStatus: optionalString("paymentStatus"),
    proofStatus: optionalString("proofStatus"),
    receiptUrl: optionalString("receiptUrl"),
    receiptPublicId: optionalString("receiptPublicId"),
    receiptFormat: optionalString("receiptFormat"),
    receiptVersion: optionalNumber("receiptVersion"),
    productionNotes: optionalString("productionNotes"),
    imageUrl: optionalString("imageUrl"),
    sku: optionalString("sku"),
    color: optionalString("color"),
    sizeBreakdown,
    placedAt,
  }
}

export function observeAdminOrders(
  onOrders: (orders: AdminOrder[]) => void,
  onError: (error: Error) => void,
) {
  const { db } = getFirebaseServices()

  return onSnapshot(
    collection(db, "orders"),
    (snapshot) => {
      try {
        onOrders(snapshot.docs.map((orderDocument) => parseAdminOrder(orderDocument.id, orderDocument.data())))
      } catch (error) {
        onError(error instanceof Error ? error : new Error("Unable to read order data."))
      }
    },
    onError,
  )
}

export async function updateAdminOrderStatus(orderId: string, status: AdminOrderStatus) {
  const { db } = getFirebaseServices()
  await updateDoc(doc(db, "orders", orderId), { status })
}

export function observeUserOrders(
  userId: string,
  onOrders: (orders: CustomerOrder[]) => void,
  onError: (error: Error) => void,
) {
  const { db } = getFirebaseServices()
  const userOrders = query(collection(db, "orders"), where("userId", "==", userId))

  return onSnapshot(
    userOrders,
    (snapshot) => {
      try {
        const orders = snapshot.docs.map((orderDocument) => {
          const data = orderDocument.data()
          if (
            data.userId !== userId ||
            typeof data.productName !== "string" ||
            typeof data.pieces !== "number" ||
            !Number.isInteger(data.pieces) ||
            data.pieces < 1 ||
            typeof data.total !== "number" ||
            !Number.isFinite(data.total) ||
            data.total < 0 ||
            typeof data.status !== "string" ||
            (data.estimatedDelivery !== undefined &&
              data.estimatedDelivery !== null &&
              typeof data.estimatedDelivery !== "string") ||
            (data.details !== undefined &&
              data.details !== null &&
              typeof data.details !== "string") ||
            (data.receiptUrl !== undefined &&
              data.receiptUrl !== null &&
              typeof data.receiptUrl !== "string") ||
            (data.receiptPublicId !== undefined &&
              data.receiptPublicId !== null &&
              typeof data.receiptPublicId !== "string")
          ) {
            throw new Error(`Order ${orderDocument.id} has invalid or incomplete data.`)
          }

          return {
            id: orderDocument.id,
            productName: data.productName,
            pieces: data.pieces,
            total: data.total,
            estimatedDelivery: data.estimatedDelivery ?? null,
            status: data.status,
            details: data.details ?? null,
            receiptUrl: data.receiptUrl ?? null,
            receiptPublicId: data.receiptPublicId ?? null,
          }
        })

        onOrders(orders)
      } catch (error) {
        onError(error instanceof Error ? error : new Error("Unable to read order data."))
      }
    },
    onError,
  )
}
