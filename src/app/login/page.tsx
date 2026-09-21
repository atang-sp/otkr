import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { LoginForm } from "./login-form";

export default function LoginPage() {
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

        <Card className="border-border/40">
          <CardHeader>
            <CardTitle className="text-lg">Welcome back</CardTitle>
            <CardDescription>Sign in to your OTKr account</CardDescription>
          </CardHeader>
          <CardContent>
            <LoginForm />
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground mt-4">
          New here?{" "}
          <a
            href="/register"
            className="text-rose-400 hover:text-rose-300 underline underline-offset-4"
          >
            Use an invite code
          </a>
        </p>
      </div>
    </div>
  );
}
