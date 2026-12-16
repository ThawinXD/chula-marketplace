import type { SVGProps } from "react";

export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center bg-primary text-on-primary"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }}
      aria-hidden="true"
    >
      <svg
        width={Math.round(size * 0.56)}
        height={Math.round(size * 0.56)}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
        <circle cx="7.5" cy="7.5" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    </span>
  );
}

export function GoogleLogo(props: SVGProps<SVGSVGElement>) {
  return (
    <svg width="20" height="20" viewBox="0 0 40 40" fill="none" aria-hidden="true" {...props}>
      <path
        fill="#EA4335"
        d="M20 7.91667C22.95 7.91667 25.5916 8.93333 27.675 10.9167L33.3833 5.20833C29.9166 1.98333 25.3916 0 20 0C12.1833 0 5.42497 4.48333 2.1333 11.0167L8.7833 16.175C10.3583 11.4333 14.7833 7.91667 20 7.91667Z"
      />
      <path
        fill="#4285F4"
        d="M39.15 20.4584C39.15 19.1501 39.025 17.8834 38.8333 16.6667H20V24.1834H30.7833C30.3 26.6501 28.9 28.7501 26.8 30.1667L33.2417 35.1667C37 31.6834 39.15 26.5334 39.15 20.4584Z"
      />
      <path
        fill="#FBBC05"
        d="M8.775 23.8249C8.375 22.6166 8.14167 21.3333 8.14167 19.9999C8.14167 18.6666 8.36667 17.3833 8.775 16.1749L2.125 11.0166C0.766667 13.7166 0 16.7666 0 19.9999C0 23.2333 0.766667 26.2833 2.13333 28.9833L8.775 23.8249Z"
      />
      <path
        fill="#34A853"
        d="M20 40C25.4 40 29.9417 38.225 33.2417 35.1583L26.8 30.1583C25.0083 31.3666 22.7 32.075 20 32.075C14.7833 32.075 10.3583 28.5583 8.775 23.8167L2.125 28.975C5.425 35.5167 12.1833 40 20 40Z"
      />
    </svg>
  );
}

export function LineIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

export function InstagramIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
    </svg>
  );
}

export function FacebookIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
    </svg>
  );
}
