import MapContext from '@rnmapbox/maps/src/web/MapContext';
import mapboxgl from 'mapbox-gl';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

export const MapStyleGeneration = createContext(0);
const SourceContext = createContext<string | null>(null);
interface ShapeProps {
  id: string;
  shape?: GeoJSON.GeoJSON | null;
  children?: React.ReactNode;
  onPress?: (event: { features: GeoJSON.Feature[] }) => void;
}

const sourceData = (shape: GeoJSON.GeoJSON | null | undefined): GeoJSON.Feature | GeoJSON.FeatureCollection => {
  if (!shape) return { type: 'FeatureCollection', features: [] };
  if (shape.type === 'Feature' || shape.type === 'FeatureCollection') return shape;
  return { type: 'Feature', properties: {}, geometry: shape };
};

export const ShapeSource: React.FC<ShapeProps> = ({ id, shape, children, onPress }) => {
  const { map } = useContext(MapContext);
  const generation = useContext(MapStyleGeneration);
  const [ready, setReady] = useState<number | null>(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  const shapeRef = useRef(shape);
  shapeRef.current = shape;
  const token = useRef(0);
  useEffect(() => {
    if (!map || !generation) return;
    const current = ++token.current;
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: sourceData(shapeRef.current) });
    setReady(generation);
    return () => {
      setReady(null);
      setTimeout(() => {
        if (token.current !== current) return;
        try {
          if (map.getSource(id)) map.removeSource(id);
        } catch {
          /* Map teardown may already have removed the source. */
        }
      }, 0);
    };
  }, [map, id, generation]);
  useEffect(() => {
    if (!map || ready !== generation) return;
    const source = map.getSource(id);
    if (source && 'setData' in source) source.setData(sourceData(shape));
  }, [map, id, shape, ready, generation]);
  useEffect(() => {
    if (!map) return;
    const click = (event: { point: { x: number; y: number } }) => {
      const features = map
        .queryRenderedFeatures([
          [event.point.x - 8, event.point.y - 8],
          [event.point.x + 8, event.point.y + 8],
        ])
        .filter((feature: { source?: string }) => feature.source === id);
      if (features.length) onPressRef.current?.({ features });
    };
    map.on('click', click);
    return () => {
      map.off('click', click);
    };
  }, [map, id]);
  return <SourceContext.Provider value={ready === generation ? id : null}>{children}</SourceContext.Provider>;
};

interface LayerProps {
  id: string;
  style?: Record<string, unknown>;
}
const paintNames: Record<string, string> = {
  fillColor: 'fill-color',
  fillOpacity: 'fill-opacity',
  fillOutlineColor: 'fill-outline-color',
  lineColor: 'line-color',
  lineWidth: 'line-width',
  lineOpacity: 'line-opacity',
  lineDasharray: 'line-dasharray',
};
const layoutNames: Record<string, string> = { lineCap: 'line-cap', lineJoin: 'line-join' };
const properties = (style: Record<string, unknown>, names: Record<string, string>) =>
  Object.fromEntries(Object.entries(style).flatMap(([name, value]) => (names[name] && value !== undefined ? [[names[name], value]] : [])));
const Layer: React.FC<LayerProps & { type: 'fill' | 'line' }> = ({ id, style = {}, type }) => {
  const { map } = useContext(MapContext);
  const source = useContext(SourceContext);
  const generation = useContext(MapStyleGeneration);
  useEffect(() => {
    if (!map || !source) return;
    if (!map.getLayer(id)) map.addLayer({ id, type, source, paint: properties(style, paintNames), layout: properties(style, layoutNames) });
    return () => {
      try {
        if (map.getLayer(id)) map.removeLayer(id);
      } catch {
        /* Map was already removed. */
      }
    };
  }, [map, source, id, type, generation]);
  useEffect(() => {
    if (!map || !source || !map.getLayer(id)) return;
    for (const [key, value] of Object.entries(properties(style, paintNames))) map.setPaintProperty(id, key, value);
    for (const [key, value] of Object.entries(properties(style, layoutNames))) map.setLayoutProperty(id, key, value);
  }, [map, source, id, style]);
  return null;
};
export const FillLayer: React.FC<LayerProps> = (props) => <Layer {...props} type="fill" />;
export const LineLayer: React.FC<LayerProps> = (props) => <Layer {...props} type="line" />;
interface PointProps {
  id: string;
  coordinate: [number, number];
  children?: React.ReactNode;
  onSelected?: () => void;
  title?: string;
  anchor?: { x: number; y: number };
}
export const PointAnnotation: React.FC<PointProps> = ({ id, coordinate, children, onSelected, title, anchor }) => {
  const { map } = useContext(MapContext);
  const marker = useRef<mapboxgl.Marker | null>(null);
  const root = useRef<ReturnType<typeof createRoot> | null>(null);
  const latest = useRef(onSelected);
  latest.current = onSelected;
  useEffect(() => {
    if (!map || !coordinate.every(Number.isFinite)) return;
    const element = document.createElement('div');
    const click = () => latest.current?.();
    element.addEventListener('click', click);
    const vertical = anchor && anchor.y >= 0.75 ? 'bottom' : anchor && anchor.y <= 0.25 ? 'top' : '';
    const horizontal = anchor && anchor.x >= 0.75 ? 'right' : anchor && anchor.x <= 0.25 ? 'left' : '';
    const position = (vertical && horizontal ? `${vertical}-${horizontal}` : vertical || horizontal || 'center') as mapboxgl.Anchor;
    const instance = new mapboxgl.Marker({ element, anchor: position }).setLngLat(coordinate).addTo(map);
    const reactRoot = createRoot(element);
    marker.current = instance;
    root.current = reactRoot;
    return () => {
      element.removeEventListener('click', click);
      instance.remove();
      marker.current = null;
      root.current = null;
      setTimeout(() => reactRoot.unmount(), 0);
    };
  }, [map, id, anchor?.x, anchor?.y]);
  useEffect(() => {
    if (coordinate.every(Number.isFinite)) marker.current?.setLngLat(coordinate);
  }, [coordinate]);
  useEffect(() => {
    root.current?.render(<div aria-label={title}>{children}</div>);
  }, [map, children, title]);
  return null;
};
