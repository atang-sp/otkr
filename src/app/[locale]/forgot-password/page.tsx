
import { getInterfaceText } from "@/i18n/interface-text";
import { Link } from "@/i18n/routing";
import { ForgotPasswordForm } from "./forgot-password-form";

export default async function ForgotPasswordPage() {
  const ui = await getInterfaceText();

  return (
    <div data-auth-screen className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_50%_0%,#38202c_0%,#100d11_55%)] px-6 py-12 text-stone-100">
      <div className="w-full max-w-md">
        <Link href="/login" className="text-2xl font-black tracking-tight text-rose-300">OTKr</Link>
        <p className="mt-12 text-xs font-bold tracking-[0.25em] text-rose-300 uppercase">{ui("Parity.recovery")}</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">{ui("Auth.forgotPassword")}</h1>
        <p className="mt-4 text-sm leading-relaxed text-stone-400">
          {ui("Parity.resetDesc")}</p>
        <div className="mt-9"><ForgotPasswordForm /></div>
        <Link href="/login" className="mt-8 inline-block text-sm text-rose-300 hover:text-rose-200">{ui("Auth.signIn")}</Link>
      </div>
    </div>
  );
}
