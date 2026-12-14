import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";

export const metadata: Metadata = {
  title: "สมัครสมาชิก",
};

async function SignupContent({ searchParams }: Pick<PageProps<"/signup">, "searchParams">) {
  const params = await searchParams;
  const error = Array.isArray(params.error) ? params.error[0] : params.error;
  const next = Array.isArray(params.next) ? params.next[0] : params.next;
  return <AuthCard mode="signup" errorCode={error} nextPath={next} />;
}

export default function SignupPage(props: PageProps<"/signup">) {
  return (
    <Suspense fallback={<AuthCard mode="signup" />}>
      <SignupContent searchParams={props.searchParams} />
    </Suspense>
  );
}
