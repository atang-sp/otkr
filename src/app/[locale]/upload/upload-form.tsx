"use client";
import { useInterfaceText, useInterfaceError } from "@/hooks/use-interface-text";


import { useState, useTransition, useRef, useEffect } from "react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { createPost } from "./actions";
import { prepareImageUpload } from "@/lib/prepare-image-upload";
import { MarkdownContent } from "@/components/markdown-content";
import {
  UploadCloud,
  X,
  Image as ImageIcon,
  Check,
  Loader2,
  BookOpen,
  Bold,
  Italic,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Minus,
  Eye,
  PenTool,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Database } from "@otkr/types";
import { normalizeTags, normalizeVisibility, validatePostInput } from "@otkr/api";
import { useReaderPreferences } from "@/components/user-preferences";

const PRESET_TAGS = ["spanking", "otk", "paddle", "cane", "discipline", "corner", "manual"];

export function UploadForm({
  asks = [],
  isPremium = false,
}: {
  asks?: (Database['public']['Functions']['get_inbox_asks']['Returns'][number] & { profiles?: { username: string; avatar_url: string | null } | null })[];
  isPremium?: boolean;
}) {
  const ui = useInterfaceText();

  const t = useTranslations("Upload");
  const [mode, setMode] = useState<"photo" | "article">("photo");
  const [title, setTitle] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileDetails, setFileDetails] = useState<{ width?: number; height?: number; sizeStr: string } | null>(null);
  const [caption, setCaption] = useState("");
  const [articleTab, setArticleTab] = useState<"write" | "preview">("write");
  const [tags, setTags] = useState<string[]>(["otk"]);
  const [tagInput, setTagInput] = useState("");
  const [isNsfw, setIsNsfw] = useState(true);
  const [visibility, setVisibility] = useState("public");
  const { settings, update } = useReaderPreferences();
  const visibilityEdited = useRef(false);

  const errorText = useInterfaceError();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isPreparing, setIsPreparing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const maxContentLength = isPremium ? 50000 : 10000;
  const wordCount = caption.trim() ? caption.trim().replace(/\s+/g, " ").length : 0;
  const estimatedReadingMinutes = Math.max(1, Math.ceil(wordCount / 300));

  useEffect(() => {
    if (settings && !visibilityEdited.current) setVisibility(settings.default_post_visibility);
  }, [settings]);

  const handleVisibilityChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const value = normalizeVisibility(e.target.value);
    visibilityEdited.current = true;
    setVisibility(value);
    try { await update({ default_post_visibility: value }); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not remember this preference."); }
  };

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
    setTags(normalizeTags([...tags, tagText]));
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

  function insertFormatting(prefix: string, suffix = "", defaultText = "") {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = caption.substring(start, end) || defaultText;
    const replacement = `${prefix}${selected}${suffix}`;
    const newCaption = caption.substring(0, start) + replacement + caption.substring(end);
    setCaption(newCaption);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + prefix.length,
        start + prefix.length + selected.length
      );
    }, 0);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selectedFile && !caption.trim()) {
      setError(ui('Upload.captionPlaceholderTextOnly'));
      return;
    }

    setError(null);
    setIsPreparing(true);
    try {
      validatePostInput({ title, caption, tags, visibility, is_nsfw: isNsfw }, { hasImage: !!selectedFile, isPremium });
      const formData = new FormData();
      if (title.trim()) {
        formData.append("title", title.trim());
      }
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
          setError("Failed to publish the post. Please try again.");
        }
      });
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not prepare the post.");
    } finally {
      setIsPreparing(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <div className="text-sm bg-destructive/10 border border-destructive/20 text-destructive px-4 py-3 rounded-xl flex items-center justify-between">
          <span>{errorText(error)}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-destructive/60 hover:text-destructive"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Mode Switcher: Photo Post vs Long-form Article */}
      <div className="flex p-1 bg-muted/40 rounded-2xl border border-border/60">
        <button
          type="button"
          onClick={() => setMode("photo")}
          className={cn(
            "flex-1 py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer",
            mode === "photo"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <ImageIcon className="w-4 h-4 text-rose-500" />
          <span>{t("modePhoto")}</span>
        </button>
        <button
          type="button"
          onClick={() => setMode("article")}
          className={cn(
            "flex-1 py-2.5 px-4 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer",
            mode === "article"
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          <BookOpen className="w-4 h-4 text-purple-400" />
          <span>{t("modeArticle")}</span>
        </button>
      </div>

      {asks && asks.length > 0 && (
        <div className="space-y-4 bg-muted/20 p-4 rounded-xl border border-border/50">
          <Label className="text-sm font-medium">{ui('Chat.selectedCount', { count: asks.length })}</Label>
          <div className="space-y-3">
            {asks.map((ask) => (
              <div key={ask.id} className="bg-card/60 p-3 rounded-lg border border-border/60">
                <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
                  <span className="font-semibold text-foreground">
                    {ask.is_anonymous || !ask.profiles ? ui('Chat.anonymous') : `@${ask.profiles.username}`}
                  </span>
                  <span>{ui("Parity.asked")}</span>
                </div>
                <p className="text-sm">{ask.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Article Mode: Title Input */}
      {mode === "article" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="title" className="text-sm font-semibold">
              {t("articleTitle")}
            </Label>
            <span className="text-xs text-muted-foreground">{title.length} / 200</span>
          </div>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder={t("articleTitlePlaceholder")}
            className="w-full h-11 px-4 rounded-xl border border-input bg-card/40 text-foreground font-semibold text-base placeholder:text-muted-foreground outline-none focus-visible:border-rose-500 focus-visible:ring-2 focus-visible:ring-rose-500/20 transition-all"
          />
        </div>
      )}

      {/* Photo Mode: Image Upload Area (Always visible in photo mode) */}
      {mode === "photo" && (
        <div>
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
                  {t("selectImage")}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {t("supportFormats")}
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
                  className="absolute top-3 right-3 p-2 bg-black/70 hover:bg-black text-white rounded-full transition-colors backdrop-blur-sm cursor-pointer"
                  title={t("removeImage")}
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
        </div>
      )}

      {/* Article Content or Photo Caption with Markdown Formatting Toolbar */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="caption" className="text-sm font-semibold flex items-center gap-2">
            <span>{mode === "article" ? t("articleContent") : t("textCaption")}</span>
            {!selectedFile && <span className="text-rose-500 text-xs font-normal">{t("requiredForTextOnly")}</span>}
          </Label>

          <div className="flex items-center gap-3">
            {mode === "article" && wordCount > 0 && (
              <span className="text-xs text-muted-foreground">
                {t("wordsCount", { count: wordCount })} · {t("readingTime", { minutes: estimatedReadingMinutes })}
              </span>
            )}
            <span
              className={cn(
                "text-xs",
                caption.length > maxContentLength ? "text-destructive font-bold" : "text-muted-foreground"
              )}
            >
              {caption.length} / {maxContentLength}
            </span>
          </div>
        </div>

        {/* Toolbar & Tabs */}
        <div className="border border-border/70 rounded-2xl bg-card/40 overflow-hidden focus-within:border-rose-500/80 focus-within:ring-2 focus-within:ring-rose-500/20 transition-all">
          <div className="flex items-center justify-between px-3 py-2 border-b border-border/50 bg-muted/30">
            {/* Markdown Quick Tools */}
            <div className="flex items-center gap-1 overflow-x-auto">
              <button
                type="button"
                onClick={() => insertFormatting("**", "**", "加粗文字")}
                title={t("toolBold")}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting("*", "*", "斜体文字")}
                title={t("toolItalic")}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <Italic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting("\n### ", "\n", "小标题")}
                title={t("toolHeading")}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <Heading3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting("\n> ", "\n", "家规或引用")}
                title={t("toolQuote")}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <Quote className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting("\n- ", "\n", "列表项")}
                title={t("toolList")}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting("\n1. ", "\n", "步骤")}
                title={t("toolNumList")}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <ListOrdered className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting("\n\n---\n\n")}
                title={t("toolDivider")}
                className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>

            {/* Edit vs Preview Toggle */}
            <div className="flex items-center gap-1 bg-muted/60 p-0.5 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setArticleTab("write")}
                className={cn(
                  "flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium",
                  articleTab === "write"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <PenTool className="w-3.5 h-3.5" />
                <span>{t("editTab")}</span>
              </button>
              <button
                type="button"
                onClick={() => setArticleTab("preview")}
                className={cn(
                  "flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors cursor-pointer font-medium",
                  articleTab === "preview"
                    ? "bg-background text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>{t("previewTab")}</span>
              </button>
            </div>
          </div>

          {articleTab === "write" ? (
            <textarea
              ref={textareaRef}
              id="caption"
              rows={mode === "article" ? 14 : selectedFile ? 4 : 8}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={maxContentLength}
              placeholder={
                mode === "article"
                  ? t("articleContentPlaceholder")
                  : selectedFile
                  ? t("captionPlaceholderWithImage")
                  : t("captionPlaceholderTextOnly")
              }
              className="w-full p-4 bg-transparent text-sm leading-relaxed outline-none resize-y text-foreground placeholder:text-muted-foreground font-sans min-h-[140px]"
            />
          ) : (
            <div className="p-5 min-h-[220px] max-h-[500px] overflow-y-auto bg-card/20">
              {caption.trim() ? (
                <div>
                  {title.trim() && (
                    <h1 className="text-xl sm:text-2xl font-bold text-foreground mb-4 pb-2 border-b border-border/50">
                      {title}
                    </h1>
                  )}
                  <MarkdownContent content={caption} />
                </div>
              ) : (
                <div className="text-center py-12 text-muted-foreground text-sm">
                  <p>{t("emptyPreview")}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Article Mode: Optional Cover / Illustration Image */}
      {mode === "article" && (
        <div className="space-y-2.5 bg-muted/20 p-4 rounded-2xl border border-border/50">
          <div className="flex items-center justify-between">
            <div>
              <Label className="text-sm font-semibold flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-purple-400" />
                <span>{t("coverImageOptional")}</span>
              </Label>
              <p className="text-xs text-muted-foreground mt-0.5">{t("coverImageDesc")}</p>
            </div>
          </div>

          {!previewUrl ? (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="border border-dashed border-border/70 hover:border-purple-400/60 rounded-xl p-6 text-center cursor-pointer bg-card/30 flex items-center justify-center gap-3 transition-colors"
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
              <UploadCloud className="w-5 h-5 text-purple-400" />
              <span className="text-sm text-foreground/80 font-medium">{t("selectImage")}</span>
            </div>
          ) : (
            <div className="relative rounded-xl overflow-hidden bg-stone-900 border border-border/60 max-h-[300px] flex items-center justify-center">
              <Image
                src={previewUrl}
                alt="Cover Preview"
                width={fileDetails?.width || 800}
                height={fileDetails?.height || 600}
                className="max-h-[300px] w-auto h-auto object-contain rounded-lg"
                unoptimized
              />
              <button
                type="button"
                onClick={handleClearImage}
                className="absolute top-2 right-2 p-1.5 bg-black/70 hover:bg-black text-white rounded-full transition-colors backdrop-blur-sm cursor-pointer"
                title={t("removeImage")}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tags Input */}
      <div className="space-y-2.5">
        <Label className="text-sm font-semibold">{t("tags")}</Label>

        {/* Preset quick tags */}
        <div className="flex flex-wrap gap-1.5">
          {PRESET_TAGS.map((tag) => {
            const isSelected = tags.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => togglePresetTag(tag)}
                className={cn(
                  "px-2.5 py-1 text-xs rounded-full border transition-colors flex items-center gap-1 cursor-pointer",
                  isSelected
                    ? "bg-rose-500/20 border-rose-500/50 text-rose-300 font-medium"
                    : "bg-muted/40 border-border/60 text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
              >
                {isSelected && <Check className="w-3 h-3" />}
                #{tag}
              </button>
            );
          })}
        </div>

        {/* Selected tags & custom tag entry */}
        <div className="flex flex-wrap items-center gap-2 p-2.5 border border-input rounded-xl bg-card/30 min-h-[44px]">
          {tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 text-xs font-mono bg-rose-500/15 text-rose-300 px-2 py-1 rounded-md border border-rose-500/30"
            >
              #{tag}
              <button
                type="button"
                onClick={() => handleRemoveTag(tag)}
                className="hover:text-rose-100 cursor-pointer"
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
              placeholder={tags.length === 0 ? t("addTagsPlaceholder") : t("addMore")}
              className="flex-1 min-w-[120px] bg-transparent text-sm outline-none placeholder:text-muted-foreground text-foreground px-1"
            />
          )}
        </div>
      </div>

      {/* Visibility Selector */}
      <div className="space-y-2">
        <Label className="text-sm font-semibold">{t("postVisibility")}</Label>
        <select
          value={visibility}
          onChange={handleVisibilityChange}
          className="w-full h-10 px-3 rounded-xl border border-border/50 bg-background/50 text-sm focus:outline-none focus:ring-1 focus:ring-rose-500/50"
        >
          <option value="public">{t("visibilityPublic")}</option>
          <option value="followers_only">{t("visibilityFollowers")}</option>
          <option value="mutuals_only">{t("visibilityMutuals")}</option>
          <option value="private">{t("visibilityPrivate")}</option>
        </select>
      </div>

      {/* NSFW Option */}
      <div className="flex items-start gap-3 p-3.5 rounded-xl bg-card/40 border border-border/50">
        <input
          id="is_nsfw"
          type="checkbox"
          checked={isNsfw}
          onChange={(e) => setIsNsfw(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-border text-rose-500 focus:ring-rose-500/40 bg-transparent cursor-pointer"
        />
        <div className="text-xs space-y-0.5">
          <Label htmlFor="is_nsfw" className="font-semibold text-foreground cursor-pointer">
            {t("markNsfw")}
          </Label>
          <p className="text-muted-foreground">
            {t("nsfwDesc")}
          </p>
        </div>
      </div>

      {/* Submit and Cancel Actions */}
      <div className="flex items-center gap-3 pt-2">
        <Link
          href="/"
          className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          {t("cancel")}
        </Link>
        <Button
          type="submit"
          disabled={(!selectedFile && !caption.trim()) || isPending || isPreparing}
          className="flex-1 bg-rose-500 hover:bg-rose-600 text-white gap-2 font-medium cursor-pointer rounded-xl h-11"
        >
          {isPending || isPreparing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {t("publishing")}
            </>
          ) : (
            t("publishToFeed")
          )}
        </Button>
      </div>
    </form>
  );
}
