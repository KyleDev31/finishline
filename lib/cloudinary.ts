import type { User } from "firebase/auth"

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])

export type CloudinaryUploadPurpose = "product" | "receipt"

export interface CloudinaryUploadResult {
  secureUrl: string
  publicId: string
  version: number
  format: string
}

interface CloudinarySignature {
  cloudName: string
  apiKey: string
  allowed_formats: string
  public_id: string
  timestamp: string
  signature: string
  type: "upload" | "authenticated"
  headers?: string
}

function isCloudinarySignature(value: unknown): value is CloudinarySignature {
  if (typeof value !== "object" || value === null) return false
  const result = value as Record<string, unknown>
  return (
    typeof result.cloudName === "string" &&
    typeof result.apiKey === "string" &&
    typeof result.allowed_formats === "string" &&
    typeof result.public_id === "string" &&
    typeof result.timestamp === "string" &&
    typeof result.signature === "string" &&
    (result.type === "upload" || result.type === "authenticated")
  )
}

export async function uploadCloudinaryImage(
  file: File,
  user: User,
  purpose: CloudinaryUploadPurpose,
  orderId?: string,
): Promise<CloudinaryUploadResult> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error("Choose a JPG, PNG or WebP image.")
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("The image must be 10 MB or smaller.")
  }
  if (purpose === "receipt" && !orderId) {
    throw new Error("An order must be prepared before uploading its receipt.")
  }

  const idToken = await user.getIdToken()
  const signatureResponse = await fetch("/api/cloudinary/signature", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ purpose, orderId }),
  })
  const signaturePayload: unknown = await signatureResponse.json()
  if (!signatureResponse.ok) {
    const message =
      typeof signaturePayload === "object" &&
      signaturePayload !== null &&
      "error" in signaturePayload &&
      typeof signaturePayload.error === "string"
        ? signaturePayload.error
        : "Unable to authorize the Cloudinary upload."
    throw new Error(message)
  }
  if (!isCloudinarySignature(signaturePayload)) {
    throw new Error("Cloudinary returned an invalid upload signature.")
  }

  const formData = new FormData()
  formData.append("file", file)
  formData.append("api_key", signaturePayload.apiKey)
  formData.append("allowed_formats", signaturePayload.allowed_formats)
  formData.append("public_id", signaturePayload.public_id)
  formData.append("timestamp", signaturePayload.timestamp)
  formData.append("signature", signaturePayload.signature)
  formData.append("type", signaturePayload.type)
  if (signaturePayload.headers) formData.append("headers", signaturePayload.headers)

  const uploadResponse = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signaturePayload.cloudName)}/image/upload`,
    { method: "POST", body: formData },
  )
  const uploadPayload: unknown = await uploadResponse.json()
  if (!uploadResponse.ok) {
    const errorMessage =
      typeof uploadPayload === "object" &&
      uploadPayload !== null &&
      "error" in uploadPayload &&
      typeof uploadPayload.error === "object" &&
      uploadPayload.error !== null &&
      "message" in uploadPayload.error &&
      typeof uploadPayload.error.message === "string"
        ? uploadPayload.error.message
        : "Cloudinary could not upload the image."
    throw new Error(errorMessage)
  }

  if (
    typeof uploadPayload !== "object" ||
    uploadPayload === null ||
    !("secure_url" in uploadPayload) ||
    typeof uploadPayload.secure_url !== "string" ||
    !("public_id" in uploadPayload) ||
    typeof uploadPayload.public_id !== "string" ||
    !("version" in uploadPayload) ||
    typeof uploadPayload.version !== "number" ||
    !("format" in uploadPayload) ||
    typeof uploadPayload.format !== "string"
  ) {
    throw new Error("Cloudinary returned an invalid upload result.")
  }

  return {
    secureUrl: uploadPayload.secure_url,
    publicId: uploadPayload.public_id,
    version: uploadPayload.version,
    format: uploadPayload.format,
  }
}

export async function getCloudinaryReceiptUrl(orderId: string, user: User) {
  const idToken = await user.getIdToken()
  const response = await fetch("/api/cloudinary/receipt-url", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ orderId }),
  })
  const payload: unknown = await response.json()
  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof payload.error === "string"
        ? payload.error
        : "Unable to load the GCash receipt."
    throw new Error(message)
  }
  if (typeof payload !== "object" || payload === null || !("url" in payload) || typeof payload.url !== "string") {
    throw new Error("Cloudinary returned an invalid receipt link.")
  }
  return payload.url
}
