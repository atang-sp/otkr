import { getLocale } from 'next-intl/server';
import { translate, type Locale } from '@otkr/i18n';
export async function getInterfaceText() {
  const locale = await getLocale() as Locale;
  return (key: string, values?: Record<string, string | number>) => translate(locale, key, values);
}
