import {
  Camera,
  Check,
  CircleHelp,
  Lock,
  Mail,
  MessageCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  User,
  type LucideIcon,
} from "lucide-react";
import type { GuideIcon, GuideStep } from "@/content/guide";

export const GUIDE_ICONS: Record<GuideIcon, LucideIcon> = {
  search: Search,
  message: MessageCircle,
  shield: ShieldCheck,
  camera: Camera,
  check: Check,
  renew: RefreshCw,
  mail: Mail,
  user: User,
  lock: Lock,
  help: CircleHelp,
};

/** Steps with a pink icon, or with their number where the order matters. */
export function GuideSteps({
  steps,
  marker = "icon",
}: {
  steps: readonly GuideStep[];
  marker?: "icon" | "number";
}) {
  const List = marker === "number" ? "ol" : "ul";
  return (
    <List className="flex flex-col gap-4">
      {steps.map((step, index) => {
        const Icon = GUIDE_ICONS[step.icon];
        return (
          <li key={step.title} className="flex items-start gap-3">
            <span
              className={[
                "inline-flex shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary",
                marker === "number"
                  ? "h-7 w-7 text-[13px] leading-[18px] font-medium md:text-[15px]"
                  : "h-9 w-9",
              ].join(" ")}
              aria-hidden="true"
            >
              {marker === "number" ? index + 1 : <Icon className="h-[18px] w-[18px]" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[15px] leading-[24px] font-medium text-text">{step.title}</p>
              <p className="mt-0.5 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                {step.description}
              </p>
            </div>
          </li>
        );
      })}
    </List>
  );
}
