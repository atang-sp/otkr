
import { getInterfaceText } from "@/i18n/interface-text";
import { Link } from "@/i18n/routing";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ResetPasswordForm } from "./reset-password-form";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const ui = await getInterfaceText();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect("/forgot-password");
  }

  return (
    <div data-auth-screen className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_50%_0%,#38202c_0%,#100d11_55%)] px-6 py-12 text-stone-100">
      <div className="w-full max-w-md">
        <Link href="/login" className="text-2xl font-black tracking-tight text-rose-300">OTKr</Link>
        <p className="mt-12 text-xs font-bold tracking-[0.25em] text-rose-300 uppercase">{ui("Parity.recovery")}</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">{ui("Parity.newPassword")}</h1>
        <p className="mt-4 text-sm leading-relaxed text-stone-400">{ui("Mobile.passwordInstructions")}</p>
        <div className="mt-9"><ResetPasswordForm /></div>
      </div>
    </div>
  );
}
