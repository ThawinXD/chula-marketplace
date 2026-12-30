"use client";

import {
  AlertTriangle,
  BadgeCheck,
  ChevronLeft,
  Image as ImageIcon,
  Lock,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteBanner } from "@/components/layout/site-banner";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Badge } from "@/components/ui/badge";
import { BrandMark } from "@/components/ui/brand-icons";
import { buttonClasses } from "@/components/ui/button";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { GUIDE_HREF, GUIDE_TITLE } from "@/content/guide";
import { AUTH_COPY, googleButtonLabel } from "@/lib/copy/auth";
import { loginErrorCopy } from "@/lib/copy/errors";
import { sanitizeReturnTo } from "@/lib/format";
import { DesktopBrandPanel } from "./desktop-brand-panel";

export interface AuthCardProps {
  mode: "login" | "signup";
  errorCode?: string | null;
  nextPath?: string | null;
}

const LINK_FOCUS =
  "rounded-[4px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/**
 * Leaves the auth screen: back to the previous page of this site when there is
 * one, otherwise to the listings.
 */
function useLeaveAuth(): () => void {
  const router = useRouter();
  return () => {
    let sameOriginReferrer = false;
    try {
      sameOriginReferrer =
        document.referrer !== "" && new URL(document.referrer).origin === window.location.origin;
    } catch {
      sameOriginReferrer = false;
    }
    if (sameOriginReferrer && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };
}

function ErrorNotice({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-[12px] bg-danger-soft p-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]"
    >
      <AlertTriangle className="h-5 w-5 shrink-0 text-danger" aria-hidden="true" />
      <p className="min-w-0 flex-1">{message}</p>
    </div>
  );
}

function HelpLinks({ className = "" }: { className?: string }) {
  return (
    <p className={className}>
      <Link href={GUIDE_HREF} className={`text-primary underline underline-offset-2 ${LINK_FOCUS}`}>
        {GUIDE_TITLE}
      </Link>
      {" · "}
      <Link href="/legal/terms" className={`text-primary underline underline-offset-2 ${LINK_FOCUS}`}>
        {AUTH_COPY.terms}
      </Link>
      {" · "}
      <Link href="/legal/privacy" className={`text-primary underline underline-offset-2 ${LINK_FOCUS}`}>
        {AUTH_COPY.privacy}
      </Link>
    </p>
  );
}

interface ScreenProps {
  errorMessage: string | null;
  googleHref: string;
  googleLabel: string;
  isOffline: boolean;
}

