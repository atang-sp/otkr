import { useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { bottleCompatibility, bottleLevel, type BottleSection } from '@otkr/api';
import { bottleText } from '../utils/preference-bottles';
import { useLanguage } from './Language';
import PreferenceBottleGrid from './PreferenceBottleGrid';

const BOTTLE_PATH = 'M35 10 C35 5 40 0 50 0 C60 0 65 5 65 10 V40 C65 45 70 50 80 60 C95 75 100 90 100 110 C100 135 80 150 50 150 C20 150 0 135 0 110 C0 90 5 75 20 60 C30 50 35 45 35 40 V10 Z';
const HIGHLIGHT_PATH = 'M15 110 C15 95 25 80 35 65';

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    const candidate = line + ch;
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lines.push(line);
      line = ch;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function renderPosterPng(params: {
  title: string;
  username?: string;
  matchLine?: string;
  sections: { name: string; items: { label: string; level: number }[] }[];
  color: string;
  footer: string;
  regionLine?: string;
  linkLine?: string;
  theme: 'dark' | 'light';
}): Promise<Blob> {
  const width = 760;
  const padding = 40;
  const cols = 4;
  const cellW = (width - padding * 2) / cols;
  const rowH = 170;
  const dark = params.theme === 'dark';
  const palette = dark
    ? { bg: '#18181b', title: '#ffffff', sub: '#d4d4d8', text: '#fafafa', muted: '#a1a1aa', accent: '#fb7185', highlight: 'rgba(255, 255, 255, 0.5)' }
    : { bg: '#faf8ff', title: '#18181b', sub: '#52525b', text: '#27272a', muted: '#71717a', accent: '#e11d48', highlight: 'rgba(255, 255, 255, 0.85)' };

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return Promise.reject(new Error('Canvas unavailable'));

  let totalHeight = 90;
  if (params.username) totalHeight += 32;
  if (params.matchLine) {
    mctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    totalHeight += wrapLines(mctx, params.matchLine, width - padding * 2).length * 26 + 16;
  }
  for (const section of params.sections) {
    const rows = Math.max(1, Math.ceil(section.items.length / cols));
    totalHeight += 42 + rows * rowH + 16;
  }
  totalHeight += 54 + (params.linkLine ? 22 : 0) + (params.regionLine ? 28 : 0);

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('Canvas unavailable'));
  ctx.scale(scale, scale);

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, width, totalHeight);

  let y = 56;
  ctx.textAlign = 'center';
  ctx.fillStyle = palette.title;
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(params.title, width / 2, y, width - padding * 2);
  y += 34;

  if (params.username) {
    ctx.fillStyle = palette.sub;
    ctx.font = '18px system-ui, -apple-system, sans-serif';
    ctx.fillText(`@${params.username}`, width / 2, y, width - padding * 2);
    y += 30;
  }

  if (params.matchLine) {
    ctx.fillStyle = palette.accent;
    ctx.font = 'bold 18px system-ui, -apple-system, sans-serif';
    const lines = wrapLines(ctx, params.matchLine, width - padding * 2);
    for (const line of lines) {
      ctx.fillText(line, width / 2, y);
      y += 26;
    }
    y += 12;
  }

  const bottleShape = new Path2D(BOTTLE_PATH);
  const highlightShape = new Path2D(HIGHLIGHT_PATH);

  for (const section of params.sections) {
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.text;
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(section.name, padding, y, width - padding * 2);
    y += 24;

    section.items.forEach((item, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = padding + col * cellW + cellW / 2;
      const top = y + row * rowH;

      ctx.save();
      ctx.translate(cx - 34, top);
      ctx.scale(0.68, 0.68);
      ctx.fillStyle = 'rgba(161, 161, 170, 0.1)';
      ctx.fill(bottleShape);

      ctx.save();
      ctx.clip(bottleShape);
      ctx.fillStyle = params.color;
      ctx.globalAlpha = 0.9;
      ctx.fillRect(0, 150 - item.level * 1.5, 100, item.level * 1.5);
      ctx.restore();

      ctx.strokeStyle = '#a1a1aa';
      ctx.lineWidth = 3;
      ctx.stroke(bottleShape);
      ctx.strokeStyle = palette.highlight;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.stroke(highlightShape);
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.fillStyle = palette.text;
      ctx.font = '14px system-ui, -apple-system, sans-serif';
      const labelLines = wrapLines(ctx, item.label, cellW - 14).slice(0, 2);
      labelLines.forEach((line, lineIdx) => {
        ctx.fillText(line, cx, top + 122 + lineIdx * 17, cellW - 10);
      });
      ctx.fillStyle = palette.muted;
      ctx.font = '12px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${item.level}%`, cx, top + 122 + labelLines.length * 17);
    });

    const rows = Math.max(1, Math.ceil(section.items.length / cols));
    y += rows * rowH + 16;
  }

  y += 12;
  ctx.textAlign = 'center';
  ctx.fillStyle = palette.muted;
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText(params.footer, width / 2, y);

  if (params.linkLine) {
    y += 22;
    ctx.fillStyle = palette.muted;
    ctx.font = '12px system-ui, -apple-system, sans-serif';
    ctx.fillText(params.linkLine, width / 2, y);
  }

  if (params.regionLine) {
    y += 26;
    ctx.fillStyle = palette.accent;
    ctx.font = '14px system-ui, -apple-system, sans-serif';
    ctx.fillText(params.regionLine, width / 2, y);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Could not generate poster PNG'));
    }, 'image/png');
  });
}

