"use client";
import {Icon} from "@/components/common/ShopTools";

import Link from "next/link";

import type {
  ReactNode,
} from "react";

import {
  usePathname,
} from "next/navigation";

import {
  useAuth,
} from "@/components/common/AuthContext";

const sellerLinks = [
  {
    href:
      "/vendor/dashboard",

    label:
      "Dashboard",
  },

  {
    href:
      "/vendor/listings",

    label:
      "Listings",
  },

  {
    href:
      "/vendor/orders",

    label:
      "Orders",
  },

  {
    href:
      "/vendor/pickup-points",

    label:
      "Pickup",
  },
];

export default function VendorLayout({
  children,
}: {
  children:
    ReactNode;
}) {
  const pathname =
    usePathname();

  const {
    user,
  } =
    useAuth();

  const showSellerNavigation =
    user?.role ===
    "vendor";

  return (
    <>
      {showSellerNavigation ? (
        <nav className="cm-seller-tabs" aria-label="Seller tools">
          {sellerLinks.map((link,i)=><Link key={link.href} href={link.href}
            aria-current={pathname===link.href || (i===1&&["/vendor/add-listing","/vendor/edit-listing"].includes(pathname))?"page":undefined}>
            <Icon name={([ "grid","bag","box","pin"] as const)[i]}/>{link.label}
          </Link>)}
        </nav>
      ) : null}

      {
        children
      }
    </>
  );
}