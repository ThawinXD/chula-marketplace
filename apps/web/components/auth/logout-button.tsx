"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import { clearHeaderProfile } from "@/lib/header-profile";

export function LogoutButton({
  variant = "ghost",
  size = "sm",
  fullWidth = false,
  label = "ออกจากระบบ",
  showIcon = true,
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  label?: string;
  showIcon?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      clearHeaderProfile();
      router.push("/");
      router.refresh();
    }
  }

  return (
    <Button
      variant={variant}
      size={size}
      fullWidth={fullWidth}
      loading={loading}
      onClick={() => void handleLogout()}
    >
      {showIcon ? <LogOut className="h-4 w-4" aria-hidden="true" /> : null}
      <span>{label}</span>
    </Button>
  );
}
