"use client";
import { useLayoutEffect } from "react";

import {
  usePathname,
} from "next/navigation";

import Navbar from "@/components/common/Navbar";
import Footer from "@/components/common/Footer";
import GlobalLoader from "@/components/common/GlobalLoader";
import AuthModal from "@/components/common/AuthModal";
import ToastHost from "@/components/common/ToastHost";
import NetworkStatus from "@/components/common/NetworkStatus";
import ChatDock from "@/components/common/ChatDock";

export default function RouteShell({
  children,
}: {
  children:
    React.ReactNode;
}) {
  const pathname =
    usePathname();

  useLayoutEffect(() => {
    const top = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    const reset = () => { if (!location.hash) top(); };
    reset();
    const frame = requestAnimationFrame(reset);
    function onReselect(event: MouseEvent) {
      if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.target || link.hasAttribute("download") || !link.closest("header,nav")) return;
      if (link.origin === location.origin && link.pathname === pathname && !link.hash && !link.search) top();
    }
    document.addEventListener("click", onReselect);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("click", onReselect);
    };
  }, [pathname]);

  const isAdminRoute =
    pathname ===
      "/admin" ||
    pathname.startsWith(
      "/admin/"
    );

  if (
    isAdminRoute
  ) {
    return (
      <div className="min-h-screen bg-slate-100 text-slate-950">
        {
          children
        }
      </div>
    );
  }

  return (
    <>
      <div className="campusmart-theme flex min-h-screen flex-col">
        <GlobalLoader />
        <NetworkStatus />

        <Navbar />

        <div className="flex-1">
          {
            children
          }
        </div>

        <div className="pb-20 lg:pb-0">
          <Footer />
        </div>
      </div>

      <ChatDock />
      <AuthModal />

      <ToastHost />
    </>
  );
}