export default function BottlePoster({ title, sections, answers, color, username, viewerAnswers, localizeLabels = false, regionTag, templateId }: {
  title: string; sections: BottleSection[]; answers: Record<string, number>; color: string; username?: string; viewerAnswers?: Record<string, number>; localizeLabels?: boolean; regionTag?: { region: string; count: number }; templateId?: string;
}) {
  const { t, errorText } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const match = bottleCompatibility(answers, viewerAnswers);
  const sharePath = templateId ? `https://otkr.app/bottles/${templateId}` : username ? `https://otkr.app/profile/${username}` : '';
  const matchLine = viewerAnswers && match.percentage !== null
    ? `${t("Bottle.match", { percentage: match.percentage })} · ${t("Parity.overlap", { labels: match.overlap.map(label => localizeLabels ? bottleText(t, label) : label).join(", ") || t("Parity.none") })}`
    : undefined;
  const regionLine = regionTag ? t("Discover.regionTag", { region: regionTag.region, count: regionTag.count }) : undefined;

  const palette = theme === 'dark'
    ? { bg: '#18181b', title: '#ffffff', sub: '#d4d4d8', muted: '#a1a1aa', accent: '#fb7185', text: '#fafafa' }
    : { bg: '#faf8ff', title: '#18181b', sub: '#52525b', muted: '#71717a', accent: '#e11d48', text: '#27272a' };

  const copyLink = async () => {
    if (!sharePath) return;
    await Clipboard.setStringAsync(sharePath);
    Alert.alert(t('Bottle.linkCopiedTitle'), sharePath);
  };

  const exportPoster = async (action: 'save' | 'share') => {
    if (busy || typeof document === 'undefined') return;
    setBusy(true);
    try {
      const resolvedSections = sections.map(section => ({
        name: localizeLabels ? bottleText(t, section.section_name) : section.section_name,
        items: section.labels.map(label => ({
          label: localizeLabels ? bottleText(t, label) : label,
          level: bottleLevel(answers[label]),
        })),
      }));
      const blob = await renderPosterPng({
        title,
        username,
        matchLine,
        sections: resolvedSections,
        color,
        footer: t("OTKr · SP 喜好瓶子 · 0–100%"),
        regionLine,
        linkLine: sharePath || undefined,
        theme,
      });
      const filename = `otkr-bottle-${(username || 'poster').replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
      if (action === 'share' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([blob], filename, { type: 'image/png' });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({ title, files: [file] });
          return;
        }
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      Alert.alert(t("Mobile.savedTitle"), t("Bottle.posterDownloaded"));
    } catch (error) {
      if ((error as { name?: string } | null)?.name !== 'AbortError') {
        Alert.alert(t("海报生成失败"), errorText(error));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <View style={{ backgroundColor: palette.bg }} className="p-4 rounded-xl">
        <Text style={{ color: palette.title }} className="text-xl font-bold mb-4">{title}</Text>
        {!!username && <Text style={{ color: palette.sub }} className="mb-4">@{username}</Text>}
        {!!matchLine && <Text style={{ color: palette.accent }} className="mb-4">{matchLine}</Text>}
        <PreferenceBottleGrid sections={sections} answers={answers} color={color} localizeLabels={localizeLabels} textColor={palette.text} />
        <Text style={{ color: palette.muted }} className="text-center">{t("OTKr · SP 喜好瓶子 · 0–100%")}</Text>
        {!!sharePath && <Text style={{ color: palette.muted }} className="text-center text-xs mt-1">{sharePath}</Text>}
        {!!regionLine && <Text style={{ color: palette.accent }} className="text-center mt-2 text-sm">{regionLine}</Text>}
      </View>
      <View className="flex-row flex-wrap justify-center mt-2">
        <TouchableOpacity onPress={() => setTheme(prev => prev === 'dark' ? 'light' : 'dark')} className="px-3 py-2">
          <Text className="text-muted-foreground text-xs">{theme === 'dark' ? t('Bottle.switchLightTheme') : t('Bottle.switchDarkTheme')}</Text>
        </TouchableOpacity>
        {!!sharePath && (
          <TouchableOpacity onPress={() => void copyLink()} className="px-3 py-2">
            <Text className="text-muted-foreground text-xs">{t('Bottle.copyLink')}</Text>
          </TouchableOpacity>
        )}
      </View>
      <View className="flex-row justify-center mt-1">
        <TouchableOpacity testID="bottle-poster-save" disabled={busy} onPress={() => void exportPoster('save')} className="p-4">
          <Text className="text-purple-400">{busy ? t("处理中…") : t("保存海报")}</Text>
        </TouchableOpacity>
        <TouchableOpacity testID="bottle-poster-share" disabled={busy} onPress={() => void exportPoster('share')} className="p-4">
          <Text className="text-purple-400">{t("分享海报")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}
