/* eslint-disable react/react-in-jsx-scope */
import { Env } from '@env';
import { type Href, useFocusEffect, useRouter } from 'expo-router';
import { useColorScheme } from 'nativewind';
import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Platform } from 'react-native';

import { BackgroundGeolocationItem } from '@/components/settings/background-geolocation-item';
import { BluetoothDeviceItem } from '@/components/settings/bluetooth-device-item';
import { Item } from '@/components/settings/item';
import { KeepAliveItem } from '@/components/settings/keep-alive-item';
import { LanguageItem } from '@/components/settings/language-item';
import { LoginInfoBottomSheet } from '@/components/settings/login-info-bottom-sheet';
import { NavigationAppItem } from '@/components/settings/navigation-app-item';
import { RealtimeGeolocationItem } from '@/components/settings/realtime-geolocation-item';
import { ServerUrlBottomSheet } from '@/components/settings/server-url-bottom-sheet';
import { ThemeItem } from '@/components/settings/theme-item';
import { FocusAwareStatusBar, ScrollView } from '@/components/ui';
import { AlertDialog, AlertDialogBackdrop, AlertDialogBody, AlertDialogContent, AlertDialogFooter, AlertDialogHeader } from '@/components/ui/alert-dialog';
import { Box } from '@/components/ui/box';
import { Button, ButtonText } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { useAnalytics } from '@/hooks/use-analytics';
import { useAuth, useAuthStore } from '@/lib';
import { logger } from '@/lib/logging';
import { getBaseApiUrl } from '@/lib/storage/app';
import { clearAllAppData, LOGOUT_PRESERVED_STORAGE_KEYS } from '@/lib/storage/clear-all-data';
import { openLinkInBrowser } from '@/lib/utils';
import { useUnitsStore } from '@/stores/units/store';

/** Clears the session's app data, then signs out. Signs out even when the cleanup fails. */
const clearDataAndSignOut = async (signOut: () => Promise<void>): Promise<void> => {
  logger.info({
    message: 'User confirmed logout, clearing all app data',
  });

  try {
    // Clear all app data (stores, storage, cached values)
    await clearAllAppData({
      resetStores: true,
      clearStorage: true,
      clearFilters: true,
      clearSecure: false, // Keep secure keys for re-login
      preserveStorageKeys: [...LOGOUT_PRESERVED_STORAGE_KEYS],
    });

    // Sign out the user
    await signOut();

    logger.info({
      message: 'Logout completed successfully, all data cleared',
    });
  } catch (error) {
    logger.error({
      message: 'Error during logout data cleanup',
      context: { error },
    });
    // Still sign out even if cleanup fails
    await signOut();
  }
};

