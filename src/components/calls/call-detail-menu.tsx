import { useColorScheme } from 'nativewind';
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { Pressable } from '@/components/ui/';
import { Actionsheet, ActionsheetBackdrop, ActionsheetContent, ActionsheetDragIndicator, ActionsheetDragIndicatorWrapper, ActionsheetItem, ActionsheetItemText } from '@/components/ui/actionsheet';
import { HStack } from '@/components/ui/hstack';
import { EditIcon, MoreVerticalIcon, TimerIcon, XIcon } from '@/components/ui/lucide-icons';
import { useAnalytics } from '@/hooks/use-analytics';
import { useSecurityStore } from '@/stores/security/store';

// --- Module-level components (stable type references — never defined inside a hook or render) ---

interface HeaderRightMenuButtonProps {
  canEdit: boolean;
  onPress: () => void;
}

export const HeaderRightMenuButton: React.FC<HeaderRightMenuButtonProps> = ({ canEdit, onPress }) => {
  const { colorScheme } = useColorScheme();

  if (!canEdit) {
    return null;
  }

  return (
    // Fixed 40x40 plain View wrapper: iOS 26 liquid glass headers stretch flexible-width
    // headerRight subviews (react-native-screens 4.16). Gluestack/NativeWind styles can
    // land a frame after the first native commit, so the glass capsule caches a stretched
    // constraint on re-entry — the wrapper guarantees a fixed frame from the first commit.
    // collapsable={false} keeps the native view (and its frame) from being optimized away.
    // The Pressable fills the wrapper from the stylesheet too: NativeWind's rem is 14px, so a
    // `size-10` class comes out at 35pt and leaves the icon off-centre in the glass.
    <View style={styles.headerButton} collapsable={false}>
      <Pressable onPressIn={Platform.OS === 'web' ? undefined : onPress} onPress={Platform.OS === 'web' ? onPress : undefined} testID="kebab-menu-button" style={styles.headerButtonPressable}>
        {/* lucide icons draw with `stroke="currentColor"`, which react-native-svg resolves
            to black — a `className` text colour never reaches them. */}
        <MoreVerticalIcon size={24} color={colorScheme === 'dark' ? '#d1d5db' : '#374151'} />
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  headerButton: {
    width: 40,
    height: 40,
  },
  headerButtonPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

interface CallDetailActionSheetPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onEditCall: () => void;
  onCloseCall: () => void;
  onSetActiveCall?: () => void;
}

export const CallDetailActionSheetPanel: React.FC<CallDetailActionSheetPanelProps> = ({ isOpen, onClose, onEditCall, onCloseCall, onSetActiveCall }) => {
  const { t } = useTranslation();
  const { trackEvent } = useAnalytics();
  const { colorScheme } = useColorScheme();
  // Same currentColor caveat as HeaderRightMenuButton above — the icons need an
  // explicit color or they render black in dark mode.
  const menuIconColor = colorScheme === 'dark' ? '#d1d5db' : '#374151';

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} testID="call-detail-actionsheet">
      <ActionsheetBackdrop />
      <ActionsheetContent className="bg-white dark:bg-gray-900">
        <ActionsheetDragIndicatorWrapper>
          <ActionsheetDragIndicator />
        </ActionsheetDragIndicatorWrapper>

        <ActionsheetItem
          onPress={() => {
            onClose();
            try {
              trackEvent('call_detail_menu_edit_selected', {
                timestamp: new Date().toISOString(),
              });
            } catch (error) {
              console.warn('Failed to track edit call analytics:', error);
            }
            onEditCall();
          }}
          testID="edit-call-button"
        >
          <HStack className="items-center">
            <EditIcon size={16} color={menuIconColor} className="mr-3" />
            <ActionsheetItemText>{t('call_detail.edit_call')}</ActionsheetItemText>
          </HStack>
        </ActionsheetItem>

        <ActionsheetItem
          onPress={() => {
            onClose();
            try {
              trackEvent('call_detail_menu_close_selected', {
                timestamp: new Date().toISOString(),
              });
            } catch (error) {
              console.warn('Failed to track close call analytics:', error);
            }
            onCloseCall();
          }}
          testID="close-call-button"
        >
          <HStack className="items-center">
            <XIcon size={16} color={menuIconColor} className="mr-3" />
            <ActionsheetItemText>{t('call_detail.close_call')}</ActionsheetItemText>
          </HStack>
        </ActionsheetItem>

        {onSetActiveCall ? (
          <ActionsheetItem
            onPress={() => {
              onClose();
              onSetActiveCall();
            }}
            testID="set-active-call-button"
          >
            <HStack className="items-center">
              <TimerIcon size={16} color={menuIconColor} className="mr-3" />
              <ActionsheetItemText>{t('home.active_call.set_active')}</ActionsheetItemText>
            </HStack>
          </ActionsheetItem>
        ) : null}
      </ActionsheetContent>
    </Actionsheet>
  );
};

// --- Hook ---
// Returns only state and callbacks; rendering is done by the module-level components above.

export const useCallDetailMenu = () => {
  const { canUserCreateCalls } = useSecurityStore();
  const { trackEvent } = useAnalytics();
  const [isKebabMenuOpen, setIsKebabMenuOpen] = useState(false);

  // Track analytics when menu becomes visible
  useEffect(() => {
    if (isKebabMenuOpen) {
      try {
        trackEvent('call_detail_menu_viewed', {
          timestamp: new Date().toISOString(),
          canEditCall: canUserCreateCalls ?? false,
        });
      } catch (error) {
        // Analytics errors should not break the component
        console.warn('Failed to track call detail menu analytics:', error);
      }
    }
  }, [isKebabMenuOpen, trackEvent, canUserCreateCalls]);

  const openMenu = useCallback(() => {
    setIsKebabMenuOpen(true);
  }, []);

  const closeMenu = useCallback(() => {
    setIsKebabMenuOpen(false);
  }, []);

  return {
    isMenuOpen: isKebabMenuOpen,
    openMenu,
    closeMenu,
    canEdit: canUserCreateCalls ?? false,
  };
};
