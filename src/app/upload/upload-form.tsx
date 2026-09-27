"use client";

import { useState, useTransition, useRef, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { createPost } from "./actions";
import { prepareImageUpload } from "@/lib/prepare-image-upload";
import { UploadCloud, X, Image as ImageIcon, Check, Loader2 } from "lucide-react";

const PRESET_TAGS = ["spanking", "otk", "paddle", "cane", "discipline", "corner", "manual"];

import { Database } from "@/lib/supabase/types";

export function UploadForm({ asks = [], isPremium = false }: { asks?: (Database['public']['Tables']['asks']['Row'] & { profiles?: { username: string, avatar_url: string | null } })[], isPremium?: boolean }) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileDetails, setFileDetails] = useState<{ width?: number; height?: number; sizeStr: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [tags, setTags] = useState<string[]>(["otk"]);
  const [tagInput, setTagInput] = useState("");
  const [isNsfw, setIsNsfw] = useState(true);
  const [visibility, setVisibility] = useState("public");

  useEffect(() => {
    const saved = localStorage.getItem("otkr_last_visibility");
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVisibility(saved);
    }
  }, []);

  const handleVisibilityChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    setVisibility(val);
    localStorage.setItem("otkr_last_visibility", val);
  };
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isPreparing, setIsPreparing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleFileSelect(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please select a valid JPG, PNG, or WebP image.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("Image size exceeds 20MB limit.");
      return;
    }

    setError(null);
    setSelectedFile(file);

    const sizeStr = (file.size / (1024 * 1024)).toFixed(2) + " MB";
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);

    // 计算原始图片尺寸
    const img = new window.Image();
    img.onload = () => {
      setFileDetails({
        width: img.naturalWidth,
        height: img.naturalHeight,
        sizeStr,
      });
    };
    img.src = objectUrl;
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  }

  function handleAddTag(tagText: string) {
    const clean = tagText.replace(/^[#\s]+/, "").trim().toLowerCase();
    if (clean && !tags.includes(clean) && tags.length < 10) {
      setTags([...tags, clean]);
    }
    setTagInput("");
  }

  function handleRemoveTag(tagToRemove: string) {
    setTags(tags.filter((t) => t !== tagToRemove));
  }

  function togglePresetTag(preset: string) {
    if (tags.includes(preset)) {
      handleRemoveTag(preset);
    } else if (tags.length < 10) {
      setTags([...tags, preset]);
    }
  }

  function handleClearImage() {
    setSelectedFile(null);
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }
    setFileDetails(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile && asks.length === 0 && !caption.trim()) {
      setError("Please select an image or add a caption.");
      return;
    }

    setError(null);
    setIsPreparing(true);
    try {
      const formData = new FormData();
      if (selectedFile) {
        const preparedFile = await prepareImageUpload(selectedFile, 1920);
        formData.append("image", preparedFile);
      }
      formData.append("caption", caption);
      formData.append("tags", tags.join(","));
      formData.append("is_nsfw", isNsfw ? "true" : "false");
      formData.append("visibility", visibility);
      if (asks.length > 0) {
        formData.append("ask_ids", asks.map((a) => a.id).join(","));
      }
      startTransition(async () => {
        try {
          const result = await createPost(formData);
          if (result?.error) setError(result.error);
        } catch {
          setError("Failed to publish the image. Please try again.");
        }
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not prepare the image.");
    } finally {
      setIsPreparing(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="text-sm bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-lg flex items-center justify-between">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-destructive/60 hover:text-destructive"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {asks && asks.length > 0 && (
        <div className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
          <Label className="text-sm font-medium">Answering {asks.length} question(s):</Label>
          <div className="space-y-3">
            {asks.map((ask) => (
              <div key={ask.id} className="bg-card/60 p-3 rounded-lg border border-border/60">
                <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                  <span className="font-semibold text-foreground">
                    {ask.is_anonymous || !ask.profiles ? 'Anonymous' : `@${ask.profiles.username}`}
                  </span>
                  <span>asked:</span>
                </div>
                <p className="text-sm">{ask.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 拖拽/点击上传区域 */}
      {!previewUrl ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-border/70 hover:border-rose-500/60 transition-colors duration-200 rounded-2xl p-10 text-center cursor-pointer bg-card/40 flex flex-col items-center justify-center gap-3"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files[0]) {
                handleFileSelect(e.target.files[0]);
              }
            }}
          />
          <div className="w-14 h-14 rounded-full bg-rose-500/10 text-rose-400 flex items-center justify-center">
            <UploadCloud className="w-7 h-7" />
          </div>
          <div>
            <p className="font-medium text-foreground text-base">
              Click to select an image, or drag & drop
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              Supports JPG, PNG, WebP up to 20MB. Automatically compressed to WebP.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="relative rounded-2xl overflow-hidden bg-stone-900 border border-border/60 flex items-center justify-center max-h-[500px]">
            <Image
              src={previewUrl}
              alt="Preview"
              width={fileDetails?.width || 800}
              height={fileDetails?.height || 600}
              className="max-h-[500px] w-auto h-auto object-contain rounded-xl"
              unoptimized
            />
            <button
              type="button"
              onClick={handleClearImage}
              className="absolute top-3 right-3 p-2 bg-black/70 hover:bg-black text-white rounded-full transition-colors backdrop-blur-sm"
              title="Remove image"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {fileDetails && (
            <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
              <span className="flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-rose-400" />
                {fileDetails.width} × {fileDetails.height} px
              </span>
              <span>{fileDetails.sizeStr}</span>
            </div>
          )}
        </div>
      )}

      {/* Caption 描述说明 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="caption" className="text-sm font-medium flex items-center gap-2">
            Text / Caption 
            {!selectedFile && <span className="text-rose-500 text-xs">(Required for text-only posts)</span>}
          </Label>
          <span className={`text-xs ${caption.length > (isPremium ? 10000 : 300) ? 'text-destructive font-bold' : 'text-muted-foreground'}`}>
            {caption.length} / {isPremium ? 10000 : 300}
          </span>
        </div>
        <textarea
          id="caption"
          rows={selectedFile ? 3 : 8}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          maxLength={isPremium ? 10000 : 300}
          placeholder={selectedFile ? "Add context, roleplay background, or instructions..." : "Write a session report, story, or thoughts..."}
          className="w-full rounded-xl border border-input bg-card/50 px-3.5 py-2.5 text-sm transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 resize-none text-foreground placeholder:text-muted-foreground"
        />
        {!isPremium && caption.length >= 280 && (
          <p className="text-xs text-rose-500">
            Reach the 300 character limit? Upgrade to Premium to write long-form stories up to 10,000 characters!
          </p>
        )}
      </div>

      {/* 标签 Tags 输入 */}
      <div className="space-y-2.5">
        <Label className="text-sm font-medium">Tags</Label>

        {/* 预设快捷标签 */}
        <div className="flex flex-wrap gap-1.5">
          {PRESET_TAGS.map((tag) => {
            const isSelected = tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => togglePresetTag(tag)}
                className={`px-2.5 py-1 text-xs rounded-full border transition-colors flex items-center gap-1 ${
                  isSelected
                    ? "bg-rose-500/20 border-rose-500/50 text-rose-300 font-medium"
                    : "bg-muted/40 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {isSelected && <Check className="w-3 h-3" />}
                #{tag}
              </button>
            );
          })}
        </div>

        {/* 当前选中标签与自定义输入 */}
        <div className="flex flex-wrap items-center gap-2 p-2 border border-input rounded-xl bg-card/30 min-h-[44px]">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 text-xs font-mono bg-rose-500/15 text-rose-300 px-2 py-1 rounded-md border border-rose-500/30"
            >
              #{tag}
              <button
                type="button"
                onClick={() => handleRemoveTag(tag)}
                className="hover:text-rose-100"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}

          {tags.length < 10 && (
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === "," || e.key === " ") {
                  e.preventDefault();
                  handleAddTag(tagInput);
                }
              }}
              onBlur={() => {
                if (tagInput.trim()) handleAddTag(tagInput);
              }}
              placeholder={tags.length === 0 ? "Add tags (press Enter)..." : "Add more..."}
              className="flex-1 min-w-[120px] bg-transparent text-sm outline-none placeholder:text-muted-foreground text-foreground px-1"
            />
          )}
        </div>
      </div>

      {/* Visibility Selector */}
      <div className="space-y-2">
        <Label className="text-sm font-semibold">Post Visibility</Label>
        <select
          value={visibility}
          onChange={handleVisibilityChange}
          className="w-full h-10 px-3 rounded-lg border border-border/50 bg-background/50 text-sm focus:outline-none focus:ring-1 focus:ring-rose-500/50"
        >
          <option value="public">Public (Everyone)</option>
          <option value="followers_only">Followers Only</option>
          <option value="mutuals_only">Mutuals Only (You follow each other)</option>
          <option value="private">Private (Only You)</option>
        </select>
      </div>

      {/* NSFW 选项 */}
      <div className="flex items-start gap-3 p-3.5 rounded-xl bg-card/40 border border-border/50">
        <input
          id="is_nsfw"
          type="checkbox"
          checked={isNsfw}
          onChange={(e) => setIsNsfw(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-border text-rose-500 focus:ring-rose-500/40 bg-transparent"
        />
        <div className="text-xs space-y-0.5">
          <Label htmlFor="is_nsfw" className="font-medium text-foreground cursor-pointer">
            Mark as Sensitive Content (NSFW)
          </Label>
          <p className="text-muted-foreground">
            OTKr is a consent-based subculture community. Erotic or corporal punishment images should remain marked.
          </p>
        </div>
      </div>

      {/* 操作按钮 */}
      <div className="flex items-center gap-3 pt-2">
        <Link
          href="/"
          className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          Cancel
        </Link>
        <Button
          type="submit"
          disabled={(!selectedFile && asks.length === 0 && !caption.trim()) || isPending || isPreparing}
          className="flex-1 bg-rose-500 hover:bg-rose-600 text-white gap-2 font-medium"
        >
          {isPending || isPreparing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Compressing & Publishing…
            </>
          ) : (
            "Publish to Feed"
          )}
        </Button>
      </div>
    </form>
  );
}
