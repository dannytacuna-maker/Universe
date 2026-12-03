import Link from "next/link";

import styles from "./promo.module.css";

const links = [
  { href: "#product", label: "Explore" },
  { href: "#faq", label: "FAQ" },
  { href: "#start", label: "Start" },
] as const;

export function PromoHeader() {
  return (
    <header className={styles.siteHeader}>
      <a className={styles.skipLink} href="#content">
        Skip to content
      </a>
      <div className={styles.headerShell}>
        <div className={styles.headerBar}>
          <Link className={styles.brand} href="/promo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt=""
              className={styles.brandMark}
              height={28}
              src="/apple-touch-icon.png"
              width={28}
            />
            <span>Nimbus</span>
          </Link>

          <nav aria-label="Primary" className={styles.headerNav}>
            {links.map((link) => (
              <a className={styles.navLink} href={link.href} key={link.href}>
                {link.label}
              </a>
            ))}
          </nav>

          <Link className={styles.headerCta} href="/">
            Open Nimbus
          </Link>
        </div>

        <nav aria-label="Mobile" className={styles.headerMobile}>
          {links.map((link) => (
            <a className={styles.navLink} href={link.href} key={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </header>
  );
}
