import { v2 as cloudinary } from "cloudinary"
import { NextResponse } from "next/server"

interface FirebaseIdentityResponse {
  users?: Array<{
    localId?: string
    email?: string
  }>
}

interface FirestoreOrderResponse {
  fields?: {
    userId?: { stringValue?: string }
    receiptPublicId?: { stringValue?: string }
    receiptVersion?: { integerValue?: string }
    receiptFormat?: { stringValue?: string }
  }
}

export async function POST(request: Request) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME
  const apiKey = process.env.CLOUDINARY_API_KEY
  const apiSecret = process.env.CLOUDINARY_API_SECRET
  const firebaseApiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID

  if (!cloudName || !apiKey || !apiSecret || !firebaseApiKey || !projectId) {
    return NextResponse.json({ error: "Cloudinary receipt access is not configured on the server." }, { status: 503 })
  }

  const authorization = request.headers.get("authorization")
  const idToken = authorization?.startsWith("Bearer ") ? authorization.slice(7) : ""
  if (!idToken) return NextResponse.json({ error: "Sign in to view this receipt." }, { status: 401 })

  let body: { orderId?: unknown }
  try {
    body = await request.json() as { orderId?: unknown }
  } catch {
    return NextResponse.json({ error: "Invalid receipt request." }, { status: 400 })
  }
  if (typeof body.orderId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(body.orderId)) {
    return NextResponse.json({ error: "A valid order ID is required." }, { status: 400 })
  }

  try {
    const identityResponse = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
      },
    )
    if (!identityResponse.ok) return NextResponse.json({ error: "Your sign-in has expired. Please sign in again." }, { status: 401 })

    const identity = await identityResponse.json() as FirebaseIdentityResponse
    if (!identity.users?.[0]?.localId) {
      return NextResponse.json({ error: "Unable to verify your sign-in." }, { status: 401 })
    }

    const orderResponse = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/orders/${encodeURIComponent(body.orderId)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: "no-store",
      },
    )
    if (!orderResponse.ok) {
      return NextResponse.json({ error: "This order or receipt is not available to your account." }, { status: 404 })
    }

    const order = await orderResponse.json() as FirestoreOrderResponse
    const ownerId = order.fields?.userId?.stringValue
    const publicId = order.fields?.receiptPublicId?.stringValue
    const versionValue = order.fields?.receiptVersion?.integerValue
    const format = order.fields?.receiptFormat?.stringValue
    const version = versionValue ? Number(versionValue) : NaN

    if (
      !ownerId ||
      !publicId ||
      !Number.isInteger(version) ||
      !format ||
      !publicId.startsWith(`finishline/receipts/${ownerId}/${body.orderId}/`)
    ) {
      return NextResponse.json({ error: "This order does not have a valid receipt attached." }, { status: 404 })
    }

    cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true })
    const signedUrl = cloudinary.url(publicId, {
      format,
      secure: true,
      sign_url: true,
      type: "authenticated",
      version,
    })

    return NextResponse.json({ url: signedUrl })
  } catch (error) {
    console.error("Unable to create the authenticated Cloudinary receipt URL.", error)
    return NextResponse.json({ error: "Unable to load this receipt right now." }, { status: 500 })
  }
}
