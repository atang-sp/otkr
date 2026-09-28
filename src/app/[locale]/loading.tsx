import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <div className="flex w-full h-[60vh] items-center justify-center">
      <Loader2 className="w-8 h-8 animate-spin text-rose-500/70" />
    </div>
  );
}
