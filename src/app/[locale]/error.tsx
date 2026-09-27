"use client";

import { useEffect } from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import { useParams } from "next/navigation";

export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const params = useParams();
  const locale = (params?.locale as string) || "en";

  useEffect(() => {
    console.error("Application error in locale segment:", error);
  }, [error]);

  const isZh = locale === "zh";

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 py-12 text-center">
      <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mb-4">
        <AlertCircle className="w-6 h-6" />
      </div>
      <h2 className="text-xl font-bold text-foreground mb-2">
        {isZh ? "页面加载遇到问题" : "Something went wrong"}
      </h2>
      <p className="text-sm text-muted-foreground mb-6 max-w-sm">
        {isZh
          ? "内容加载时出现异常，请点击下方重试按钮刷新。"
          : "An unexpected error occurred while loading this section. Please click retry to reload."}
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium transition-colors shadow-sm cursor-pointer"
      >
        <RotateCcw className="w-4 h-4" />
        <span>{isZh ? "重试" : "Try again"}</span>
      </button>
    </div>
  );
}
