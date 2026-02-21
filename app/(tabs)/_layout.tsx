import { NativeTabs, Icon, Label } from 'expo-router/unstable-native-tabs';

export default function TabLayout() {
  return (
    <NativeTabs minimizeBehavior="onScrollDown" iconColor={'#FF4F4F'}>
      <NativeTabs.Trigger name="index">
        <Icon sf={{ default: 'house', selected: 'house.fill' }} />
        <Label>Home</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="records">
        <Icon sf={{ default: 'list.clipboard', selected: 'list.clipboard.fill' }} />
        <Label>Records</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="map">
        <Icon
          sf={{
            default: 'point.3.filled.connected.trianglepath.dotted',
            selected: 'point.3.filled.connected.trianglepath.dotted',
          }}
        />

        <Label>Graph</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="chatbot">
        <Icon sf={{ default: 'message', selected: 'message.fill' }} />
        <Label>Chat</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <Icon
          // src={user?.imageUrl ? { uri: user.imageUrl } : { uri: '' }}
          sf={{ default: 'person.crop.circle', selected: 'person.crop.circle.fill' }}
        />
        <Label>Profile</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
