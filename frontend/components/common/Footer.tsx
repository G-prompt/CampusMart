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
    <footer className="cm20-footer mt-auto border-t py-12">
      <div className="main-container grid gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <div>
          <div className="flex items-center gap-3">
            <Image src="/campusmart-logo.webp" width={40} height={40} alt="" className="h-10 w-10 rounded-xl object-cover" />
            <p className="cm20-original-brand text-xl font-black">Campus<span className="cm20-original-brand-accent">Mart</span></p>
          </div>
          <p className="cm20-muted mt-3 max-w-md text-sm leading-7">A student-first marketplace for buying, selling, and managing transactions around campus life with a calm, dependable experience.</p>
        </div>
        <div className="flex items-center lg:justify-end">
          <div className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {footerLinks.map((item) => (
              <Link key={item.href} href={item.href} className="cm20-muted text-sm transition hover:underline">{item.label}</Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
