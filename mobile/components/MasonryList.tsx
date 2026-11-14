import React from 'react';
import { FlashList, FlashListProps } from '@shopify/flash-list';

interface MasonryListProps<T> extends Omit<FlashListProps<T>, 'data' | 'renderItem'> {
  data: T[];
  renderItem: (info: { item: T; index: number }) => React.ReactElement | null;
  numColumns?: number;
}

export function MasonryList<T>({ 
  data, 
  renderItem, 
  numColumns = 2, 
  ...props 
}: MasonryListProps<T>) {
  
  return (
    <FlashList
      data={data}
      numColumns={numColumns}
      estimatedItemSize={300}
      renderItem={renderItem}
      keyExtractor={(item, index) => String((item as { id?: string }).id ?? index)}
      contentContainerStyle={{ paddingBottom: 88 }}
      {...props}
    />
  );
}
