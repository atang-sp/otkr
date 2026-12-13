import { useLanguage } from '../../../components/Language';
import { useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, Linking, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { ChevronRight } from 'lucide-react-native';
import { supabase } from '../../../utils/supabase';
import { allocateShowcaseInvite, getOrCreateConversation } from '@otkr/api';
import type { DiscoverProfile, LocationVisibility } from '@otkr/api';
import DiscoverCard from '../../../components/DiscoverCard';
import { useDiscoverFeed } from '../../../hooks/useDiscoverFeed';
import {
  DiscoverActiveFilters,
  DiscoverToolbar,
  hasActiveDiscoverFilters,
  type DiscoverViewMode,
} from '../../../components/discover/DiscoverToolbar';
import { DiscoverLocationBanner } from '../../../components/discover/DiscoverLocationBanner';
import { DiscoverEmptyState } from '../../../components/discover/DiscoverEmptyState';
import { DiscoverGrid } from '../../../components/discover/DiscoverGrid';
import { DiscoverFilterSheet } from '../../../components/discover/DiscoverFilterSheet';
import { DiscoverPrivacySheet } from '../../../components/discover/DiscoverPrivacySheet';
import { DiscoverInviteSheet } from '../../../components/discover/DiscoverInviteSheet';

export default function DiscoverScreen() {
  const { t, errorText } = useLanguage();
  const router = useRouter();
  const feed = useDiscoverFeed(t, errorText);
  const [viewMode, setViewMode] = useState<DiscoverViewMode>('cards');
  const [filterVisible, setFilterVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  const [inviteTarget, setInviteTarget] = useState<DiscoverProfile | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [inviteStatus, setInviteStatus] = useState<string | null>(null);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);

  const hasCoords = feed.locationInfo?.userId === feed.userId && !!feed.locationInfo?.coords;
  const isPreciseMode = feed.locationInfo?.userId === feed.userId && feed.locationInfo?.visibility === 'precise';
  const showLocationDenied = isPreciseMode && feed.locationInfo?.status === 'denied';
  const showLocationUnavailable = isPreciseMode && feed.locationInfo?.status === 'unavailable';
  const showLocationPrompt = showLocationDenied || showLocationUnavailable;
  const activeFilters = hasActiveDiscoverFilters({
    hasCoords,
    radius: feed.filters.radius,
    region: feed.filters.region,
    role: feed.filters.role,
    kink: feed.filters.kink,
    minCompat: feed.filters.minCompat,
  });
  const exhausted = !feed.loading && (viewMode === 'cards' ? feed.currentIndex >= feed.profiles.length : feed.profiles.length === 0);

  const openForumProfile = (sourceUsername: string) => {
    void Linking.openURL(`${feed.forumBaseUrl}/u/${sourceUsername}/summary`);
  };

  const handleMessage = async (profileId: string) => {
    try {
      const conversation = await getOrCreateConversation(supabase, profileId);
      router.push(`/messages/${conversation.id}`);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    }
  };

  const handleInviteShowcase = async (profileId: string) => {
    if (!feed.userId) return;
    const target = feed.profiles.find(p => p.id === profileId);
    if (!target) return;

    setInviteTarget(target);
    setInviteCode(null);
    setInviteStatus(null);
    setInviteError(null);
    setInviteCopied(false);
    setInviteLoading(true);
    try {
      const allocation = await allocateShowcaseInvite(supabase, target.id);
      setInviteCode(allocation.code);
      setInviteStatus(allocation.status);
    } catch (err) {
      setInviteError(errorText(err));
    } finally {
      setInviteLoading(false);
    }
  };

  const copyInviteCode = async () => {
    if (!inviteCode) return;
    try {
      await Clipboard.setStringAsync(inviteCode);
      setInviteCopied(true);
    } catch {
      Alert.alert(t('Error'), t('Failed to copy'));
    }
  };

  const changePrivacy = async (nextVisibility: LocationVisibility) => {
    if (savingPrivacy) return;
    setSavingPrivacy(true);
    const saved = await feed.handleChangePrivacy(nextVisibility);
    if (saved) {
      setPrivacyModalVisible(false);
      await feed.reload();
    }
    setSavingPrivacy(false);
  };

  return (
    <View className="flex-1 bg-background">
      <DiscoverToolbar
        hasCoords={hasCoords}
        visibility={feed.locationInfo?.visibility ?? null}
        showLocationPrompt={showLocationPrompt}
        viewMode={viewMode}
        hasActiveFilters={activeFilters}
        skipCount={feed.skipHistory.length}
        onChangeViewMode={() => setViewMode(prev => prev === 'cards' ? 'grid' : 'cards')}
        onOpenFilters={() => setFilterVisible(true)}
        onOpenPrivacy={() => setPrivacyModalVisible(true)}
        onRetryLocation={() => void feed.reload()}
        onUndoSkip={feed.handleUndoSkip}
      />

      {!feed.hasViewerBottles && (
        <TouchableOpacity
          onPress={() => router.push('/bottles')}
          accessibilityRole="button"
          className="mx-4 mb-2 px-3.5 py-2 bg-purple-500/15 border border-purple-500/30 rounded-xl flex-row items-center justify-between"
        >
          <Text className="text-purple-300 text-xs flex-1 mr-2">{t('Discover.fillBottleForMatch')}</Text>
          <ChevronRight size={14} color="#c084fc" />
        </TouchableOpacity>
      )}

      <DiscoverLocationBanner
        visible={showLocationPrompt}
        denied={showLocationDenied}
        onRetry={() => void feed.reload()}
      />

      <DiscoverActiveFilters
        hasCoords={hasCoords}
        radius={feed.filters.radius}
        region={feed.filters.region}
        role={feed.filters.role}
        kink={feed.filters.kink}
        minCompat={feed.filters.minCompat}
        onClearRadius={() => feed.applyFilters({ ...feed.filters, radius: null })}
        onClearRegion={() => feed.applyFilters({ ...feed.filters, region: null })}
        onClearRole={() => feed.applyFilters({ ...feed.filters, role: null })}
        onClearKink={() => feed.applyFilters({ ...feed.filters, kink: null })}
        onClearCompat={() => feed.applyFilters({ ...feed.filters, minCompat: null })}
      />

      <View className="flex-1 justify-center items-center px-4">
        {feed.loading && feed.profiles.length === 0 ? (
          <ActivityIndicator size="large" color="#9370DB" />
        ) : feed.error ? (
          <View className="items-center">
            <Text className="text-muted-foreground mb-4">{feed.error}</Text>
            <TouchableOpacity onPress={() => void feed.reload()} className="p-3">
              <Text className="text-purple-400">{t("重新加载")}</Text>
            </TouchableOpacity>
          </View>
        ) : exhausted ? (
          <DiscoverEmptyState
            viewerRegion={feed.viewerRegion}
            regionCount={feed.regionCount}
            skipCount={feed.skipHistory.length}
            resettingSkips={feed.resettingSkips}
            onInviteFriends={() => router.push('/settings/invites')}
            onUndoSkip={feed.handleUndoSkip}
            onResetSkips={() => void feed.handleResetSkips()}
            onRefresh={() => void feed.reload()}
          />
        ) : viewMode === 'grid' ? (
          <DiscoverGrid
            profiles={feed.profiles}
            followedIds={feed.followedIds}
            loading={feed.loading}
            hasMore={feed.hasMore}
            onLoadMore={feed.loadMore}
            onOpenProfile={username => router.push(`/profile/${username}`)}
            onOpenForum={openForumProfile}
            onInvite={profileId => void handleInviteShowcase(profileId)}
            onFollow={profileId => void feed.handleFollow(profileId)}
          />
        ) : feed.currentProfile ? (
          <View className="w-full flex-1 justify-center items-center">
            {feed.nextProfile && (
              <DiscoverCard
                key={`back-${feed.nextProfile.id}`}
                profile={feed.nextProfile}
                isBackCard
                onDismiss={() => {}}
                onFollow={() => {}}
                forumBaseUrl={feed.forumBaseUrl}
              />
            )}
            <DiscoverCard
              key={feed.currentProfile.id}
              profile={feed.currentProfile}
              onDismiss={feed.handleDismiss}
              onSkip={feed.handleSkip}
              onFollow={feed.handleFollow}
              onMessage={(id) => void handleMessage(id)}
              onInvite={handleInviteShowcase}
              forumBaseUrl={feed.forumBaseUrl}
            />
          </View>
        ) : null}
      </View>

      <DiscoverFilterSheet
        visible={filterVisible}
        hasCoords={hasCoords}
        regions={feed.regions}
        roles={feed.roles}
        kinkOptions={feed.kinkOptions}
        value={feed.filters}
        onApply={next => { feed.applyFilters(next); setFilterVisible(false); }}
        onClear={() => { feed.clearFilters(); setFilterVisible(false); }}
        onClose={() => setFilterVisible(false)}
      />

      <DiscoverInviteSheet
        target={inviteTarget}
        code={inviteCode}
        status={inviteStatus}
        loading={inviteLoading}
        error={inviteError}
        copied={inviteCopied}
        onCopy={() => void copyInviteCode()}
        onClose={() => setInviteTarget(null)}
        onOpenForum={sourceUsername => { setInviteTarget(null); openForumProfile(sourceUsername); }}
        onManageInvites={() => { setInviteTarget(null); router.push('/settings/invites'); }}
      />

      <DiscoverPrivacySheet
        visible={privacyModalVisible}
        visibility={feed.locationInfo?.visibility ?? null}
        saving={savingPrivacy}
        onChange={next => void changePrivacy(next)}
        onClose={() => setPrivacyModalVisible(false)}
      />
    </View>
  );
}

