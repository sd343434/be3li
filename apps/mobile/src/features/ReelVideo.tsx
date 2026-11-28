import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { Image, View } from 'react-native';

/**
 * A reel's video: loops, starts muted, and plays only while `active`.
 * A mounted but inactive player has already started loading, which is how the
 * next reel is preloaded.
 */
export function ReelVideo({ uri, coverUri, active, muted, controls = false, onProgress }: { uri: string; coverUri?: string; active: boolean; muted: boolean; controls?: boolean; /** Called a few times a second with how far the video is, 0 to 1. */ onProgress?(fraction: number): void }) {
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
      {/* The cover sits behind the video and shows until the first frame arrives. */}
      {coverUri ? <Image source={{ uri: coverUri }} style={{ position: 'absolute', width: '100%', height: '100%' }} resizeMode="cover" /> : null}
      <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={controls} playsInline allowsPictureInPicture={false} />
    </View>
  );
}
