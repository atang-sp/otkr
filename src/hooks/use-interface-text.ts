"use client";
import { useLocale } from 'next-intl';
import { useCallback } from 'react';
import { translate, translateError, type Locale } from '@otkr/i18n';

export function useInterfaceText() {
  const locale = useLocale() as Locale;
  return useCallback((key: string, values?: Record<string, string | number>) => translate(locale, key, values), [locale]);
}
export function useInterfaceError() {
  const locale = useLocale() as Locale;
  return useCallback((error: unknown) => translateError(locale, error), [locale]);
}
