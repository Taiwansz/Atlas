'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, ArrowUpRight } from 'lucide-react';

interface NavItem {
  href: string;
  label: string;
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Visão Geral' },
  { href: '/dashboard', label: 'Control Plane' },
  { href: '/device', label: 'Autenticar CLI' },
];

export function AtlasLogoMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <polygon
        points="12,2.2 19.6,5.4 22.8,12 19.6,18.6 12,21.8 4.4,18.6 1.2,12 4.4,5.4"
        stroke="#F5F3EE"
        strokeWidth="1.4"
        fill="rgba(200,83,40,0.16)"
      />
      <polygon
        points="12,5.6 15.6,12 12,18.4 8.4,12"
        stroke="#E06B3E"
        strokeWidth="1.3"
        fill="rgba(224,107,62,0.28)"
      />
      <line x1="12" y1="2.2" x2="12" y2="21.8" stroke="rgba(245,243,238,0.45)" strokeWidth="0.9" />
      <line x1="1.2" y1="12" x2="22.8" y2="12" stroke="rgba(245,243,238,0.45)" strokeWidth="0.9" />
      <circle cx="12" cy="12" r="1.8" fill="#C49A45" />
    </svg>
  );
}

export default function AtlasNav() {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <header className="nav-shell">
      <nav className="nav-island" aria-label="Navegação principal do Atlas">
        <Link href="/" className="nav-brand" onClick={() => setOpen(false)}>
          <span className="nav-brand-mark">
            <AtlasLogoMark />
          </span>
          <span className="nav-brand-text">
            <span className="nav-brand-name">Atlas OS</span>
            <span className="nav-brand-sub">Engineering Control</span>
          </span>
        </Link>

        <div className="nav-links">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link${isActive(item.href) ? ' nav-link-active' : ''}`}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <Link href="/dashboard?tab=blueprint" className="nav-cta nav-cta-desktop">
          <span>Blueprint Studio</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>

        <button
          type="button"
          className="nav-burger"
          aria-expanded={open}
          aria-controls="atlas-mobile-nav"
          aria-label={open ? 'Fechar menu de navegação' : 'Abrir menu de navegação'}
          onClick={() => setOpen((prev) => !prev)}
        >
          {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        </button>
      </nav>

      {open && (
        <div id="atlas-mobile-nav" className="nav-drawer" role="region" aria-label="Menu móvel">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-drawer-link${isActive(item.href) ? ' nav-drawer-link-active' : ''}`}
              onClick={() => setOpen(false)}
            >
              <span>{item.label}</span>
              <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          ))}
          <Link
            href="/dashboard?tab=blueprint"
            className="btn btn-copper"
            onClick={() => setOpen(false)}
          >
            <span>Abrir Blueprint Studio</span>
            <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        </div>
      )}
    </header>
  );
}
