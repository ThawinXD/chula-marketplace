import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";

export const metadata: Metadata = {
  title: "เข้าสู่ระบบ",
};

async function LoginContent({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  return <AuthCard mode="login" errorCode={error} nextPath={next} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <Suspense fallback={<AuthCard mode="login" />}>
      <LoginContent searchParams={props.searchParams} />
    </Suspense>
  );
}
