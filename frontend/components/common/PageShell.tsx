"use client";
import {Icon} from "./ShopTools";

import {
  useRouter, usePathname,
} from "next/navigation";

interface PageShellProps {
  title: string;

  description: string;

  children?:
    React.ReactNode;

  actions?:
    React.ReactNode;
}

export default function PageShell({
  title,
  description,
  children,
  actions,
}: PageShellProps) {
  const path=usePathname();
  const router =
    useRouter();

  const goBack =
    () => {
      if (
        typeof window !==
          "undefined" &&
        window.history.length >
          1
      ) {
        router.back();

        return;
      }

      router.push(
        "/"
      );
    };

  if (["/profile/settings","/buyer/settings","/buyer/profile","/vendor/settings","/vendor/add-listing","/vendor/edit-listing","/vendor/dashboard","/vendor/listings","/vendor/orders","/vendor/pickup-points","/buyer/orders"].includes(path)) {
    return <main className="cm-studio">
      <div className="cm-title"><h1>{title}</h1>{actions}</div>
      {children}
    </main>
  }

  return (
    <main className="main-container py-10 sm:py-12 lg:py-14">
      <section className="section-shell p-6 sm:p-8 lg:p-10">
        <div className="space-y-6">
          <button
            type="button"
            onClick={
              goBack
            }
            className="group inline-flex items-center gap-2 rounded-xl border border-[#30333A] bg-[#15171B] px-3.5 py-2 text-sm font-bold text-slate-300 shadow-sm transition hover:border-accent-400/60 hover:bg-[#1B1E23] hover:text-white"
          >
            <span
              className="text-accent-400 transition-transform group-hover:-translate-x-0.5"
              aria-hidden="true"
            >
              <Icon name="back"/>
            </span>

            <span>
              CampusMart
            </span>
          </button>

          <div className="space-y-3">
            <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              {
                title
              }
            </h1>

            <p className="max-w-3xl text-[15px] leading-7 text-slate-600">
              {
                description
              }
            </p>
          </div>

          {actions ? (
            <div className="flex flex-wrap gap-3 pt-1">
              {
                actions
              }
            </div>
          ) : null}

          {children ? (
            <div className="mt-8">
              {
                children
              }
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}