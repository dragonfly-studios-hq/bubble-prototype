import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toBubbleError, type PlaceResult } from '@bubble/shared';

import { places } from '@/lib/supabase';
import { colors } from '@/theme';
import { useLines } from '@/ui/useLines';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import type { PlaceSlot } from './form';

const WORLD = { latitude: 30, longitude: -40, latitudeDelta: 100, longitudeDelta: 100 };
const SEARCH_DELAY_MS = 700;

type Props = {
  open: boolean;
  /** The place being changed, or null when adding one. */
  initial: PlaceSlot | null;
  onSave(place: PlaceSlot): void;
  onClose(): void;
};

/** Search for a place and see it on the map, or keep what you typed without a pin. */
export function PlaceSheet({ open, initial, onSave, onClose }: Props) {
  return (
    <Modal animationType="slide" presentationStyle="pageSheet" visible={open} onRequestClose={onClose}>
      {open ? <Form initial={initial} onSave={onSave} onClose={onClose} /> : null}
    </Modal>
  );
}

const pinned = (place: PlaceSlot | null) => place?.lat !== undefined && place.lng !== undefined;

function Form({ initial, onSave, onClose }: Omit<Props, 'open'>) {
  const lines = useLines();
  const [query, setQuery] = useState(initial?.label ?? '');
  const [picked, setPicked] = useState<PlaceSlot | null>(initial);
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Wait for a pause in typing; a place that was just chosen already has its own text, so it isn't searched again.
  useEffect(() => {
    const text = query.trim();
    if (text.length < 2 || text === picked?.label) return;
    let live = true;
    const timer = setTimeout(() => {
      setBusy(true);
      setProblem(null);
      places
        .searchPlaces(text)
        .then((found) => live && setResults(found))
        .catch((error) => live && setProblem(toBubbleError(error).message))
        .finally(() => live && setBusy(false));
    }, SEARCH_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only typing starts a search
  }, [query]);

  const choose = (result: PlaceResult) => {
    setPicked({ label: result.label, lat: result.lat, lng: result.lng });
    setQuery(result.label);
  };
  const typed = query.trim();
  const region = pinned(picked) ? { latitude: picked!.lat!, longitude: picked!.lng!, latitudeDelta: 0.01, longitudeDelta: 0.01 } : WORLD;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.top}>
        <Text accessibilityRole="header" style={styles.title}>
          Choose a place
        </Text>
        <View style={styles.search}>
          <Icon name="magnifyingglass" size={18} color={colors.quiet} />
          <TextInput
            accessibilityLabel="Search for a place"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={200}
            onChangeText={setQuery}
            placeholder="Café name or address"
            placeholderTextColor={colors.quiet}
            returnKeyType="search"
            style={styles.input}
            value={query}
          />
          {busy ? <ActivityIndicator /> : null}
        </View>
        <MapView
          accessibilityLabel={pinned(picked) ? `Map showing ${picked!.label}` : 'Map'}
          pitchEnabled={false}
          region={region}
          rotateEnabled={false}
          style={styles.map}>
          {pinned(picked) ? <Marker coordinate={{ latitude: picked!.lat!, longitude: picked!.lng! }} title={picked!.label} /> : null}
        </MapView>
      </View>
      <ScrollView contentContainerStyle={styles.results} keyboardShouldPersistTaps="handled">
        {problem ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {problem}
          </Text>
        ) : null}
        {results.map((result) => {
          const on = picked?.lat === result.lat && picked.lng === result.lng;
          return (
            <Pressable
              key={`${result.lat},${result.lng},${result.label}`}
              accessibilityLabel={result.label}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => choose(result)}
              style={[styles.result, on && [styles.resultOn, lines.chosen]]}>
              <View style={styles.flex}>
                <Text numberOfLines={1} style={styles.resultName}>
                  {result.name}
                </Text>
                {result.address ? (
                  <Text numberOfLines={1} style={styles.resultAddress}>
                    {result.address}
                  </Text>
                ) : null}
              </View>
              {on ? <Icon name="checkmark" size={16} color={colors.ink} /> : null}
            </Pressable>
          );
        })}
        {typed.length >= 2 ? (
          <Pressable
            accessibilityLabel={`Use ${typed} without a map pin`}
            accessibilityRole="button"
            onPress={() => onSave({ label: typed })}
            style={styles.result}>
            <Text style={styles.resultAddress}>{`Use “${typed}” without a map pin`}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Use this place" disabled={!picked} onPress={() => picked && onSave(picked)} />
        <Button label="Cancel" variant="quiet" onPress={onClose} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screen: { backgroundColor: colors.canvas, flex: 1 },
  top: { gap: 12, padding: 20, paddingBottom: 8 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '700' },
  search: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  input: { color: colors.ink, flex: 1, fontSize: 17, minHeight: 50 },
  map: { borderRadius: 14, height: 200, overflow: 'hidden' },
  results: { gap: 8, paddingHorizontal: 20, paddingVertical: 8 },
  result: {
    alignItems: 'center',
    backgroundColor: colors.card,
    borderColor: colors.edge,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  resultOn: { borderWidth: 2 },
  resultName: { color: colors.ink, fontSize: 16, fontWeight: '600' },
  resultAddress: { color: colors.quiet, fontSize: 14 },
  error: { color: colors.danger, fontSize: 15 },
  footer: { gap: 4, padding: 20, paddingTop: 8 },
});
