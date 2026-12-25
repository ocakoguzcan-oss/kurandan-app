// Web'de react-native-maps çalışmaz; camiler ekranı web'de TileMap'i kullanır, bunlar yalnızca yer tutucudur.
import React from 'react';
import { View } from 'react-native';

type P = { children?: React.ReactNode; style?: unknown } & Record<string, unknown>;
const MapView = React.forwardRef<View, P>(function MapView() {
  return null;
});
export const Marker = (_: P) => null;
export default MapView;
