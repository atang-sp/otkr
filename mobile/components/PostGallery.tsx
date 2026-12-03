import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import * as LucideIcons from 'lucide-react-native';
import type { PostMediaItem } from '@otkr/types';
import { PostImage } from './PostImage';
import { useLanguage } from './Language';

interface PostGalleryProps {
  media: PostMediaItem[];
  preferHd: boolean;
  isDetail?: boolean;
  compact?: boolean;
}

function stopParent(event?: GestureResponderEvent) {
  event?.stopPropagation?.();
}

function itemUri(item: PostMediaItem, preferHd: boolean): string {
  return preferHd ? item.image_url : (item.compressed_image_url || item.image_url);
}

function clampAspect(width?: number | null, height?: number | null): number {
  if (!width || !height || width <= 0 || height <= 0) return 4 / 3;
  return Math.max(0.72, Math.min(1.85, width / height));
}

export function GalleryLightbox({
  items,
  initialIndex,
  preferHd,
  onClose,
}: {
  items: PostMediaItem[];
  initialIndex: number | null;
  preferHd: boolean;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={initialIndex !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      {initialIndex !== null && (
        <GalleryLightboxContent
          key={initialIndex}
          items={items}
          initialIndex={initialIndex}
          preferHd={preferHd}
          onClose={onClose}
        />
      )}
    </Modal>
  );
}

function GalleryLightboxContent({
  items,
  initialIndex,
  preferHd,
  onClose,
}: {
  items: PostMediaItem[];
  initialIndex: number;
  preferHd: boolean;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(initialIndex);
  const [viewerHeight, setViewerHeight] = useState(0);
  const scrollRef = useRef<ScrollView>(null);
  const slideHeight = viewerHeight > 0 ? viewerHeight : Math.max(240, screenHeight - 220);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ x: initialIndex * screenWidth, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [initialIndex, screenWidth]);

  const jumpTo = (nextIndex: number) => {
    const bounded = Math.max(0, Math.min(items.length - 1, nextIndex));
    setActiveIndex(bounded);
    scrollRef.current?.scrollTo({ x: bounded * screenWidth, animated: true });
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (screenWidth <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / screenWidth);
    if (next >= 0 && next < items.length && next !== activeIndex) {
      setActiveIndex(next);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <View
        style={{
          paddingTop: Platform.OS === 'ios' ? 52 : 20,
          paddingHorizontal: 16,
          paddingBottom: 12,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 10,
        }}
      >
        <Text className="text-white text-sm font-semibold">
          {`${activeIndex + 1} / ${items.length}`}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t('Post.closeGallery')}
          onPress={onClose}
          className="w-10 h-10 rounded-full bg-zinc-800/90 items-center justify-center"
        >
          <LucideIcons.X size={20} color="#fff" />
        </TouchableOpacity>
      </View>

      <View
        onLayout={event => {
          const measured = Math.floor(event.nativeEvent.layout.height);
          if (measured > 0 && measured !== viewerHeight) setViewerHeight(measured);
        }}
        style={{ flex: 1, position: 'relative', justifyContent: 'center', overflow: 'hidden' }}
      >
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
        >
          {items.map((item, idx) => (
            <View
              key={`lightbox-${item.image_url}-${idx}`}
              style={{
                width: screenWidth,
                height: slideHeight,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <PostImage
                uri={itemUri(item, preferHd)}
                style={{ width: screenWidth, height: slideHeight }}
                contentFit="contain"
                blurRadius={0}
              />
            </View>
          ))}
        </ScrollView>

        {activeIndex > 0 && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => jumpTo(activeIndex - 1)}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              marginTop: -22,
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: 'rgba(24,24,27,0.75)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LucideIcons.ChevronLeft size={24} color="#fff" />
          </TouchableOpacity>
        )}
        {activeIndex < items.length - 1 && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => jumpTo(activeIndex + 1)}
            style={{
              position: 'absolute',
              right: 12,
              top: '50%',
              marginTop: -22,
              width: 44,
              height: 44,
              borderRadius: 22,
              backgroundColor: 'rgba(24,24,27,0.75)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LucideIcons.ChevronRight size={24} color="#fff" />
          </TouchableOpacity>
        )}
      </View>

      {items.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, flexShrink: 0 }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: Platform.OS === 'ios' ? 32 : 20,
            gap: 8,
          }}
        >
          {items.map((item, idx) => {
            const active = activeIndex === idx;
            return (
              <TouchableOpacity
                key={`thumb-${idx}`}
                onPress={() => jumpTo(idx)}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 8,
                  overflow: 'hidden',
                  borderWidth: 2,
                  borderColor: active ? '#f43f5e' : 'transparent',
                  opacity: active ? 1 : 0.6,
                }}
              >
                <PostImage
                  uri={item.compressed_image_url || item.image_url}
                  style={{ width: '100%', height: '100%' }}
                  contentFit="cover"
                  blurRadius={0}
                />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

function GalleryCarousel({
  items,
  effectiveWidth,
  preferHd,
  isDetail,
  compact,
  carouselIndex,
  onIndexChange,
  onOpenLightbox,
}: {
  items: PostMediaItem[];
  effectiveWidth: number;
  preferHd: boolean;
  isDetail: boolean;
  compact: boolean;
  carouselIndex: number;
  onIndexChange: (index: number) => void;
  onOpenLightbox: (index: number, event?: GestureResponderEvent) => void;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const slideHeight = compact
    ? 200
    : isDetail
      ? Math.min(460, Math.max(260, Math.round(effectiveWidth * 1.05)))
      : Math.min(340, Math.max(220, Math.round(effectiveWidth * 0.85)));

  const jumpTo = (nextIndex: number, event?: GestureResponderEvent) => {
    stopParent(event);
    const bounded = Math.max(0, Math.min(items.length - 1, nextIndex));
    onIndexChange(bounded);
    scrollRef.current?.scrollTo({ x: bounded * effectiveWidth, animated: true });
  };

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (effectiveWidth <= 0) return;
    const next = Math.round(event.nativeEvent.contentOffset.x / effectiveWidth);
    if (next >= 0 && next < items.length && next !== carouselIndex) {
      onIndexChange(next);
    }
  };

  return (
    <View>
      <View style={{ position: 'relative', borderRadius: 12, overflow: 'hidden', backgroundColor: '#18181b' }}>
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={16}
          nestedScrollEnabled
        >
          {items.map((item, idx) => (
            <Pressable
              key={`${item.image_url}-${idx}`}
              onPress={(event) => onOpenLightbox(idx, event)}
              style={{ width: effectiveWidth, height: slideHeight, backgroundColor: '#18181b' }}
            >
              <PostImage
                uri={itemUri(item, preferHd)}
                style={{ width: '100%', height: '100%' }}
                contentFit={isDetail ? 'contain' : 'cover'}
                blurRadius={0}
              />
            </Pressable>
          ))}
        </ScrollView>
        {carouselIndex > 0 && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={(event) => jumpTo(carouselIndex - 1, event)}
            style={{
              position: 'absolute',
              left: 8,
              top: '50%',
              marginTop: -18,
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: 'rgba(0,0,0,0.55)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LucideIcons.ChevronLeft size={20} color="#fff" />
          </TouchableOpacity>
        )}
        {carouselIndex < items.length - 1 && (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={(event) => jumpTo(carouselIndex + 1, event)}
            style={{
              position: 'absolute',
              right: 8,
              top: '50%',
              marginTop: -18,
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: 'rgba(0,0,0,0.55)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <LucideIcons.ChevronRight size={20} color="#fff" />
          </TouchableOpacity>
        )}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            bottom: 10,
            right: 10,
            backgroundColor: 'rgba(0,0,0,0.68)',
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
          }}
        >
          <Text className="text-white text-xs font-semibold">
            {carouselIndex + 1} / {items.length}
          </Text>
        </View>
      </View>
      <View className="flex-row justify-center items-center gap-1.5 mt-2">
        {items.map((_, idx) => (
          <TouchableOpacity
            key={idx}
            onPress={(event) => jumpTo(idx, event)}
            hitSlop={6}
            style={{
              width: idx === carouselIndex ? 16 : 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: idx === carouselIndex ? '#f43f5e' : '#52525b',
            }}
          />
        ))}
      </View>
    </View>
  );
}

export function PostGallery({ media, preferHd, isDetail = false, compact = false }: PostGalleryProps) {
  const { t } = useLanguage();
  const { width: screenWidth } = useWindowDimensions();
  const [containerWidth, setContainerWidth] = useState(0);
  const [layoutOverride, setLayoutOverride] = useState<'grid' | 'carousel' | null>(null);
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const items = useMemo(
    () => media.filter(item => Boolean(item.image_url || item.compressed_image_url)),
    [media],
  );

  if (items.length === 0) return null;

  const activeMode = layoutOverride ?? (isDetail && items.length > 1 ? 'carousel' : 'grid');
  const boundedCarouselIndex = Math.min(carouselIndex, items.length - 1);
  const effectiveWidth = containerWidth > 0 ? containerWidth : Math.max(240, screenWidth - 64);

  const openLightbox = (index: number, event?: GestureResponderEvent) => {
    stopParent(event);
    setLightboxIndex(index);
  };

  const renderTile = (item: PostMediaItem, index: number, style: { width?: number | string; height?: number; aspectRatio?: number; flex?: number }) => (
    <TouchableOpacity
      key={`${item.image_url}-${index}`}
      activeOpacity={0.9}
      accessibilityRole="button"
      onPress={(event) => openLightbox(index, event)}
      style={[{ overflow: 'hidden', borderRadius: 10, backgroundColor: '#18181b' }, style as never]}
    >
      <PostImage
        uri={itemUri(item, preferHd)}
        style={{ width: '100%', height: '100%' }}
        contentFit="cover"
        blurRadius={0}
      />
    </TouchableOpacity>
  );

  const renderGrid = () => {
    const count = items.length;
    if (count === 1) {
      const single = items[0];
      const hasDims = Boolean(single.width && single.height);
      return (
        <TouchableOpacity
          activeOpacity={0.92}
          accessibilityRole="button"
          onPress={(event) => openLightbox(0, event)}
          style={
            compact
              ? { width: '100%', height: 192, borderRadius: 12, overflow: 'hidden', backgroundColor: '#18181b' }
              : isDetail && hasDims
                ? { width: '100%', aspectRatio: single.width! / single.height!, borderRadius: 12, overflow: 'hidden', backgroundColor: '#18181b' }
                : hasDims
                  ? { width: '100%', aspectRatio: clampAspect(single.width, single.height), borderRadius: 12, overflow: 'hidden', backgroundColor: '#18181b' }
                  : { width: '100%', height: 256, borderRadius: 12, overflow: 'hidden', backgroundColor: '#18181b' }
          }
        >
          <PostImage
            uri={itemUri(single, preferHd)}
            style={{ width: '100%', height: '100%' }}
            contentFit={isDetail ? 'contain' : 'cover'}
            blurRadius={0}
          />
        </TouchableOpacity>
      );
    }

    if (count === 2) {
      return (
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {items.map((item, idx) => renderTile(item, idx, { flex: 1, aspectRatio: compact ? 1 : 4 / 5 }))}
        </View>
      );
    }

    if (count === 3) {
      const tallHeight = compact ? 180 : Math.round(Math.min(300, Math.max(210, effectiveWidth * 0.68)));
      const halfHeight = (tallHeight - 4) / 2;
      return (
        <View style={{ flexDirection: 'row', gap: 4, height: tallHeight }}>
          {renderTile(items[0], 0, { flex: 1, height: tallHeight })}
          <View style={{ flex: 1, gap: 4 }}>
            {renderTile(items[1], 1, { width: '100%', height: halfHeight })}
            {renderTile(items[2], 2, { width: '100%', height: halfHeight })}
          </View>
        </View>
      );
    }

    if (count === 4) {
      return (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {renderTile(items[0], 0, { flex: 1, aspectRatio: 4 / 3 })}
            {renderTile(items[1], 1, { flex: 1, aspectRatio: 4 / 3 })}
          </View>
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {renderTile(items[2], 2, { flex: 1, aspectRatio: 4 / 3 })}
            {renderTile(items[3], 3, { flex: 1, aspectRatio: 4 / 3 })}
          </View>
        </View>
      );
    }

    // 5..9 images: 3-column square grid (九宫格)
    const gap = 4;
    const cellSize = Math.floor((effectiveWidth - gap * 2) / 3);
    const rows: PostMediaItem[][] = [];
    for (let i = 0; i < count; i += 3) {
      rows.push(items.slice(i, i + 3));
    }
    return (
      <View style={{ gap }}>
        {rows.map((row, rowIdx) => (
          <View key={rowIdx} style={{ flexDirection: 'row', gap }}>
            {row.map((item, colIdx) => {
              const globalIdx = rowIdx * 3 + colIdx;
              return renderTile(item, globalIdx, { width: cellSize, height: cellSize });
            })}
          </View>
        ))}
      </View>
    );
  };

  return (
    <View
      className="w-full mt-2 mb-3 relative"
      onLayout={(event) => {
        const nextWidth = Math.floor(event.nativeEvent.layout.width);
        if (nextWidth > 0 && nextWidth !== containerWidth) setContainerWidth(nextWidth);
      }}
    >
      {items.length > 1 && !compact && (
        <View className="flex-row items-center justify-between mb-1.5">
          <View className="bg-card border border-border px-2.5 py-0.5 rounded-full flex-row items-center gap-1">
            <LucideIcons.Images size={12} color="#a1a1aa" />
            <Text className="text-xs text-muted-foreground font-medium">
              {activeMode === 'carousel' ? `${boundedCarouselIndex + 1} / ${items.length}` : `${items.length}`}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={activeMode === 'grid' ? t('Post.switchToCarousel') : t('Post.switchToGrid')}
            onPress={(event) => {
              stopParent(event);
              setLayoutOverride(activeMode === 'grid' ? 'carousel' : 'grid');
            }}
            className="flex-row items-center gap-1 bg-card border border-border px-2.5 py-1 rounded-full"
          >
            {activeMode === 'grid' ? (
              <>
                <LucideIcons.GalleryHorizontalEnd size={12} color="#e4e4e7" />
                <Text className="text-xs text-foreground">{t('Post.switchToCarousel')}</Text>
              </>
            ) : (
              <>
                <LucideIcons.LayoutGrid size={12} color="#e4e4e7" />
                <Text className="text-xs text-foreground">{t('Post.switchToGrid')}</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {activeMode === 'carousel' && items.length > 1 ? (
        <GalleryCarousel
          items={items}
          effectiveWidth={effectiveWidth}
          preferHd={preferHd}
          isDetail={isDetail}
          compact={compact}
          carouselIndex={boundedCarouselIndex}
          onIndexChange={setCarouselIndex}
          onOpenLightbox={openLightbox}
        />
      ) : (
        renderGrid()
      )}

      <GalleryLightbox
        items={items}
        initialIndex={lightboxIndex}
        preferHd={preferHd}
        onClose={() => setLightboxIndex(null)}
      />
    </View>
  );
}
