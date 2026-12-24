import Link from "next/link";

export type NotificationsTab = "list" | "email";

const TABS: ReadonlyArray<{ key: NotificationsTab; label: string; href: string }> = [
  { key: "list", label: "รายการ", href: "/me/notifications" },
  { key: "email", label: "ตั้งค่าอีเมล", href: "/me/notifications?tab=email" },
];

export function parseNotificationsTab(raw: string | string[] | undefined): NotificationsTab {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "email" ? "email" : "list";
}

/** Tab bar matching Figma 6.31–6.37: full-bleed equal halves on mobile, text-width tabs on desktop. */
export function NotificationsTabs({ activeTab }: { activeTab: NotificationsTab }) {
  return (
    <div
      role="tablist"
      aria-label="การแจ้งเตือน"
      className="-mx-4 -mt-4 grid grid-cols-2 border-b border-border bg-surface md:mx-0 md:mt-0 md:flex md:gap-6 md:bg-transparent"
    >
      {TABS.map((tab) => {
        const selected = tab.key === activeTab;
        return (
          <Link
            key={tab.key}
            role="tab"
            aria-selected={selected}
            href={tab.href}
            className={[
              "relative px-1 py-3 text-center text-[13px] leading-[18px] font-medium transition-colors md:px-0 md:pt-1 md:pb-3 md:text-left md:text-[15px] md:leading-[24px]",
              selected ? "text-primary" : "text-text-muted hover:text-text md:font-normal",
            ].join(" ")}
          >
            {tab.label}
            {selected ? <span className="absolute inset-x-0 -bottom-px h-0.5 bg-primary" /> : null}
          </Link>
        );
      })}
    </div>
  );
}
