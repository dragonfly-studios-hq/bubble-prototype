import { Linking, Pressable, StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { colors } from '@/theme';

type Props = { label: string; lat: number; lng: number };

/** The place on a small map. Tapping it opens Apple Maps for directions. */
export function PlaceMap({ label, lat, lng }: Props) {
  const open = () => void Linking.openURL(`https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(label)}`);
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`Open ${label} in Maps`} onPress={open} style={styles.frame}>
      <MapView
        initialRegion={{ latitude: lat, longitude: lng, latitudeDelta: 0.008, longitudeDelta: 0.008 }}
        pitchEnabled={false}
        pointerEvents="none"
        rotateEnabled={false}
        scrollEnabled={false}
        style={styles.map}
        zoomEnabled={false}>
        <Marker coordinate={{ latitude: lat, longitude: lng }} title={label} />
      </MapView>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: { borderColor: colors.edge, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  map: { height: 150 },
});
