import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { UploadForm } from "./upload-form";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
  title: "New Post · OTKr",
  description: "Share photography or artwork with the OTKr community.",
};

export default async function UploadPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/upload");
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-8">
      {/* Back button & Header */}
      <div className="mb-6 space-y-2">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Explore
        </Link>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Create New Post
        </h1>
        <p className="text-sm text-muted-foreground">
          Share your spanking / OTK art and photography with the community.
        </p>
      </div>

      <div className="bg-card border border-border/60 rounded-2xl p-6 sm:p-8 shadow-sm">
        <UploadForm />
      </div>
    </div>
  );
}
