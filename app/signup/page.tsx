"use client"

import { useState } from "react"
import { Eye, EyeOff } from "lucide-react"
import { registerUser } from "@/lib/firebase"

function FinishlineMark() {
  return (
    <img
      src="/finishlinelogo.png"
      alt="Finishline Sublimation, since 2018"
      className="h-24 w-56 object-contain sm:h-28 sm:w-64 lg:h-[250px] lg:w-full lg:max-w-[500px]"
    />
  )
}

export default function Page() {
  const [submitted, setSubmitted] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [profileStatus, setProfileStatus] = useState<"idle" | "saving" | "slow" | "saved" | "failed">("idle")
  const [showPassword, setShowPassword] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage("")
    setIsSubmitting(true)

    const formData = new FormData(event.currentTarget)
    const name = String(formData.get("name")).trim()
    const email = String(formData.get("email")).trim()
    const password = String(formData.get("password"))

    try {
      if (!name) {
        throw new Error("Enter your full name.")
      }

      const { profileWrite } = await registerUser(name, email, password)
      setSubmitted(true)
      setIsSubmitting(false)
      setProfileStatus("saving")

      const profileSaveTimer = setTimeout(() => setProfileStatus("slow"), 5000)
      try {
        await profileWrite
        setProfileStatus("saved")
      } catch (error) {
        setProfileStatus("failed")
        const code =
          typeof error === "object" && error !== null && "code" in error
            ? error.code
            : undefined
        const messages: Record<string, string> = {
          "permission-denied": "Your account exists, but Firestore denied saving its profile. Check that the firestore.rules have been published.",
          "unavailable": "Your account exists, but Firestore is unavailable. Check your connection and Firestore setup.",
        }
        setErrorMessage(
          (typeof code === "string" && messages[code]) ||
            (error instanceof Error ? error.message : "Your account exists, but its profile could not be saved."),
        )
      } finally {
        clearTimeout(profileSaveTimer)
      }
    } catch (error) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? error.code
          : undefined
      const messages: Record<string, string> = {
        "auth/email-already-in-use": "An account with this email already exists.",
        "auth/invalid-email": "Enter a valid email address.",
        "auth/weak-password": "Choose a stronger password with at least 8 characters.",
        "auth/network-request-failed": "Network error. Check your connection and try again.",
        "permission-denied": "Firebase denied saving your profile. Check your Firestore security rules.",
      }

      setErrorMessage(
        (typeof code === "string" && messages[code]) ||
          (error instanceof Error ? error.message : "Unable to create your account. Please try again."),
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen bg-[#f4f8f7] font-sans text-[#12313b]">
      <div className="grid min-h-screen lg:grid-cols-[45%_55%]">
        <section className="flex min-h-screen items-center justify-center px-6 py-10 sm:px-12 lg:px-16 xl:px-24">
          <div className="w-full max-w-[448px]">
            <a href="/shop" aria-label="Finishline home" className="mb-7 flex justify-center lg:hidden">
              <FinishlineMark />
            </a>
            <a href="/shop" className="inline-flex items-center gap-2 text-sm font-semibold text-[#008bab] transition hover:text-[#006f88] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#008bab]">
              <span aria-hidden="true">←</span> Back to shop
            </a>

            <div className="mt-16 sm:mt-[62px]">
              <p className="text-xs font-bold uppercase tracking-[0.02em] text-[#008bab]">Join the team</p>
              <h1 className="mt-3 text-[36px] font-bold leading-tight tracking-[-0.04em]">Make it yours.</h1>
              <p className="mt-2 text-sm text-[#657d86]">Create an account to order your next team kit.</p>

              <form className="mt-6 flex flex-col gap-5" onSubmit={handleSubmit} aria-busy={isSubmitting || profileStatus === "saving" || profileStatus === "slow"}>
                <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="full-name">
                  Full name
                  <input id="full-name" name="name" autoComplete="name" required disabled={isSubmitting || submitted} placeholder="Your first and last name" className="h-[50px] rounded-lg border border-[#cbd8dc] bg-white px-4 text-sm font-normal text-[#17343d] placeholder:text-[#758b93] outline-none transition focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20 disabled:cursor-not-allowed disabled:opacity-60" />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="email">
                  Email address
                  <input id="email" name="email" type="email" autoComplete="email" required disabled={isSubmitting || submitted} placeholder="you@example.com" className="h-[50px] rounded-lg border border-[#cbd8dc] bg-white px-4 text-sm font-normal text-[#17343d] placeholder:text-[#758b93] outline-none transition focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20 disabled:cursor-not-allowed disabled:opacity-60" />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="password">
                  Password
                  <div className="relative">
                    <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={8} pattern="(?=.*[A-Za-z])(?=.*[0-9]).{8,}" title="Use at least 8 characters, including a letter and a number." required disabled={isSubmitting || submitted} placeholder="Create a password" className="h-[50px] w-full rounded-lg border border-[#cbd8dc] bg-white px-4 pr-12 text-sm font-normal text-[#17343d] placeholder:text-[#758b93] outline-none transition focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20 disabled:cursor-not-allowed disabled:opacity-60" />
                    <button type="button" onClick={() => setShowPassword((visible) => !visible)} disabled={isSubmitting || submitted} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#657d86] transition hover:text-[#008bab] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008bab] disabled:cursor-not-allowed disabled:opacity-60">
                      {showPassword ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
                    </button>
                  </div>
                </label>
                <p className="-mt-1 text-xs leading-5 text-[#657d86]">Use at least 8 characters with a letter and a number.</p>
                {errorMessage && <p role="alert" className="text-sm text-red-700">{errorMessage}</p>}
                {submitted && profileStatus === "saving" && <p role="status" aria-live="polite" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">Your account is created. Saving your profile...</p>}
                {submitted && profileStatus === "slow" && <p role="status" aria-live="polite" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900">Your account is created, but the profile is taking longer than expected to save. Please don&apos;t submit again.</p>}
                {submitted && profileStatus === "saved" && <p role="status" aria-live="polite" className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">Your account and profile are ready.</p>}
                {isSubmitting && <p role="status" aria-live="polite" className="text-sm text-[#657d86]">Securely creating your account...</p>}
                <button type="submit" disabled={isSubmitting || submitted} className="-mt-1 flex h-[52px] items-center justify-center gap-2 rounded-lg bg-[#d7f451] text-sm font-bold text-[#102d34] transition hover:bg-[#c9eb3d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008bab] disabled:cursor-not-allowed disabled:opacity-70">
                  {isSubmitting && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
                  {isSubmitting ? "Creating account..." : submitted ? "Account created" : "Create account"}
                </button>
              </form>
              <a href="/login" className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-[#008bab] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#008bab]">Already have an account? Log in <span aria-hidden="true">→</span></a>
              <a href="/shop" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#657d86] hover:text-[#008bab] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#008bab]">Continue as guest <span aria-hidden="true">→</span></a>
              <p className="mt-5 text-xs leading-5 text-[#657d86]">Use your team&apos;s email to keep order updates together.</p>
            </div>
          </div>
        </section>

        <aside className="relative hidden min-h-screen flex-col items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_58%_9%,#08b7f2_0%,#087ead_43%,#063342_77%,#061f28_100%)] px-6 py-16 text-white lg:flex">
          <div className="flex w-full max-w-[500px] flex-col items-center">
            <FinishlineMark />
            <h2 className="mt-12 text-center text-[clamp(2rem,4vw,3rem)] font-black leading-[0.92] tracking-[-0.075em]">
              NOT JUST A <span className="text-[#00d9ee]">JERSEY.</span><br />YOUR IDENTITY.
            </h2>
            <div className="mt-16 w-full max-w-[360px]">
              <p className="text-xs font-bold uppercase text-[#d7f451]">Made for the way you play</p>
              <p className="mt-3 text-sm tracking-[0.01em] text-[#c2d4d9]">Custom sublimation. A shared team identity.</p>
            </div>
          </div>
        </aside>
      </div>
    </main>
  )
}
