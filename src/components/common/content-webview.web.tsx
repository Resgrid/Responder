import { useColorScheme } from 'nativewind';
import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { type WebViewProps } from 'react-native-webview';

export const WebView: React.FC<WebViewProps> = ({
  source,
  style,
  testID,
  accessibilityLabel,
  scrollEnabled = true,
  onMessage,
  onError,
  onShouldStartLoadWithRequest,
  originWhitelist = ['http://*', 'https://*'],
  allowsInlineMediaPlayback,
}) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const callbacks = useRef({ onMessage, onError, onShouldStartLoadWithRequest });
  callbacks.current = { onMessage, onError, onShouldStartLoadWithRequest };
  const html = source && 'html' in source ? source.html : undefined;
  const uri = source && 'uri' in source ? source.uri : undefined;
  const safeUri = uri && /^https?:\/\//i.test(uri) ? uri : undefined;
  const matchesOrigin = (url: string) =>
    originWhitelist.some(
      (pattern) =>
        pattern === '*' ||
        new RegExp(
          '^' +
            pattern
              .split('*')
              .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
              .join('.*') +
            '$'
        ).test(url)
    );
  const preparedHtml = html ? html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '') : undefined;
  useEffect(() => {
    if (uri && (!safeUri || !matchesOrigin(safeUri))) callbacks.current.onError?.({ nativeEvent: { description: t('common.errorOccurred') } } as Parameters<NonNullable<WebViewProps['onError']>>[0]);
  }, [uri, safeUri]);
  const cleanup = useRef<() => void>(() => {});
  useEffect(() => () => cleanup.current(), []);
  const onLoad = () => {
    cleanup.current();
    if (!html) return;
    const document = frame.current?.contentDocument;
    if (!document?.body) return;
    document.documentElement.style.colorScheme = colorScheme === 'dark' ? 'dark' : 'light';
    let lastHeight = 0;
    const measure = () => {
      const height = Math.ceil(document.body.scrollHeight);
      if (height !== lastHeight) {
        lastHeight = height;
        callbacks.current.onMessage?.({ nativeEvent: { data: String(height) } } as Parameters<NonNullable<WebViewProps['onMessage']>>[0]);
      }
    };
    const resize = new ResizeObserver(measure);
    resize.observe(document.body);
    measure();
    const click = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest('a');
      if (!anchor) return;
      event.preventDefault();
      const url = anchor.href;
      const allowed = callbacks.current.onShouldStartLoadWithRequest?.({ url } as Parameters<NonNullable<WebViewProps['onShouldStartLoadWithRequest']>>[0]);
      if (allowed !== false && matchesOrigin(url) && /^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
    };
    document.addEventListener('click', click);
    cleanup.current = () => {
      resize.disconnect();
      document.removeEventListener('click', click);
    };
  };
  return (
    <iframe
      ref={frame}
      title={accessibilityLabel || t('common.content')}
      srcDoc={preparedHtml}
      src={html ? undefined : safeUri && matchesOrigin(safeUri) ? safeUri : undefined}
      sandbox={html ? 'allow-same-origin' : 'allow-scripts allow-presentation'}
      allow={allowsInlineMediaPlayback ? 'autoplay; fullscreen; picture-in-picture' : undefined}
      scrolling={scrollEnabled ? 'auto' : 'no'}
      onLoad={onLoad}
      onError={() => callbacks.current.onError?.({ nativeEvent: { description: t('common.errorOccurred') } } as Parameters<NonNullable<WebViewProps['onError']>>[0])}
      data-testid={testID}
      style={{ border: 0, width: '100%', ...(StyleSheet.flatten(style) as React.CSSProperties) }}
    />
  );
};
export default WebView;
