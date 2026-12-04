import type { Metadata } from "next"
import { ArrowRight, MapPin } from "lucide-react"

export const metadata: Metadata = {
  title: "About Finishline Sublimation",
  description: "Learn about Finishline Sublimation, find our Tagum City location, and connect with us on Facebook.",
}

const address = "608 Rizal Street, Magugpo Poblacion, Tagum, 8100 Davao del Norte, Philippines"
const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`

function FinishlineMark() {
  return (
    <img
      src="/finishlinelogo.png"
      alt="Finishline Sublimation, since 2018"
      className="h-10 w-16 object-contain"
    />
  )
}

export default function AboutPage() {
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

          <nav className="flex items-center gap-4 text-xs sm:gap-8" aria-label="Main navigation">
            <a href="/shop" className="text-[#34464c] transition hover:text-[#008bab]">Shop jerseys</a>
            <a href="/orders" className="hidden text-[#34464c] transition hover:text-[#008bab] sm:inline">My orders</a>
            <a href="/about" aria-current="page" className="font-bold text-[#008bab]">About us</a>
          </nav>

          <a href="/shop" className="hidden rounded-md bg-[#d7f451] px-4 py-2.5 text-xs font-bold text-[#102d34] transition hover:bg-[#c9eb3d] sm:inline-flex">
            Visit the shop
          </a>
        </div>
      </header>

      <section className="bg-[radial-gradient(ellipse_at_55%_50%,#08b7f2_0%,#087ead_36%,#063342_75%,#061f28_100%)] px-6 py-16 text-white sm:px-10 sm:py-24">
        <div className="mx-auto grid max-w-[1280px] items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)] lg:gap-14">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#d7f451]">Our story</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-black leading-tight tracking-[-0.05em] sm:text-6xl">
              Not just a jersey. <span className="text-[#00d9ee]">Your identity.</span>
            </h1>
            <p className="mt-6 max-w-2xl text-base leading-7 text-[#d1e2e6] sm:text-lg">
              Finishline Sublimation creates custom team apparel designed to bring teams together.
              Since 2018, we&apos;ve helped teams express who they are through the gear they wear.
            </p>
            <a href="/shop" className="mt-8 inline-flex items-center gap-2 rounded-lg bg-[#d7f451] px-5 py-3 text-sm font-bold text-[#102d34] transition hover:bg-[#c9eb3d]">
              Explore the shop <ArrowRight aria-hidden="true" size={16} />
            </a>
          </div>
          <div className="mx-auto w-full max-w-[540px]">
            <img
              src="/finishlinelogo.png"
              alt="Finishline Sublimation logo"
              className="w-full object-contain drop-shadow-[0_24px_70px_rgba(0,217,238,0.24)]"
            />
          </div>
        </div>
      </section>

      <section className="px-6 py-12 sm:px-10 sm:py-16">
        <div className="mx-auto grid max-w-[1100px] gap-6 md:grid-cols-2">
          <article className="rounded-2xl border border-[#e1e8e8] bg-white p-7 shadow-sm sm:p-9">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#008bab]">What we do</p>
            <h2 className="mt-3 text-2xl font-bold tracking-tight">Made for the way you play.</h2>
            <p className="mt-4 text-sm leading-7 text-[#657d86]">
              From custom jerseys to team apparel, our focus is helping every group create a look
              that feels like its own. We believe a shared team identity starts with gear made
              for the people wearing it.
            </p>
          </article>

          <article className="rounded-2xl border border-[#e1e8e8] bg-white p-7 shadow-sm sm:p-9">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#e6f7fa] text-[#008bab]">
              <MapPin aria-hidden="true" size={22} />
            </div>
            <p className="mt-5 text-xs font-bold uppercase tracking-[0.12em] text-[#008bab]">Find us</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight">Visit Finishline</h2>
            <address className="mt-3 not-italic text-sm leading-6 text-[#657d86]">{address}</address>
            <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#008bab] hover:underline">
              Open in Google Maps <ArrowRight aria-hidden="true" size={16} />
            </a>
          </article>

          <article className="rounded-2xl border border-[#e1e8e8] bg-white p-7 shadow-sm md:col-span-2 sm:p-9">
            <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#008bab]">Stay connected</p>
                <h2 className="mt-2 text-2xl font-bold tracking-tight">Follow Finishline Sublimation</h2>
                <p className="mt-2 text-sm leading-6 text-[#657d86]">See our latest updates and get in touch through Facebook.</p>
              </div>
              <a
                href="https://www.facebook.com/finishlineTAGUM"
                target="_blank"
                rel="noreferrer"
                className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#0b3541] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#155064]"
              >
                Visit our Facebook
                <ArrowRight aria-hidden="true" size={16} />
              </a>
            </div>
          </article>
        </div>
      </section>

      <footer className="border-t border-[#e1e8e8] bg-white px-6 py-6 sm:px-10">
        <div className="mx-auto flex max-w-[1100px] flex-wrap justify-between gap-3 text-xs text-[#657d86]">
          <p>FINISHLINE SUBLIMATION &nbsp;·&nbsp; Not just a jersey. Your identity.</p>
          <a href="/shop" className="font-semibold text-[#008bab] hover:underline">Browse the shop</a>
        </div>
      </footer>
    </main>
  )
}
