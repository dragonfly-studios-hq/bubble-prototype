import { NativeTabs } from 'expo-router/native-tabs';

import { useUnreadMessages } from '@/messages/useUnreadMessages';
import { colors } from '@/theme';

/** The four places people live in. The system draws the bar, so it is Liquid Glass on iOS 26 and later. */
export default function TabsLayout() {
  const unread = useUnreadMessages();
  return (
    <NativeTabs tintColor={colors.ink}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="bubbles">
        <NativeTabs.Trigger.Label>Bubbles</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          renderingMode="template"
          src={{
            default: require('../../../../assets/tab-bubbles.png'),
            selected: require('../../../../assets/tab-bubbles-selected.png'),
          }}
        />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="inbox">
        <NativeTabs.Trigger.Label>Chats</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'ellipsis.bubble', selected: 'ellipsis.bubble.fill' }} md="chat" />
        {unread > 0 ? <NativeTabs.Trigger.Badge>{unread > 99 ? '99+' : String(unread)}</NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Label>You</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }} md="account_circle" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
