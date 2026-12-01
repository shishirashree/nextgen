"use client";

import Link from "next/link";
import { CallbackButton } from "@/components/callback-button";
import { homeFor, useAuth } from "@/lib/auth";

export default function Home() {
  const { me } = useAuth();
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium text-emerald-700">Mysuru · Bengaluru</p>
      <h1 className="mt-2 text-4xl font-semibold text-gray-900">SymbioMatch</h1>
      <p className="mt-4 text-lg text-gray-600">
        One factory&apos;s by-product can be another factory&apos;s raw material. List what you generate, post what you need,
        and see potential matches with route distance and delivered cost.
      </p>
      {me ? (
        <Link href={homeFor(me.user.role)} className="mt-10 inline-flex w-fit rounded-md bg-emerald-600 px-5 py-3 font-medium text-white hover:bg-emerald-700">
          Go to my dashboard
        </Link>
      ) : (
        <>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            <Link href="/signup?role=supplier" className="rounded-lg border border-gray-200 p-6 hover:border-emerald-600">
              <span className="text-lg font-semibold text-gray-900">I am a Supplier</span>
              <span className="mt-1 block text-sm text-gray-600">My plant produces a by-product I want to sell or give away.</span>
            </Link>
            <Link href="/signup?role=buyer" className="rounded-lg border border-gray-200 p-6 hover:border-emerald-600">
              <span className="text-lg font-semibold text-gray-900">I am a Buyer</span>
              <span className="mt-1 block text-sm text-gray-600">I want to use a by-product as raw material.</span>
            </Link>
            <Link href="/signup?role=small" className="rounded-lg border border-gray-200 p-6 hover:border-emerald-600 sm:col-span-2">
              <span className="text-lg font-semibold text-gray-900">Small producer / farmer group</span>
              <span className="mt-1 block text-sm text-gray-600">Crop residue such as rice husk or coconut husk. Simple form in English, ಕನ್ನಡ or हिन्दी.</span>
            </Link>
          </div>
          <p className="mt-6 text-sm text-gray-600">
            Already registered?{" "}
            <Link href="/login" className="font-medium text-emerald-700 underline">
              Log in
            </Link>
          </p>
        </>
      )}
      <p className="mt-6 text-sm text-gray-600">
        Already in public sustainability reports?{" "}
        <Link href="/profile" className="font-medium text-emerald-700 underline">
          Browse public company profiles
        </Link>
      </p>
      <div className="mt-6 text-sm text-gray-600">
        Prefer to talk to someone? <CallbackButton />
      </div>
      <p className="mt-16 text-xs text-gray-500">Matches are suggestions only. Companies must verify technical suitability.</p>
    </main>
  );
}
