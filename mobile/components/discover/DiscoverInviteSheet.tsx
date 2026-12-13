import { useLanguage } from '../Language';
import { View, Text, TouchableOpacity, ActivityIndicator, Modal, Pressable } from 'react-native';
import * as LucideIcons from 'lucide-react-native';
import type { DiscoverProfile } from '@otkr/api';

interface DiscoverInviteSheetProps {
  target: DiscoverProfile | null;
  code: string | null;
  status: string | null;
  loading: boolean;
  error: string | null;
  copied: boolean;
  onCopy: () => void;
  onClose: () => void;
  onOpenForum: (sourceUsername: string) => void;
  onManageInvites: () => void;
}

export function DiscoverInviteSheet({
  target,
  code,
  status,
  loading,
  error,
  copied,
  onCopy,
  onClose,
  onOpenForum,
  onManageInvites,
}: DiscoverInviteSheetProps) {
  const { t } = useLanguage();
  return (
    <Modal visible={!!target} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 }}>
        <Pressable onPress={e => e.stopPropagation()} className="bg-card border border-border rounded-3xl p-6">
          <View className="flex-row justify-between items-center mb-3">
            <Text className="text-lg font-bold text-foreground flex-1 pr-2">
              {t('Discover.inviteModalTitle', { username: target?.username ?? '' })}
            </Text>
            <TouchableOpacity onPress={onClose}>
              <LucideIcons.X size={20} color="#a1a1aa" />
            </TouchableOpacity>
          </View>

          <Text className="text-muted-foreground text-sm mb-4">
            {t('Discover.inviteModalDesc')}
          </Text>

          {loading ? (
            <View className="py-6 items-center">
              <ActivityIndicator color="#f43f5e" />
            </View>
          ) : error ? (
            <Text className="text-red-400 text-sm mb-4">{error}</Text>
          ) : code ? (
            <View className="bg-background border border-border rounded-2xl p-4 mb-4 items-center">
              <Text className="text-muted-foreground text-xs mb-1">{t('Discover.inviteCodeLabel')}</Text>
              <Text className="font-mono text-2xl font-bold text-foreground tracking-wider">{code}</Text>
              <TouchableOpacity
                onPress={onCopy}
                className="mt-3 bg-rose-500 rounded-full px-5 py-2 flex-row items-center"
              >
                <LucideIcons.Copy size={14} color="#ffffff" />
                <Text className="text-white font-bold text-sm ml-1.5">
                  {copied ? t('Discover.inviteCodeCopied') : t('Discover.copyInviteCode')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <Text className="text-muted-foreground text-sm mb-4">
              {status === 'all_allocated' ? t('Discover.allInvitesAllocated') : t('Discover.noUnusedInvites')}
            </Text>
          )}

          <View className="flex-row gap-2">
            {!!target?.source_username && (
              <TouchableOpacity
                onPress={() => {
                  const sourceUser = target.source_username;
                  if (sourceUser) onOpenForum(sourceUser);
                }}
                className="flex-1 bg-amber-500/20 rounded-full py-3 items-center flex-row justify-center"
              >
                <LucideIcons.ExternalLink size={15} color="#f59e0b" />
                <Text className="text-amber-500 font-bold text-sm ml-1.5">{t('在论坛查看')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={onManageInvites}
              className="flex-1 bg-muted rounded-full py-3 items-center"
            >
              <Text className="text-foreground font-bold text-sm">{t('Discover.manageInvites')}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
