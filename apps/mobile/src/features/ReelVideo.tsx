import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { Image, View } from 'react-native';

/**
 * A reel's video: loops, starts muted, and plays only while `active`.
 * A mounted but inactive player has already started loading, which is how the
 * next reel is preloaded.
 */
export function ReelVideo({ uri, coverUri, active, muted, controls = false, onProgress, fit = 'cover' }: { uri: string; coverUri?: string; active: boolean; muted: boolean; controls?: boolean; /** `contain` shows the whole frame (a square clip stays square) over a blurred copy of the cover. */ fit?: 'cover' | 'contain'; /** Called a few times a second with how far the video is, 0 to 1. */ onProgress?(fraction: number): void }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
  });

  useEffect(() => {
    player.muted = muted;
  }, [player, muted]);

  useEffect(() => {
    if (active) player.play();
    else player.pause();
  }, [player, active]);

  useEffect(() => {
    if (!active || !onProgress) return;
    const timer = setInterval(() => {
      const length = player.duration;
      onProgress(length > 0 ? Math.min(1, player.currentTime / length) : 0);
    }, 250);
    return () => clearInterval(timer);
  }, [player, active, onProgress]);

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      {fit === 'contain' && coverUri ? <ReelBackdrop uri={coverUri} /> : null}
      {/* The cover sits behind the video and shows until the first frame arrives. */}
      {coverUri ? <Image source={{ uri: coverUri }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode={fit} /> : null}
      <VideoView player={player} style={{ flex: 1 }} contentFit={fit} nativeControls={controls} playsInline allowsPictureInPicture={false} />
    </View>
  );
}

/** Fills the screen behind a reel that is not as tall as the phone: its own cover, blurred and dimmed. */
export function ReelBackdrop({ uri }: { uri: string }) {
  return (
    <>
      <Image source={{ uri }} blurRadius={30} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" />
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(11,15,25,0.35)' }} />
    </>
  );
}