export default function Settings() {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useAuthStore.getState().logout;
  const { colorScheme } = useColorScheme();
  const { trackEvent } = useAnalytics();
  const [showLoginInfo, setShowLoginInfo] = React.useState(false);
  const { login, status, isAuthenticated } = useAuth();
  const [showServerUrl, setShowServerUrl] = React.useState(false);
  const [showWebLogout, setShowWebLogout] = React.useState(false);
  const [showUnitSelection, setShowUnitSelection] = React.useState(false);
  // The sign-out in progress, so a second request joins it instead of starting another or racing past it
  const logoutInFlightRef = useRef<Promise<void> | null>(null);
  const units = useUnitsStore((state) => state.units);

  // Track analytics when view becomes visible
  useFocusEffect(
    useCallback(() => {
      trackEvent('settings_viewed', {
        timestamp: new Date().toISOString(),
        colorScheme: colorScheme === 'dark' ? 'dark' : 'light',
        isAuthenticated,
        serverUrl: getBaseApiUrl(),
        unitsCount: units.length,
      });
    }, [trackEvent, colorScheme, isAuthenticated, units.length])
  );

  const handleLoginInfoSubmit = async (data: { username: string; password: string }) => {
    logger.info({
      message: 'Updating login info',
    });

    trackEvent('settings_login_info_updated', {
      timestamp: new Date().toISOString(),
      username: data.username,
    });

    await login({ username: data.username, password: data.password });
  };

  const handleServerUrlPress = useCallback(() => {
    trackEvent('settings_server_url_pressed', {
      timestamp: new Date().toISOString(),
      currentServerUrl: getBaseApiUrl(),
    });
    setShowServerUrl(true);
  }, [trackEvent]);

  const handleLoginInfoPress = useCallback(() => {
    trackEvent('settings_login_info_pressed', {
      timestamp: new Date().toISOString(),
    });
    setShowLoginInfo(true);
  }, [trackEvent]);

  const performLogout = useCallback((): Promise<void> => {
    if (!logoutInFlightRef.current) {
      logoutInFlightRef.current = clearDataAndSignOut(signOut).finally(() => {
        logoutInFlightRef.current = null;
      });
    }

    return logoutInFlightRef.current;
  }, [signOut]);

  const handleLogoutConfirm = useCallback(async () => {
    trackEvent('settings_logout_confirmed', {
      timestamp: new Date().toISOString(),
    });

    await performLogout();
  }, [performLogout, trackEvent]);

  const handleLogoutCancel = useCallback(() => {
    trackEvent('settings_logout_cancelled', {
      timestamp: new Date().toISOString(),
    });
  }, [trackEvent]);

  const handleLogoutPress = useCallback(() => {
    trackEvent('settings_logout_pressed', {
      timestamp: new Date().toISOString(),
    });

    // React Native Alert has no web implementation. Render its original source
    // title, message, button labels and callbacks through the app's dialog UI.
    if (Platform.OS === 'web') {
      setShowWebLogout(true);
      return;
    }

    Alert.alert(t('settings.logout_confirm_title'), t('settings.logout_confirm_message'), [
      {
        text: t('settings.logout_confirm_cancel'),
        style: 'cancel',
        onPress: handleLogoutCancel,
      },
      {
        text: t('settings.logout_confirm_yes'),
        style: 'destructive',
        onPress: () => {
          void handleLogoutConfirm();
        },
      },
    ]);
  }, [handleLogoutCancel, handleLogoutConfirm, t, trackEvent]);

  const handleServerUrlChanged = useCallback(async () => {
    // Already signing out: wait for it, so the new URL is only saved once the old session's requests are done
    if (logoutInFlightRef.current) {
      await logoutInFlightRef.current;
      return;
    }

    if (!isAuthenticated) {
      return;
    }

    trackEvent('settings_server_url_changed_logout', {
      timestamp: new Date().toISOString(),
    });

    await performLogout();
  }, [isAuthenticated, performLogout, trackEvent]);

  const handleSupportLinkPress = useCallback(
    (linkType: string, url: string) => {
      trackEvent('settings_support_link_pressed', {
        timestamp: new Date().toISOString(),
        linkType,
        url,
      });
      openLinkInBrowser(url);
    },
    [trackEvent]
  );

  useEffect(() => {
    if (status === 'signedIn' && isAuthenticated) {
      logger.info({
        message: 'Setting Login info successful',
      });
    }
  }, [status, isAuthenticated]);

  return (
    <Box className="flex-1 bg-gray-50 dark:bg-gray-900">
      <FocusAwareStatusBar />
      <ScrollView>
        <VStack className="md p-4">
          {/* App Info Section */}
          <Card className="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <Heading className="mb2 text-sm">{t('settings.app_info')}</Heading>
            <VStack space="sm">
              <Item text={t('settings.app_name')} value={Env.NAME} />
              <Item text={t('settings.version')} value={Env.VERSION} />
              <Item text={t('settings.environment')} value={Env.APP_ENV} />
            </VStack>
          </Card>

          {/* Account Section */}
          <Card className="mb-8 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <Heading className="mb2 text-sm">{t('settings.account')}</Heading>
            <VStack space="sm">
              <Item text={t('settings.server')} value={getBaseApiUrl()} onPress={handleServerUrlPress} textStyle="text-info-600" />
              <Item text={t('settings.login_info')} onPress={handleLoginInfoPress} textStyle="text-info-600" />
              <Item text={t('mfa.account.title')} onPress={() => router.push('/account-security' as unknown as Href)} textStyle="text-info-600" />
              <Item text={t('settings.logout')} onPress={handleLogoutPress} textStyle="text-error-600" />
            </VStack>
          </Card>

          {/* Preferences Section */}
          <Card className="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <Heading className="mb2 text-sm">{t('settings.preferences')}</Heading>
            <VStack space="sm">
              <ThemeItem />
              <LanguageItem />
              <NavigationAppItem />
              <KeepAliveItem />
              <RealtimeGeolocationItem />
              <BackgroundGeolocationItem />
              <BluetoothDeviceItem />
            </VStack>
          </Card>

          {/* Support Section */}
          <Card className="mb-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
            <Heading className="mb2 text-sm">{t('settings.support')}</Heading>
            <VStack space="sm">
              <Item text={t('settings.help_center')} onPress={() => handleSupportLinkPress('help_center', 'https://resgrid.zohodesk.com/portal/en/home')} />
              <Item text={t('settings.contact_us')} onPress={() => handleSupportLinkPress('contact_us', 'https://resgrid.com/contact')} />
              <Item text={t('settings.status_page')} onPress={() => handleSupportLinkPress('status_page', 'https://resgrid.freshstatus.io')} />
              <Item text={t('settings.privacy_policy')} onPress={() => handleSupportLinkPress('privacy_policy', 'https://resgrid.com/privacy')} />
              <Item text={t('settings.terms')} onPress={() => handleSupportLinkPress('terms', 'https://resgrid.com/terms')} />
            </VStack>
          </Card>
        </VStack>
      </ScrollView>

      <LoginInfoBottomSheet isOpen={showLoginInfo} onClose={() => setShowLoginInfo(false)} onSubmit={handleLoginInfoSubmit} />
      <ServerUrlBottomSheet isOpen={showServerUrl} onClose={() => setShowServerUrl(false)} onBeforeUrlChange={handleServerUrlChanged} />
      {Platform.OS === 'web' ? (
        <AlertDialog
          isOpen={showWebLogout}
          onClose={() => {
            setShowWebLogout(false);
            handleLogoutCancel();
          }}
        >
          <AlertDialogBackdrop />
          <AlertDialogContent>
            <AlertDialogHeader>
              <Heading>{t('settings.logout_confirm_title')}</Heading>
            </AlertDialogHeader>
            <AlertDialogBody>
              <Text>{t('settings.logout_confirm_message')}</Text>
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button
                variant="outline"
                onPress={() => {
                  setShowWebLogout(false);
                  handleLogoutCancel();
                }}
              >
                <ButtonText>{t('settings.logout_confirm_cancel')}</ButtonText>
              </Button>
              <Button
                action="negative"
                onPress={() => {
                  setShowWebLogout(false);
                  void handleLogoutConfirm();
                }}
              >
                <ButtonText>{t('settings.logout_confirm_yes')}</ButtonText>
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </Box>
  );
}
