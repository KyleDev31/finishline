"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Eye, EyeOff } from "lucide-react"
import { isAdminUser, loginUser } from "@/lib/firebase"

function FinishlineMark() {
  return (
    <img
      src="/finishlinelogo.png"
      alt="Finishline Sublimation, since 2018"
      className="h-24 w-56 object-contain sm:h-28 sm:w-64 lg:h-[250px] lg:w-full lg:max-w-[500px]"
    />
  )
}

export default function LoginPage() {
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState("")
  const [showPassword, setShowPassword] = useState(false)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage("")
    setIsSubmitting(true)

    const formData = new FormData(event.currentTarget)
    const email = String(formData.get("email")).trim()
    const password = String(formData.get("password"))

    try {
      await loginUser(email, password)
      const next = new URLSearchParams(window.location.search).get("next")
      const isAdmin = await isAdminUser(email)
      router.replace(next === "admin" || isAdmin ? "/admin/products" : "/shop")
    } catch (error) {
      const code =
        typeof error === "object" && error !== null && "code" in error
          ? error.code
          : undefined
      const messages: Record<string, string> = {
        "auth/invalid-credential": "The email or password is incorrect.",
        "auth/user-not-found": "No account was found with this email.",
        "auth/wrong-password": "The email or password is incorrect.",
        "auth/invalid-email": "Enter a valid email address.",
        "auth/too-many-requests": "Too many attempts. Please wait a moment and try again.",
        "auth/network-request-failed": "Network error. Check your connection and try again.",
      }

      setErrorMessage(
        (typeof code === "string" && messages[code]) ||
          (error instanceof Error ? error.message : "Unable to log in. Please try again."),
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
            <a href="/signup" className="inline-flex items-center gap-2 text-sm font-semibold text-[#008bab] transition hover:text-[#006f88] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#008bab]">
              <span aria-hidden="true">←</span> Back to sign up
            </a>

            <div className="mt-16 sm:mt-[62px]">
              <p className="text-xs font-bold uppercase tracking-[0.02em] text-[#008bab]">Welcome back</p>
              <h1 className="mt-3 text-[36px] font-bold leading-tight tracking-[-0.04em]">Your team. Your identity.</h1>
              <p className="mt-2 text-sm text-[#657d86]">Log in to manage your orders and get back in the game.</p>

              <form className="mt-6 flex flex-col gap-5" onSubmit={handleSubmit} aria-busy={isSubmitting}>
                <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="email">
                  Email address
                  <input id="email" name="email" type="email" autoComplete="email" required disabled={isSubmitting} placeholder="you@example.com" className="h-[50px] rounded-lg border border-[#cbd8dc] bg-white px-4 text-sm font-normal text-[#17343d] placeholder:text-[#758b93] outline-none transition focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20 disabled:cursor-not-allowed disabled:opacity-60" />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium" htmlFor="password">
                  Password
                  <div className="relative">
                    <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" required disabled={isSubmitting} placeholder="Enter your password" className="h-[50px] w-full rounded-lg border border-[#cbd8dc] bg-white px-4 pr-12 text-sm font-normal text-[#17343d] placeholder:text-[#758b93] outline-none transition focus:border-[#008bab] focus:ring-2 focus:ring-[#008bab]/20 disabled:cursor-not-allowed disabled:opacity-60" />
                    <button type="button" onClick={() => setShowPassword((visible) => !visible)} disabled={isSubmitting} aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#657d86] transition hover:text-[#008bab] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008bab] disabled:cursor-not-allowed disabled:opacity-60">
                      {showPassword ? <EyeOff aria-hidden="true" size={20} /> : <Eye aria-hidden="true" size={20} />}
                    </button>
                  </div>
                </label>
                {errorMessage && <p role="alert" className="text-sm text-red-700">{errorMessage}</p>}
                <button type="submit" disabled={isSubmitting} className="-mt-1 flex h-[52px] items-center justify-center gap-2 rounded-lg bg-[#d7f451] text-sm font-bold text-[#102d34] transition hover:bg-[#c9eb3d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008bab] disabled:cursor-not-allowed disabled:opacity-70">
                  {isSubmitting && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
                  {isSubmitting ? "Logging in..." : "Log in"}
                </button>
              </form>

              <a href="/signup" className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-[#008bab] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#008bab]">New to Finishline? Create an account <span aria-hidden="true">→</span></a>
              <a href="/shop" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-[#657d86] hover:text-[#008bab] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#008bab]">Continue as guest <span aria-hidden="true">→</span></a>
              <p className="mt-5 text-xs leading-5 text-[#657d86]">Your account keeps your team orders in one place.</p>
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
