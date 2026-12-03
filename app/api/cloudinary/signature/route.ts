import { createHash, randomUUID } from "node:crypto"
import { NextResponse } from "next/server"

const allowedFormats = "jpg,jpeg,png,webp"

interface FirebaseIdentityResponse {
  users?: Array<{
    localId?: string
    email?: string
  }>
}

interface FirestoreAdminResponse {
  fields?: {
    email?: { stringValue?: string }
    role?: { stringValue?: string }
  }
}

async function getFirebaseIdentity(idToken: string) {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY
  if (!apiKey) throw new Error("Firebase authentication is not configured on the server.")

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken }),
      cache: "no-store",
    },
  )

  if (!response.ok) return null
  const result = await response.json() as FirebaseIdentityResponse
  const identity = result.users?.[0]
  if (!identity?.localId || !identity.email) return null
  return { uid: identity.localId, email: identity.email }
}

async function isFirebaseAdmin(idToken: string, email: string) {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  if (!projectId) throw new Error("Firebase project is not configured on the server.")

  const response = await fetch(
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/admin/admin`,
    {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: "no-store",
    },
  )

  if (!response.ok) return false
  const result = await response.json() as FirestoreAdminResponse
  return result.fields?.email?.stringValue === email && result.fields?.role?.stringValue === "admin"
}

export async function POST(request: Request) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_API_SECRET

  if (!cloudName || !apiKey || !apiSecret) {
    return NextResponse.json(
      { error: "Cloudinary uploads are not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET." },
      { status: 503 },
    )
  }

  const authorization = request.headers.get("authorization")
  const idToken = authorization?.startsWith("Bearer ") ? authorization.slice(7) : ""
  if (!idToken) return NextResponse.json({ error: "Sign in before uploading a file." }, { status: 401 })

  let body: { purpose?: unknown; orderId?: unknown }
  try {
    body = await request.json() as { purpose?: unknown; orderId?: unknown }
  } catch {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 })
  }

  if (body.purpose !== "product" && body.purpose !== "receipt") {
    return NextResponse.json({ error: "Unsupported upload purpose." }, { status: 400 })
  }
  if (body.purpose === "receipt" && (typeof body.orderId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.orderId))) {
    return NextResponse.json({ error: "A valid order ID is required for receipt uploads." }, { status: 400 })
  }

  try {
    const identity = await getFirebaseIdentity(idToken)
    if (!identity) return NextResponse.json({ error: "Your sign-in has expired. Please sign in again." }, { status: 401 })

    if (body.purpose === "product" && !(await isFirebaseAdmin(idToken, identity.email))) {
      return NextResponse.json({ error: "Admin access is required to upload product images." }, { status: 403 })
    }

    const folder = body.purpose === "product"
      ? "finishline/products"
      : `finishline/receipts/${identity.uid}/${body.orderId as string}`
    const timestamp = Math.floor(Date.now() / 1000)
    const publicId = `${folder}/${randomUUID()}`
    const type = body.purpose === "receipt" ? "authenticated" : "upload"
    const params = {
      allowed_formats: allowedFormats,
      public_id: publicId,
      timestamp: String(timestamp),
      type,
      ...(type === "authenticated" ? { headers: "X-Robots-Tag: noindex" } : {}),
    }
    const signaturePayload = Object.entries(params)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => `${key}=${value}`)
      .join("&")
    const signature = createHash("sha1")
      .update(`${signaturePayload}${apiSecret}`)
      .digest("hex")

    return NextResponse.json({
      cloudName,
      apiKey,
      ...params,
      signature,
    })
  } catch (error) {
    console.error("Unable to create Cloudinary upload signature.", error)
    return NextResponse.json({ error: "Unable to authorize this upload right now." }, { status: 500 })
  }
}
