import {getRequestConfig} from 'next-intl/server';
import { messages, isLocale } from '@otkr/i18n';
import {routing} from './routing';

export default getRequestConfig(async ({requestLocale}) => {
  let locale = await requestLocale;
  
  if (!locale || !routing.locales.includes(locale as any)) {
    locale = routing.defaultLocale;
  }
  
  return {
    locale,
    messages: messages[isLocale(locale) ? locale : routing.defaultLocale]
  };
});
