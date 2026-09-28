import React, { useRef } from "react";
import { BottleFieldSchema } from "./BottleRenderer";
import { Button } from "@/components/ui/button";
import * as htmlToImage from "html-to-image";
import { QRCodeSVG } from "qrcode.react";

interface BottleResultCardProps {
  title: string;
  schema: BottleFieldSchema[];
  answers: Record<string, any>;
  colorHex?: string;
  username?: string;
  inviteCode?: string | null;
}

export function BottleResultCard({
  title,
  schema,
  answers,
  colorHex = "#FF69B4",
  username = "Someone",
  inviteCode,
}: BottleResultCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);

  const handleExport = async () => {
    if (!cardRef.current) return;
    try {
      const dataUrl = await htmlToImage.toPng(cardRef.current, { quality: 1 });
      const link = document.createElement("a");
      link.download = `${title}-bottle.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error("Error exporting image", err);
    }
  };

  return (
    <div className="space-y-4 max-w-md mx-auto">
      <div
        ref={cardRef}
        className="relative bg-zinc-50 dark:bg-zinc-900 border-2 border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-xl overflow-hidden"
      >
        {/* Background "Liquid" effect using absolute positioning */}
        <div
          className="absolute bottom-0 left-0 right-0 opacity-20 pointer-events-none"
          style={{
            height: "60%",
            backgroundColor: colorHex,
            borderRadius: "40% 40% 0 0 / 10% 10% 0 0",
            filter: "blur(20px)",
          }}
        />

        <div className="relative z-10 space-y-6">
          <div className="text-center pb-4 border-b border-zinc-200 dark:border-zinc-700">
            <h2 className="text-2xl font-black text-zinc-800 dark:text-zinc-100 mb-1">{title}</h2>
            <p className="text-sm font-medium text-zinc-500">Filled by {username}</p>
          </div>

          <div className="space-y-5">
            {schema.map((field) => (
              <div key={field.fieldId} className="space-y-2">
                <h3 className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
                  {field.label}
                </h3>
                
                {field.type === "slider" && (
                  <div className="w-full bg-zinc-200 dark:bg-zinc-800 rounded-full h-3 overflow-hidden relative">
                    <div
                      className="absolute top-0 left-0 h-full rounded-full transition-all"
                      style={{
                        width: `${Math.min(
                          Math.max(
                            (((answers[field.fieldId] as number) || 0) - (field.min || 0)) /
                              ((field.max || 100) - (field.min || 0)) * 100,
                            0
                          ),
                          100
                        )}%`,
                        backgroundColor: colorHex,
                      }}
                    />
                  </div>
                )}

                {field.type === "tags" && (
                  <div className="flex flex-wrap gap-1.5">
                    {field.options?.map((opt) => {
                      const isSelected = (answers[field.fieldId] as string[])?.includes(opt);
                      if (!isSelected) return null; // only show selected tags
                      return (
                        <span
                          key={opt}
                          className="px-2.5 py-0.5 text-xs font-semibold rounded-full"
                          style={{
                            backgroundColor: `${colorHex}33`, // 20% opacity
                            color: colorHex,
                            border: `1px solid ${colorHex}`,
                          }}
                        >
                          {opt}
                        </span>
                      );
                    })}
                    {(!(answers[field.fieldId] as string[])?.length) && (
                      <span className="text-xs text-zinc-400 italic">None selected</span>
                    )}
                  </div>
                )}

                {field.type === "text" && (
                  <p className="text-sm text-zinc-800 dark:text-zinc-200 bg-white dark:bg-zinc-950 p-2 rounded-md border shadow-sm">
                    {answers[field.fieldId] || <span className="text-zinc-400 italic">Empty</span>}
                  </p>
                )}
              </div>
            ))}
          </div>

          {inviteCode && (
            <div className="pt-6 border-t border-zinc-200 dark:border-zinc-700 flex flex-col items-center gap-3">
              <div className="bg-white p-2 rounded-xl">
                <QRCodeSVG 
                  value={`${typeof window !== 'undefined' ? window.location.origin : 'https://otkr.com'}/register?code=${inviteCode}`}
                  size={80}
                  level="L"
                  includeMargin={false}
                />
              </div>
              <div className="text-center">
                <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                  我的 XP 契合度测试
                </p>
                <p className="text-xs text-zinc-500 font-medium mt-1">
                  扫码或使用邀请码 <span className="font-mono text-rose-500 font-bold bg-rose-50 dark:bg-rose-950 px-1 py-0.5 rounded">{inviteCode}</span> 加入 otkr 匹配
                </p>
              </div>
            </div>
          )}
          {!inviteCode && (
            <div className="pt-6 text-center text-xs text-zinc-400 font-medium">
              Generated via OTKr
            </div>
          )}
        </div>
      </div>

      <Button onClick={handleExport} className="w-full" variant="outline">
        Export as Image
      </Button>
    </div>
  );
}
