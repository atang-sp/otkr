import { redirect } from 'next/navigation';

const EXPO_WEB_URL = process.env.EXPO_WEB_URL || 'https://otkr.app';

export default function Home() {
  redirect(EXPO_WEB_URL);
}
