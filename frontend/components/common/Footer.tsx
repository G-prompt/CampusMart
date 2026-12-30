import Link from "next/link";
import Image from "next/image";

const footerLinks = [
  { href: "/marketplace/services", label: "Services" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/help", label: "Help" },
  { href: "/contact", label: "Contact" },
];

export default function Footer() {
  return (
    <footer className="cm20-footer mt-auto border-t py-4">
      <div className="main-container flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <Image
              src="/campusmart-logo.webp"
              width={40}
              height={40}
              alt=""
              className="h-7 w-7 rounded-xl object-cover"
            />
            <p className="cm20-original-brand text-base font-black">
              Campus<span className="cm20-original-brand-accent">Mart</span>
            </p>
          </div>
        </div>
        <div className="flex items-center lg:justify-end">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {footerLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="cm20-muted text-xs transition hover:underline"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
