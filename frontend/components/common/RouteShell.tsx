"use client";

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

      {!(pathname === "/messages" || pathname.startsWith("/messages/")) && <ChatDock />}
      <AuthModal />

      <ToastHost />
    </>
  );
}