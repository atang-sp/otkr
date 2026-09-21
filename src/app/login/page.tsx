import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; error?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const redirectUrl = params.redirect || "/";
  const error = params.error;
  const notice = params.notice;

  return (
    <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold">
            <span className="text-rose-400">OTK</span>r
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            A private community for spanking enthusiasts
          </p>
        </div>

        {notice && (
          <div className="mb-4 text-sm bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-3.5 py-2.5 rounded-lg">
            {notice}
          </div>
        )}

        <Card className="border-border/40">
          <CardHeader>
            <CardTitle className="text-lg">Welcome back</CardTitle>
            <CardDescription>Sign in to your OTKr account</CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm redirectUrl={redirectUrl} initialError={error} />
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground mt-4">
          New here?{" "}
          <Link
            href="/register"
            className="text-rose-400 hover:text-rose-300 underline underline-offset-4"
          >
            Use an invite code
          </Link>
        </p>
      </div>
    </div>
  );
}
