import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Image, Linking, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Card, Chip, Button } from '../../src/components/ui';
import { IconBack } from '../../src/components/Icons';
import { colors, fonts } from '../../src/theme';
import { fetchReels, filterReels, isReelsConfigured, Reel, ReelCategory, REEL_CATEGORIES, reelTitle } from '../../src/lib/reels';
import { isRTL, t } from '../../src/i18n';

const PROFILE_URL = 'https://www.instagram.com/kurandan.ai/';

export default function ReelsScreen() {
  const insets = useSafeAreaInsets();
  const [reels, setReels] = useState<Reel[]>([]);
  const [cat, setCat] = useState<ReelCategory>('tumu');
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  // Açılan videonun listedeki sırası; null ise oynatıcı kapalı.
  const [playing, setPlaying] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const r = await fetchReels();
    setReels(r.reels);
    setOffline(r.fromCache && isReelsConfigured());
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const list = filterReels(reels, cat);

  const header = (
    <View style={{ gap: 16, marginBottom: 6 }}>
      <View style={st.head}>
        <Text style={st.title} accessibilityRole="header">{t('Reels')}</Text>
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(PROFILE_URL)} style={st.follow}>
          <Text style={st.followText}>{t('Takip et')}</Text>
        </Pressable>
      </View>
      <Card style={st.profile}>
        <Image source={require('../../assets/logo.png')} style={st.logo} />
        <View style={{ flexShrink: 1 }}>
          <Text style={st.handle}>{t('kurandan.ai')}</Text>
          <Text style={st.muted}>
            {offline ? t('Bağlantı yok — son kaydedilen videolar gösteriliyor') : t("Instagram'daki yeni videolar otomatik eklenir")}
          </Text>
        </View>
      </Card>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {REEL_CATEGORIES.map((c) => (
          <Chip key={c.id} label={t(c.label)} selected={cat === c.id} onPress={() => setCat(c.id)} />
        ))}
      </ScrollView>
    </View>
  );

  return (
    <View style={[st.root, { paddingTop: insets.top + 12 }]}>
      <FlatList
        data={list}
        keyExtractor={(r) => r.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 14 }}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={colors.greenText} />}
        ListEmptyComponent={
          loading ? null : (
            <Card style={{ gap: 10 }}>
              <Text style={st.emptyTitle}>{reels.length ? t('Bu kategoride video yok') : t('Videolar şu an yüklenemedi')}</Text>
              <Text style={st.muted}>
                {reels.length
                  ? t('Videolar Instagram açıklamasındaki etiketlere (#kuran, #hadis, #namaz…) göre gruplanır.')
                  : t('İnternet bağlantınızı kontrol edip sayfayı aşağı çekerek yenileyin. Videoları Instagram’da da izleyebilirsiniz.')}
              </Text>
              <Button variant="secondary" label={t('Instagram’da aç')} onPress={() => Linking.openURL(PROFILE_URL)} />
            </Card>
          )
        }
        renderItem={({ item, index }) => (
          <Pressable accessibilityRole="button" accessibilityLabel={reelTitle(item)} onPress={() => setPlaying(index)} style={st.item}>
            <View style={st.thumbWrap}>
              <Image source={{ uri: item.thumbnailUrl }} style={st.thumb} />
              <View style={st.playDot}>
                <Text style={{ color: colors.onGreen, fontSize: 11 }}>▶</Text>
              </View>
            </View>
            <Text style={st.itemTitle} numberOfLines={2}>{reelTitle(item)}</Text>
          </Pressable>
        )}
      />
      <Modal visible={playing !== null} animationType="slide" statusBarTranslucent onRequestClose={() => setPlaying(null)}>
        {playing !== null && <Feed reels={list} start={playing} onClose={() => setPlaying(null)} />}
      </Modal>
    </View>
  );
}

