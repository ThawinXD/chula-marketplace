import Link from "next/link";
import { GuideSteps } from "@/components/guide/guide-steps";
import { AFTER_PUBLISH_STEPS, AFTER_PUBLISH_TITLE, EMAIL_SETTINGS_HREF } from "@/content/guide";

/** What a seller does next, on the panel shown after publishing. */
export function AfterPublishSteps({ expiryEmailOn }: { expiryEmailOn: boolean }) {
  return (
    <section
      aria-labelledby="after-publish-title"
      className="flex w-full flex-col gap-3.5 rounded-[14px] bg-bg p-4 text-left"
    >
      <h2 id="after-publish-title" className="text-[15px] leading-[24px] font-semibold text-text">
        {AFTER_PUBLISH_TITLE}
      </h2>
      <GuideSteps steps={AFTER_PUBLISH_STEPS} marker="number" />
      <p className="border-t border-border pt-3 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
        {expiryEmailOn ? "เราจะส่งอีเมลเมื่อประกาศหมดอายุ" : "คุณปิดอีเมลเตือนประกาศหมดอายุไว้"}{" "}
        <Link href={EMAIL_SETTINGS_HREF} className="font-medium text-primary hover:underline">
          ตั้งค่าอีเมล
        </Link>
      </p>
    </section>
  );
}
