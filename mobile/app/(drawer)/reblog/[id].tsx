import { Redirect, useLocalSearchParams } from 'expo-router';
export default function ReblogScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/create', params: { parent_post_id: id } }} />;
}