// Tam ekran, yukarı/aşağı kaydırmalı Reels akışı. Yalnız ekrandaki video oynar;
// komşu videolar önceden hazırlanır, uzaktakiler yalnız kapak resmiyle tutulur (bellek için).
function Feed({ reels, start, onClose }: { reels: Reel[]; start: number; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const [h, setH] = useState(0);
  const [active, setActive] = useState(start);
  const onViewable = useRef(({ viewableItems }: { viewableItems: Array<{ index?: number | null }> }) => {
    const v = viewableItems[0];
    if (v?.index != null) setActive(v.index);
  }).current;
  const current = reels[active];

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e) => setH(Math.round(e.nativeEvent.layout.height))}>
      {h > 0 && (
        <FlatList
          data={reels}
          keyExtractor={(r) => r.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          decelerationRate="fast"
          initialScrollIndex={start}
          getItemLayout={(_, i) => ({ length: h, offset: h * i, index: i })}
          initialNumToRender={1}
          maxToRenderPerBatch={2}
          windowSize={3}
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 80 }}
          renderItem={({ item, index }) => (
            <View style={{ height: h, backgroundColor: '#000' }}>
              {Math.abs(index - active) <= 1 ? (
                <Slide reel={item} active={index === active} />
              ) : (
                <Image source={{ uri: item.thumbnailUrl }} style={StyleSheet.absoluteFill} resizeMode="contain" />
              )}
              <View style={[st.caption, { paddingBottom: insets.bottom + 20 }]} pointerEvents="none">
                <Text style={st.captionTitle} numberOfLines={2}>{reelTitle(item)}</Text>
              </View>
            </View>
          )}
        />
      )}
      <View style={[st.playerBar, { paddingTop: insets.top + 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={onClose} style={st.closeBtn}>
          <View style={isRTL() ? { transform: [{ scaleX: -1 }] } : undefined}>
            <IconBack color={colors.onGreen} />
          </View>
        </Pressable>
        {current && (
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(current.permalink)} style={st.follow}>
            <Text style={st.followText}>{t('Instagram’da aç')}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function Slide({ reel, active }: { reel: Reel; active: boolean }) {
  const [paused, setPaused] = useState(false);
  const player = useVideoPlayer(reel.videoUrl, (p) => {
    p.loop = true;
  });

  useEffect(() => {
    if (active) {
      setPaused(false);
      player.play();
    } else {
      player.pause();
      player.currentTime = 0;
    }
  }, [active, player]);

  const toggle = () => {
    if (paused) player.play();
    else player.pause();
    setPaused(!paused);
  };

  return (
    <Pressable style={StyleSheet.absoluteFill} onPress={toggle} accessibilityRole="button" accessibilityLabel={reelTitle(reel)}>
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />
      {paused && (
        <View style={st.pauseWrap} pointerEvents="none">
          <View style={st.pauseDot}>
            <Text style={{ color: '#fff', fontSize: 28, marginLeft: 4 }}>▶</Text>
          </View>
        </View>
      )}
    </Pressable>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.paper },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontFamily: fonts.display, fontSize: 24, color: colors.greenText },
  follow: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.green, justifyContent: 'center' },
  followText: { fontFamily: fonts.bodySemi, fontSize: 13, color: colors.onGreen },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 },
  logo: { width: 48, height: 46, resizeMode: 'contain' },
  handle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  muted: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted },
  emptyTitle: { fontFamily: fonts.bodyBold, fontSize: 15, color: colors.ink },
  item: { flex: 1, gap: 6 },
  thumbWrap: { height: 220, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.tableHead, borderWidth: 1, borderColor: colors.buttonBorder },
  thumb: { width: '100%', height: '100%' },
  playDot: {
    position: 'absolute', right: 8, bottom: 8, width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(24,88,60,0.92)', alignItems: 'center', justifyContent: 'center',
  },
  itemTitle: { fontFamily: fonts.bodySemi, fontSize: 13, lineHeight: 17, color: colors.ink },
  playerBar: { position: 'absolute', left: 0, right: 0, top: 0, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  caption: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 20, paddingTop: 40, backgroundColor: 'rgba(0,0,0,0.35)' },
  captionTitle: { fontFamily: fonts.bodySemi, fontSize: 15, lineHeight: 21, color: '#fff' },
  pauseWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  pauseDot: { width: 72, height: 72, borderRadius: 36, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  closeBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
});
