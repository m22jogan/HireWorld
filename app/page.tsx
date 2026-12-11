import { redirect } from "next/navigation";
import HireWorld from "@/components/HireWorld";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // If Supabase falls back to the Site URL (redirect URL not on its allowlist),
  // the sign-in code lands here. Hand it to the callback that exchanges it.
  const { code } = await searchParams;
  if (typeof code === "string" && code) redirect(`/auth/callback?code=${encodeURIComponent(code)}`);
  return <HireWorld />;
}
