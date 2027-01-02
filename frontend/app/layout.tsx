import {Presence} from "@/components/common/BetaAlerts";
import "@/styles/globals.css";
import "@/styles/shop.css";
import "@/styles/compact-market.css";

import {CareNotice} from "@/components/common/Care";
import VerificationNotice from "@/components/common/VerificationNotice";
import RouteShell from "@/components/common/RouteShell";
import { CampusMartConfirmProvider } from "@/components/common/CampusMartConfirm";

import {
  AuthProvider,
} from "@/components/common/AuthContext";

import {
  CartProvider,
} from "@/components/common/CartContext";

import {
  SavedProvider,
} from "@/components/common/SavedContext";

export const metadata = {
  title:
    "CampusMart",

  description:
    "A responsive marketplace for buyers, vendors, and administrators built with a modern design system.",

  icons: {
    icon: "/campusmart-logo.jpg",
  },
};

export default function RootLayout({
  children,
}: {
  children:
    React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var saved=localStorage.getItem('campusmart-theme-preference');var mode=saved==='dark'||saved==='light'?saved:(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.cmTheme=mode;}catch(e){document.documentElement.dataset.cmTheme='light';}})();` }} />
      </head>
      <body>
        <Presence/>
        <CampusMartConfirmProvider>
        <AuthProvider>
          <VerificationNotice /><CareNotice/>
          <CartProvider>
            <SavedProvider>
              <RouteShell>
                {children}
              </RouteShell>
            </SavedProvider>
          </CartProvider>
        </AuthProvider>
        </CampusMartConfirmProvider>
      </body>
    </html>
  );
}
/* CampusMart 084 */