/** Login: full-bleed mobile screen, and the split layout with a card on desktop. */
function LoginScreen({
  errorMessage,
  googleHref,
  googleLabel,
  isOffline,
  className,
}: ScreenProps & { className: string }) {
  const leave = useLeaveAuth();

  return (
    <div className={`flex-1 flex-col lg:flex-row ${className}`}>
      <DesktopBrandPanel />

      <div className="flex min-w-0 flex-1 flex-col bg-surface lg:bg-bg">
        <SiteBanner />

        <main className="flex flex-1 flex-col lg:items-center lg:justify-center lg:gap-4 lg:px-8 lg:py-6">
        <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col lg:mx-0 lg:w-[440px] lg:max-w-none lg:flex-none">
          <div className="lg:hidden">
            <div className="px-2 py-1">
              <button
                type="button"
                onClick={leave}
                aria-label={AUTH_COPY.closeLabel}
                className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <X className="h-6 w-6" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-3 px-6 pt-4">
              <BrandMark size={64} />
              <p className="text-[26px] leading-[36px] font-bold text-text">{AUTH_COPY.brandName}</p>
              <p className="text-[15px] leading-[24px] text-text-muted">{AUTH_COPY.tagline}</p>
              <div className="grid max-w-[318px] grid-cols-3 gap-3 pt-3" aria-hidden="true">
                {(["bg-info-soft", "bg-primary-soft", "bg-warning-soft"] as const).map((tileBg) => (
                  <div
                    key={tileBg}
                    className={`flex aspect-square items-center justify-center rounded-[16px] text-text-subtle ${tileBg}`}
                  >
                    <ImageIcon className="h-7 w-7 stroke-[1.75]" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="min-h-6 flex-1 lg:hidden" aria-hidden="true" />

          <section
            aria-labelledby="auth-title"
            className="flex flex-col gap-3.5 px-6 pt-4 pb-8 lg:gap-4 lg:rounded-[20px] lg:border lg:border-border lg:bg-surface lg:p-10"
          >
            <h1
              id="auth-title"
              className="sr-only text-[20px] leading-[30px] font-semibold text-text lg:not-sr-only"
            >
              {AUTH_COPY.cardTitle}
            </h1>
            <p className="hidden text-[15px] leading-[22px] text-text-muted lg:block">
              {AUTH_COPY.cardSubtitle}
            </p>

            {errorMessage ? <ErrorNotice message={errorMessage} /> : null}

            <GoogleSignInButton href={googleHref} label={googleLabel} disabled={isOffline} />

            <p className="text-center text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px] lg:hidden">
              ยังไม่มีบัญชี?
              <br />
              ระบบจะสร้างบัญชีให้อัตโนมัติเมื่อเข้าสู่ระบบครั้งแรก
            </p>

            <div className="hidden h-px bg-border lg:block" aria-hidden="true" />

            <ul className="flex flex-col gap-2.5 rounded-[12px] bg-bg p-3.5 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px] lg:gap-4 lg:rounded-none lg:bg-transparent lg:p-0">
              <li className="flex items-start gap-2.5">
                <BadgeCheck className="mt-px h-[18px] w-[18px] shrink-0 text-primary md:mt-0.5" aria-hidden="true" />
                <span>{AUTH_COPY.chulaHint}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Lock className="mt-px h-[18px] w-[18px] shrink-0 text-text-muted md:mt-0.5" aria-hidden="true" />
                <span>
                  {AUTH_COPY.googleDataHint}
                  <span className="lg:hidden"> {AUTH_COPY.noPasswordHint}</span>
                </span>
              </li>
            </ul>

            <Link
              href="/"
              className={buttonClasses({ variant: "ghost", size: "lg", fullWidth: true, className: "lg:hidden" })}
            >
              {AUTH_COPY.browseWithoutLogin}
            </Link>

            <HelpLinks className="text-center text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px] lg:text-left" />
          </section>
        </div>

        <Link
          href="/"
          className={buttonClasses({ variant: "ghost", size: "lg", className: "hidden lg:inline-flex" })}
        >
          {AUTH_COPY.backToListings}
        </Link>
        </main>
      </div>
    </div>
  );
}

/** Sign-up on mobile and tablet: the two-step explainer with a sticky Google button. */
function SignupScreen({
  errorMessage,
  googleHref,
  googleLabel,
  isOffline,
  loginHref,
}: ScreenProps & { loginHref: string }) {
  const leave = useLeaveAuth();

  return (
    <div className="flex flex-1 flex-col bg-bg lg:hidden">
      <header className="sticky top-0 z-30 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 w-full max-w-[520px] items-center gap-1 px-2">
          <button
            type="button"
            onClick={leave}
            aria-label={AUTH_COPY.backLabel}
            className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-text hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          <h1 className="flex-1 truncate text-[17px] leading-[26px] font-semibold text-text">
            {AUTH_COPY.signupTitle}
          </h1>
          <span className="h-10 w-10 shrink-0" aria-hidden="true" />
        </div>
      </header>

      <SiteBanner />

      <main className="flex flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col gap-5 px-4 py-5">
          <h2 className="text-[20px] leading-[30px] font-semibold text-text">{AUTH_COPY.signupHeading}</h2>

          <ol className="flex flex-col gap-4">
            {AUTH_COPY.signupSteps.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3">
                <span
                  className={[
                    "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] leading-[18px] font-medium",
                    index === 0
                      ? "bg-primary text-on-primary"
                      : "border-[1.5px] border-primary bg-surface text-primary",
                  ].join(" ")}
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="text-[15px] leading-[24px] font-medium text-text">{step.title}</p>
                  <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                    {step.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>

          <section
            aria-labelledby="signup-data-title"
            className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-4"
          >
            <h3 id="signup-data-title" className="text-[15px] leading-[24px] font-medium text-text">
              {AUTH_COPY.signupDataTitle}
            </h3>
            <ul className="flex flex-col gap-3 text-[15px] leading-[24px] text-text-muted">
              <li className="flex items-start gap-2.5">
                <User className="mt-[3px] h-[18px] w-[18px] shrink-0 text-text" aria-hidden="true" />
                <span>{AUTH_COPY.signupDataName}</span>
              </li>
              <li className="flex items-start gap-2.5">
                <Lock className="mt-[3px] h-[18px] w-[18px] shrink-0 text-text" aria-hidden="true" />
                <span>{AUTH_COPY.signupDataEmail}</span>
              </li>
            </ul>
          </section>

          <section className="flex flex-col items-start gap-2 rounded-[14px] bg-primary-soft p-4">
            <Badge tone="pink">{AUTH_COPY.verifiedBadge}</Badge>
            <p className="text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
              {AUTH_COPY.verifiedBody}
            </p>
          </section>
        </div>

        <div className="sticky bottom-0 border-t border-border bg-surface px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
          <div className="mx-auto flex w-full max-w-[520px] flex-col gap-3">
            {errorMessage ? <ErrorNotice message={errorMessage} /> : null}
            <GoogleSignInButton href={googleHref} label={googleLabel} disabled={isOffline} />
            <p className="text-center text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
              {AUTH_COPY.haveAccount}{" "}
              <Link href={loginHref} className={`text-primary underline underline-offset-2 ${LINK_FOCUS}`}>
                {AUTH_COPY.loginLink}
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}

/**
 * The login and sign-up screens. Sign-in is Google only: the first Google
 * sign-in creates the account, so desktop shows one screen for both, and
 * mobile sign-up only explains the steps before the same Google flow.
 */
export function AuthCard({ mode, errorCode, nextPath }: AuthCardProps) {
  const { isOffline } = useSiteStatus();
  const safeNext = sanitizeReturnTo(nextPath, "/");
  const googleHref = `/api/auth/google/start?next=${encodeURIComponent(safeNext)}`;
  const errorMessage = loginErrorCopy(errorCode);
  const screenProps: ScreenProps = { errorMessage, googleHref, isOffline, googleLabel: "" };

  if (mode === "signup") {
    const loginHref = safeNext === "/" ? "/login" : `/login?next=${encodeURIComponent(safeNext)}`;
    return (
      <div className="flex min-h-dvh flex-col bg-bg">
        <SignupScreen
          {...screenProps}
          googleLabel={googleButtonLabel(errorCode, AUTH_COPY.googleSignup)}
          loginHref={loginHref}
        />
        <LoginScreen
          {...screenProps}
          googleLabel={googleButtonLabel(errorCode, AUTH_COPY.googleLogin)}
          className="hidden lg:flex"
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col bg-surface lg:bg-bg">
      <LoginScreen
        {...screenProps}
        googleLabel={googleButtonLabel(errorCode, AUTH_COPY.googleLogin)}
        className="flex"
      />
    </div>
  );
}
