import { useLanguage } from '../Language';
import { View, Text, TouchableOpacity } from 'react-native';
import * as LucideIcons from 'lucide-react-native';
import type { LocationVisibility } from '@otkr/api';
import { localizeRole } from '../../utils/profile-labels';

export type DiscoverViewMode = 'cards' | 'grid';

interface DiscoverToolbarProps {
  hasCoords: boolean;
  visibility: LocationVisibility | null;
  showLocationPrompt: boolean;
  viewMode: DiscoverViewMode;
  hasActiveFilters: boolean;
  skipCount: number;
  onChangeViewMode: () => void;
  onOpenFilters: () => void;
  onOpenPrivacy: () => void;
  onRetryLocation: () => void;
  onUndoSkip: () => void;
}

export function DiscoverToolbar({
  hasCoords,
  visibility,
  showLocationPrompt,
  viewMode,
  hasActiveFilters,
  skipCount,
  onChangeViewMode,
  onOpenFilters,
  onOpenPrivacy,
  onRetryLocation,
  onUndoSkip,
}: DiscoverToolbarProps) {
  const { t } = useLanguage();
  return (
    <View className="flex-row items-center justify-between px-4 py-2.5">
      <View className="flex-row items-center gap-2">
        {hasCoords && (
          <TouchableOpacity
            onPress={onOpenPrivacy}
            accessibilityRole="button"
            className="flex-row items-center bg-green-500/20 rounded-full px-2.5 py-1"
          >
            <LucideIcons.Navigation size={11} color="#22c55e" />
            <Text className="text-green-500 text-xs font-medium ml-1">GPS</Text>
          </TouchableOpacity>
        )}
        {showLocationPrompt && (
          <TouchableOpacity
            onPress={onRetryLocation}
            className="flex-row items-center bg-yellow-500/20 rounded-full px-2.5 py-1"
          >
            <LucideIcons.MapPinOff size={11} color="#eab308" />
            <Text className="text-yellow-500 text-xs font-medium ml-1">{t("定位关闭")}</Text>
          </TouchableOpacity>
        )}
        {visibility === 'city_only' && (
          <TouchableOpacity
            onPress={onOpenPrivacy}
            accessibilityRole="button"
            className="flex-row items-center bg-card border border-border rounded-full px-2.5 py-1"
          >
            <LucideIcons.MapPin size={11} color="#a1a1aa" />
            <Text className="text-muted-foreground text-xs ml-1">{t("Settings.locationCityOnly")}</Text>
          </TouchableOpacity>
        )}
        {visibility === 'hidden' && (
          <TouchableOpacity
            onPress={onOpenPrivacy}
            accessibilityRole="button"
            className="flex-row items-center bg-card border border-border rounded-full px-2.5 py-1"
          >
            <LucideIcons.EyeOff size={11} color="#a1a1aa" />
            <Text className="text-muted-foreground text-xs ml-1">{t("Settings.locationHidden")}</Text>
          </TouchableOpacity>
        )}
      </View>
      <View className="flex-row items-center gap-2">
        {viewMode === 'cards' && skipCount > 0 && (
          <TouchableOpacity
            onPress={onUndoSkip}
            accessibilityRole="button"
            accessibilityLabel={t("Discover.undoSkip")}
            className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30"
          >
            <LucideIcons.RotateCcw size={13} color="#fbbf24" />
            <Text className="text-amber-300 text-xs font-medium">{t("Discover.undoSkip")}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={onChangeViewMode}
          accessibilityRole="button"
          accessibilityLabel={viewMode === 'cards' ? t("Discover.gridView") : t("Discover.cardView")}
          className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-card border border-border"
        >
          {viewMode === 'cards'
            ? <LucideIcons.LayoutGrid size={14} color="#a1a1aa" />
            : <LucideIcons.Layers size={14} color="#a1a1aa" />}
          <Text className="text-muted-foreground text-xs font-medium">
            {viewMode === 'cards' ? t("Discover.gridView") : t("Discover.cardView")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={onOpenFilters}
          accessibilityRole="button"
          accessibilityLabel={t("筛选")}
          className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border"
        >
          <LucideIcons.SlidersHorizontal size={16} color={hasActiveFilters ? '#f43f5e' : '#a1a1aa'} />
          <Text className={`text-xs font-medium ${hasActiveFilters ? 'text-rose-400' : 'text-muted-foreground'}`}>
            {t("筛选")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

interface DiscoverActiveFiltersProps {
  hasCoords: boolean;
  radius: number | null;
  region: string | null;
  role: string | null;
  kink: string | null;
  minCompat: number | null;
  onClearRadius: () => void;
  onClearRegion: () => void;
  onClearRole: () => void;
  onClearKink: () => void;
  onClearCompat: () => void;
}

export function hasActiveDiscoverFilters({ hasCoords, radius, region, role, kink, minCompat }: {
  hasCoords: boolean;
  radius: number | null;
  region: string | null;
  role: string | null;
  kink: string | null;
  minCompat: number | null;
}): boolean {
  const hasRadiusFilter = hasCoords && radius !== null;
  return !!(region || role || kink || (minCompat && minCompat > 0) || hasRadiusFilter);
}

export function DiscoverActiveFilters({
  hasCoords,
  radius,
  region,
  role,
  kink,
  minCompat,
  onClearRadius,
  onClearRegion,
  onClearRole,
  onClearKink,
  onClearCompat,
}: DiscoverActiveFiltersProps) {
  const { t } = useLanguage();
  const hasRadiusFilter = hasCoords && radius !== null;
  if (!hasActiveDiscoverFilters({ hasCoords, radius, region, role, kink, minCompat })) return null;
  return (
    <View className="flex-row flex-wrap gap-2 px-4 pb-2">
      {hasRadiusFilter && (
        <TouchableOpacity onPress={onClearRadius} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
          <LucideIcons.Navigation size={12} color="#f43f5e" />
          <Text className="text-rose-400 text-sm ml-1">{t('Discover.radiusKm', { count: radius! })}</Text>
          <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
        </TouchableOpacity>
      )}
      {region && (
        <TouchableOpacity onPress={onClearRegion} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
          <LucideIcons.MapPin size={12} color="#f43f5e" />
          <Text className="text-rose-400 text-sm ml-1">{region}</Text>
          <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
        </TouchableOpacity>
      )}
      {role && (
        <TouchableOpacity onPress={onClearRole} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
          <Text className="text-rose-400 text-sm">{localizeRole(t, role)}</Text>
          <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
        </TouchableOpacity>
      )}
      {kink && (
        <TouchableOpacity onPress={onClearKink} className="flex-row items-center bg-rose-500/20 rounded-full px-3 py-1.5">
          <Text className="text-rose-400 text-sm">#{kink}</Text>
          <LucideIcons.X size={12} color="#f43f5e" style={{ marginLeft: 4 }} />
        </TouchableOpacity>
      )}
      {minCompat !== null && minCompat > 0 && (
        <TouchableOpacity onPress={onClearCompat} className="flex-row items-center bg-purple-500/20 rounded-full px-3 py-1.5">
          <Text className="text-purple-300 text-sm">{t('Discover.minCompatChip', { count: minCompat })}</Text>
          <LucideIcons.X size={12} color="#c084fc" style={{ marginLeft: 4 }} />
        </TouchableOpacity>
      )}
    </View>
  );
}
